"use client";

import React, { useState, useRef } from "react";
import {
    Table,
    TableBody,
    TableCell,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import Button from "@/components/ui/button/Button";
import { useModal } from "@/hooks/useModal";
import { CopyIcon, DownloadIcon, FileIcon, PencilIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { ArrowDown01, Upload } from "lucide-react";
import RequestDetailModal, { FormState } from "./RequestDetailModal";
import { toDBDescription } from "./ComboDescriptionTable";
import { toast } from "sonner";
import { type Row } from "./requestDetailExcel";
import ImportWizard from "./import/ImportWizard";
import { downloadRequestTemplate } from "@/lib/import/request/client";
import LoadRequestModal from "./LoadRequestModal";
import ConfirmDialog from "@/components/ui/confirm/ConfirmDialog";
import { formatCurrency } from "@/lib/utils/formatCurrency";
import DescriptionCell from "@/components/common/DescriptionCell";
import ItemTypeChip from "@/components/common/ItemTypeChip";
import RowMoveButtons from "@/components/common/RowMoveButtons";
import { useDetailOrdering } from "@/hooks/useDetailOrdering";
import { renumberRows } from "@/lib/utils/detailOrder";
import { useUndoDelete } from "@/hooks/useUndoDelete";
import { TrashLidIcon, undoDeleteButtonClass } from "@/components/common/undo-delete/UndoDeletePill";

// Table cell styles. Pinned cells keep their own background so wide tables
// scroll sideways underneath them; #171f2e = the card's dark surface.
const TH_BASE = "px-4 py-3 font-medium text-gray-500 text-theme-xs dark:text-gray-400 whitespace-nowrap";
const TH = `${TH_BASE} text-start`;
const TD = "px-4 py-3 text-gray-500 text-theme-sm dark:text-gray-400";
// Columns are pinned from 640px up; on phones they scroll with the rest so the content has room.
const PIN_LEFT = "sm:sticky sm:left-0 sm:z-[1] w-28 min-w-28"; // 7rem = padding + number + two 2rem buttons
const PIN_LEFT_2 = "sm:sticky sm:left-28 sm:z-[1] shadow-[inset_-1px_0_0_#f2f4f7] dark:shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)]";
const PIN_RIGHT = "sm:sticky sm:right-0 sm:z-[1] shadow-[inset_1px_0_0_#f2f4f7] dark:shadow-[inset_1px_0_0_rgba(255,255,255,0.05)]";

type DetailProps = {
    value: Row[];
    onChange: (val: Row[]) => void;
};

const emptyForm: FormState = {
    itemcode: "",
    itemname: "",
    description: "",
    servicetype: [],
    discount: "no",
    price: "",
    startdate: "",
    enddate: "",
    notes: "",
    metadata: null,
};

export default function RequestDetailTable({ value, onChange }: DetailProps) {
    const { isOpen, openModal, closeModal } = useModal();
    const [form, setForm] = useState<FormState>({ ...emptyForm });
    const [editingIndex, setEditingIndex] = useState<number | null>(null);
    const [resetKey, setResetKey] = useState(0);
    const [selectedType, setSelectedType] = useState("Item");
    const [comboTotal, setComboTotal] = useState(0);
    const [importOpen, setImportOpen] = useState(false);
    const [loadModalOpen, setLoadModalOpen] = useState(false);
    const [clearConfirming, setClearConfirming] = useState(false);

    const data = value ?? [];
    // Row being edited, tracked by identity (not index) so a reorder can never
    // make Confirm overwrite a different row.
    const editingRowRef = useRef<Row | null>(null);
    const { containerRef, highlightIndex, move, sortByItemcodeOnce } = useDetailOrdering<Row>(
        data,
        onChange,
        { normalize: renumberRows, locked: isOpen || loadModalOpen || importOpen }
    );
    // Delete a row with a 5-second Undo. A modal or dialog opening makes the delete final.
    const { deleteRow, undoPill } = useUndoDelete<Row>({
        rows: data,
        setRows: onChange,
        normalize: renumberRows,
        locked: isOpen || loadModalOpen || importOpen || clearConfirming,
        containerRef,
        describe: (row, i) => `Row ${i + 1}${row.itemcode ? ` (${row.itemcode})` : ""}`,
    });

    const handleFormChange = (field: string, fieldValue: any) => {
        setForm((prev) => ({ ...prev, [field]: fieldValue }));
    };

    const handleOpenAdd = () => {
        setEditingIndex(null);
        setSelectedType("Item");
        openModal();
    };

    const handleOpenEdit = (index: number) => {
        const row = data[index];
        setForm({
            itemcode: row.itemcode,
            itemname: row.itemname,
            description: row._descriptionFull ?? row.description,
            servicetype: row.servicetype ? row.servicetype.split(",").filter(Boolean) : [],
            discount: row.discount === null ? "" : String(row.discount),
            price: row.price ?? "",
            startdate: row.startdate,
            enddate: row.enddate,
            notes: row.notes,
            metadata: row.metadata ?? null,
        });
        setEditingIndex(index);
        editingRowRef.current = row;
        const typeMap: Record<string, string> = { item: "Item", combo: "Combo", discount: "Discount" };
        setSelectedType(row.itemtype ? (typeMap[row.itemtype] || "Item") : (row.description?.includes("|") ? "Combo" : "Item"));
        openModal();
    };

    const normalizeForm = (f: FormState): Row => ({
        no: 0,
        itemcode: f.itemcode,
        itemname: f.itemname,
        description: toDBDescription(f.description),
        _descriptionFull: f.description,
        servicetype: f.servicetype.join(","),
        discount: f.discount === "" ? null : f.discount,
        price: f.price === "" ? null : Number(f.price),
        startdate: f.startdate,
        enddate: f.enddate,
        notes: f.notes,
        itemtype: selectedType.toLowerCase(),
        metadata: selectedType === "Discount" ? (f.metadata ?? null) : null,
    });

    const handleConfirm = () => {
        if (selectedType === "Combo") {
            const comboItems = form.description
                ? form.description.split(" + ").filter((p) => p.includes("|"))
                : [];
            if (comboItems.length < 2) {
                toast.warning("Combo must have at least 2 items.", { position: "top-center" });
                return;
            }
            const hasEmpty = comboItems.some((groupStr) =>
                groupStr.split(" OR ").some((part) => {
                    const [code, name] = part.trim().split("|");
                    return !code?.trim() || !name?.trim();
                })
            );
            if (hasEmpty) {
                toast.error("All combo items must have Item Code and Item Name.", { position: "top-center" });
                return;
            }
            if (comboTotal > 0 && Number(form.price) > comboTotal) {
                toast.error(
                    `Combo price (${Number(form.price).toLocaleString("vi-VN")}) cannot exceed total items price (${comboTotal.toLocaleString("vi-VN")})`,
                    { position: "top-center" }
                );
                return;
            }
        }

        const normalized = normalizeForm(form);
        if (editingIndex === null) {
            const newRow: Row = { ...normalized, no: data.length + 1 };
            onChange([...data, newRow]);
            setForm({ ...emptyForm });
            setResetKey((k) => k + 1);
        } else {
            const targetIndex = editingRowRef.current ? data.indexOf(editingRowRef.current) : -1;
            if (targetIndex === -1) {
                toast.error("This row was changed or removed. Please close and edit it again.", { position: "top-center" });
                return;
            }
            const updated = data.map((row, i) =>
                i === targetIndex ? { ...normalized, no: row.no } : row
            );
            editingRowRef.current = null;
            onChange(updated);
            setForm({ ...emptyForm });
            setResetKey((k) => k + 1);
            setEditingIndex(null);
            closeModal();
        }
    };

    const handleCancel = () => {
        editingRowRef.current = null;
        if (editingIndex !== null) {
            setForm({ ...emptyForm });
            setResetKey((k) => k + 1);
            setEditingIndex(null);
        }
        closeModal();
    };

    const handleClearRequest = () => {
        setClearConfirming(false);
        onChange([]);
        toast.success("All request details have been deleted.", { position: "top-center" });
    };

    const handleImportRows = (rows: Row[], mode: "append" | "replace") => {
        onChange(renumberRows(mode === "replace" ? rows : [...data, ...rows]));
        setImportOpen(false);
    };

    const handleDownloadTemplate = () => {
        downloadRequestTemplate().catch(() =>
            toast.error("Could not create the template. Please try again.", { position: "top-center" })
        );
    };

    return (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-white/[0.05] dark:bg-white/[0.03]">

            {/* Header */}
            <div className="px-4 border-b border-gray-100 dark:border-white/[0.05]">

                {/* Row 1: Title + Import actions */}
                <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
                            Request Details
                        </h2>
                        {data.length > 0 && (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 dark:bg-white/[0.06] dark:text-gray-300">
                                {data.length} item{data.length !== 1 ? "s" : ""}
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={handleDownloadTemplate}
                            title="Download template"
                            className="inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-gray-50 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                        >
                            <DownloadIcon className="w-4 h-4 shrink-0" /> Template
                        </button>
                        <button
                            type="button"
                            onClick={() => setImportOpen(true)}
                            title="Import items from Excel file"
                            className="inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-gray-50 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                        >
                            <Upload className="w-4 h-4 shrink-0" /> Import Excel
                        </button>
                        <button
                            type="button"
                            onClick={() => setLoadModalOpen(true)}
                            title="Copy detail from an existing request"
                            className="inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-gray-50 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
                        >
                            <CopyIcon className="w-4 h-4 shrink-0" /> Load Request
                        </button>
                    </div>
                </div>

                {/* Row 2: Sort (left, in line with the No. column) + Clear All + Add Item (right) */}
                <div className="pb-3 flex items-center justify-between gap-2">
                    <div>
                        {data.length > 1 && (
                            <button
                                type="button"
                                onClick={sortByItemcodeOnce}
                                title="Reorder rows: Item → Combo → Discount, then by item code. Use the arrows to fine-tune."
                                className="inline-flex h-9 items-center gap-1.5 px-3 text-xs font-medium text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 hover:text-brand-600 dark:hover:text-brand-400 hover:bg-gray-50 dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                            >
                                <ArrowDown01 className="w-4 h-4 shrink-0" aria-hidden="true" /> Sort by item code
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {data.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setClearConfirming(true)}
                                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-md transition-colors"
                            >
                                <TrashBinIcon /> Clear All
                            </button>
                        )}
                        <Button size="sm" onClick={handleOpenAdd}>
                            <PlusIcon /> Add Item
                        </Button>
                    </div>
                </div>
            </div>

            {/* Table */}
            {/* Table: page scrolls vertically; wide content scrolls sideways with No. and Action pinned */}
            <div ref={containerRef} className="max-w-full overflow-x-auto">
                <Table className="text-start">
                    <TableHeader className="border-b border-gray-100 dark:border-white/[0.05]">
                        <TableRow>
                            <TableCell isHeader className={`${TH} ${PIN_LEFT} bg-white dark:bg-[#171f2e]`}>No.</TableCell>
                            <TableCell isHeader className={`${TH} ${PIN_LEFT_2} bg-white dark:bg-[#171f2e]`}>
                                <div className="flex items-center gap-1">
                                    Item Code
                                    {data.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={sortByItemcodeOnce}
                                            aria-label="Sort rows by item code"
                                            title="Sort by item code (Item → Combo → Discount). You can undo right after."
                                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-gray-400 transition-colors hover:bg-gray-100 hover:text-brand-500 dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                                        >
                                            <ArrowDown01 className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                    )}
                                </div>
                            </TableCell>
                            <TableCell isHeader className={TH}>Type</TableCell>
                            <TableCell isHeader className={`${TH} min-w-[200px]`}>Item Name</TableCell>
                            <TableCell isHeader className={`${TH} min-w-[260px]`}>Description</TableCell>
                            <TableCell isHeader className={TH}>Service Type</TableCell>
                            <TableCell isHeader className={TH}>Discount</TableCell>
                            <TableCell isHeader className={`${TH_BASE} text-end`}>Price</TableCell>
                            <TableCell isHeader className={TH}>Start Date</TableCell>
                            <TableCell isHeader className={TH}>End Date</TableCell>
                            <TableCell isHeader className={`${TH} min-w-[140px]`}>Notes</TableCell>
                            <TableCell isHeader className={`${TH} ${PIN_RIGHT} bg-white dark:bg-[#171f2e]`}>Action</TableCell>
                        </TableRow>
                    </TableHeader>

                    <TableBody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                        {data.length === 0 ? (
                            <tr>
                                <td colSpan={12} className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                                    <p>
                                        No items yet. Click &quot;Add Item&quot; or{" "}
                                        <button
                                            type="button"
                                            onClick={() => setImportOpen(true)}
                                            className="text-brand-600 hover:underline dark:text-brand-400"
                                        >
                                            Import Excel
                                        </button>
                                        {" "}to get started.
                                    </p>
                                    <p className="mt-1 text-xs">
                                        <button
                                            type="button"
                                            onClick={handleDownloadTemplate}
                                            className="text-brand-600 hover:underline dark:text-brand-400"
                                        >
                                            Download template
                                        </button>
                                        {" "}if you don&apos;t have one yet.
                                    </p>
                                </td>
                            </tr>
                        ) : (
                            data.map((row, index) => (
                                <TableRow
                                    className={`motion-safe:transition-colors motion-safe:duration-500 ${highlightIndex === index ? "bg-brand-50 dark:bg-[#2e212e]" : "bg-white hover:bg-gray-50 dark:bg-[#171f2e] dark:hover:bg-[#1b2333]"}`}
                                    key={index}
                                    data-undo-row={index}
                                >
                                    <TableCell className={`pl-3 pr-2 py-2 text-gray-500 text-start text-theme-sm dark:text-gray-400 ${PIN_LEFT} bg-inherit`}>
                                        <div className="flex items-center gap-1">
                                            <span className="w-6 text-right tabular-nums">{row.no}</span>
                                            <RowMoveButtons
                                                index={index}
                                                total={data.length}
                                                onMove={move}
                                                rowLabel={row.itemcode || undefined}
                                            />
                                        </div>
                                    </TableCell>
                                    <TableCell className={`${TD} whitespace-nowrap font-medium text-gray-700 dark:text-gray-300 ${PIN_LEFT_2} bg-inherit`}>{row.itemcode}</TableCell>
                                    <TableCell className={TD}>
                                        <ItemTypeChip itemtype={row.itemtype} description={row.description} />
                                    </TableCell>
                                    <TableCell className={`${TD} text-gray-700 dark:text-gray-300`}>{row.itemname}</TableCell>
                                    <TableCell className={TD}>
                                        <DescriptionCell value={row.description ?? ""} />
                                    </TableCell>
                                    <TableCell className={`${TD} whitespace-nowrap`}>{row.servicetype}</TableCell>
                                    <TableCell className={`${TD} whitespace-nowrap`}>{row.discount}</TableCell>
                                    <TableCell className={`${TD} whitespace-nowrap text-end tabular-nums font-medium text-gray-700 dark:text-gray-300`}>
                                        {formatCurrency(row.price)}
                                    </TableCell>
                                    <TableCell className={`${TD} whitespace-nowrap tabular-nums`}>{row.startdate}</TableCell>
                                    <TableCell className={`${TD} whitespace-nowrap tabular-nums`}>{row.enddate}</TableCell>
                                    <TableCell className={TD}>{row.notes}</TableCell>
                                    <TableCell className={`px-3 py-2 ${PIN_RIGHT} bg-inherit`}>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => handleOpenEdit(index)}
                                                aria-label={`Edit row ${index + 1}${row.itemcode ? ` (${row.itemcode})` : ""}`}
                                                title="Edit"
                                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60"
                                            >
                                                <PencilIcon />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => deleteRow(index, e)}
                                                data-undo-delete={index}
                                                aria-label={`Delete row ${index + 1}${row.itemcode ? ` (${row.itemcode})` : ""}`}
                                                title="Delete"
                                                className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-error-50 hover:text-error-700 dark:text-gray-400 dark:hover:bg-error-500/10 dark:hover:text-error-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 ${undoDeleteButtonClass}`}
                                            >
                                                <TrashLidIcon />
                                            </button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>

            <RequestDetailModal
                isOpen={isOpen}
                editingIndex={editingIndex}
                form={form}
                resetKey={resetKey}
                selectedType={selectedType}
                onFormChange={handleFormChange}
                onTypeChange={setSelectedType}
                onComboTotalChange={setComboTotal}
                onConfirm={handleConfirm}
                onCancel={handleCancel}
            />

            <ConfirmDialog
                isOpen={clearConfirming}
                title="Clear all request details?"
                description={`All ${data.length} item${data.length !== 1 ? "s" : ""} in this request will be removed from the table.`}
                confirmLabel="Clear all"
                doneMessage="All request details cleared"
                onConfirm={handleClearRequest}
                onCancel={() => setClearConfirming(false)}
            />

            <ImportWizard
                isOpen={importOpen}
                existingRows={data}
                onImport={handleImportRows}
                onClose={() => setImportOpen(false)}
            />

            <LoadRequestModal
                isOpen={loadModalOpen}
                existingRows={data}
                onAppend={(rows) => { onChange([...data, ...rows]); setLoadModalOpen(false); }}
                onReplace={(rows) => { onChange(rows); setLoadModalOpen(false); }}
                onClose={() => setLoadModalOpen(false)}
            />

            {undoPill}
        </div>
    );
}
