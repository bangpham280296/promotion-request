"use client";

import React, { useState, useEffect, useRef } from "react";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import Input from "@/components/form/input/InputField";
import Select from "@/components/form/Select";
import Badge from "@/components/ui/badge/Badge";
import { FileIcon, PencilIcon, PlusIcon } from "@/icons";
import DatePicker from "@/components/form/date-picker";
import EditItemModal, { FormState } from "./EditItemModal";
import { toDBDescription } from "./ComboDescriptionTable";
import { useModal } from "@/hooks/useModal";
import { toast } from "sonner";
import { exportRequestToExcel } from "./exportRequestToExcel";
import { usePOSVerify, type POSVerifyResult } from "@/hooks/usePOSVerify";
import useProfile from "@/hooks/useProfile";
import { POSVerifyButton, POSVerifyStatusCell, POSVerifyDiffRow } from "@/components/pos-verify/POSVerify";
import { formatCurrency } from "@/lib/utils/formatCurrency";
import DescriptionCell from "@/components/common/DescriptionCell";
import ItemTypeChip from "@/components/common/ItemTypeChip";
import ProposalAttachmentCard from "@/components/common/ProposalAttachmentCard";
import RequestStatusSwitch from "@/components/common/RequestStatusSwitch";
import RowMoveButtons from "@/components/common/RowMoveButtons";
import DetailSortToggle, { type DetailViewSort } from "@/components/common/DetailSortToggle";
import { useDetailOrdering } from "@/hooks/useDetailOrdering";
import { renumberRows, sortByItemcode, sortBySavedOrder } from "@/lib/utils/detailOrder";
import { ArrowDown01 } from "lucide-react";
import ConfirmDialog from "@/components/ui/confirm/ConfirmDialog";
import { useUndoDelete } from "@/hooks/useUndoDelete";
import { TrashLidIcon, undoDeleteButtonClass } from "@/components/common/undo-delete/UndoDeletePill";

const statusBadgeColor = (name: string): "success" | "warning" | "error" | "info" => {
    const n = name.toLowerCase();
    if (n === "actived" || n === "active" || n === "approved") return "success";
    if (n === "inactive" || n === "rejected") return "error";
    if (n === "pending") return "warning";
    return "info";
};

const STATUS_OPTIONS = [
    { value: "1", label: "Active" },
    { value: "2", label: "Inactive" },
];

const emptyForm: FormState = {
    itemcode: "",
    itemname: "",
    description: "",
    servicetype: [],
    discount: "",
    price: "",
    startdate: "",
    enddate: "",
    notes: "",
    metadata: null,
};

const formatVNDateTime = (dateStr: string | null | undefined) => {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).replace("T", " ");
};

type Props = {
    isOpen: boolean;
    onClose: () => void;
    request: any;
    onSave: (reqid: number, header: any, details: any[], originalDetails: any[]) => Promise<void>;
    onDeactivate?: (reqid: number) => Promise<void>;
};

export default function RequestViewModal({ isOpen, onClose, request, onSave, onDeactivate }: Props) {
    // --- View/Edit mode ---
    const [isEditing, setIsEditing] = useState(false);
    const [newSttId, setNewSttId] = useState<number | null>(null);
    const [pickerResetKey, setPickerResetKey] = useState(0);
    const [editData, setEditData] = useState({
        promotionname: "",
        startdate: "",
        enddate: "",
    });

    // --- Promotion Items local state ---
    const [details, setDetails] = useState<any[]>([]);
    const [originalDetails, setOriginalDetails] = useState<any[]>([]);
    // View mode only: temporary sort, never saved. Edit mode always shows the editable order.
    const [viewSort, setViewSort] = useState<DetailViewSort>("saved");
    // Item modal + saving state: also used to lock reordering while a row index is held.
    const itemModal = useModal();
    const [saving, setSaving] = useState(false);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    // Row being edited, tracked by identity (not index) so a reorder can never
    // make Confirm overwrite a different row.
    const editingItemRef = useRef<unknown>(null);
    const { containerRef, highlightIndex, move, sortByItemcodeOnce } = useDetailOrdering(
        details,
        setDetails,
        { normalize: renumberRows, locked: itemModal.isOpen || saving }
    );
    // Delete a row with a 5-second Undo. Leaving edit mode, saving, closing or
    // opening a dialog makes the delete final.
    const { deleteRow, undoPill } = useUndoDelete({
        rows: details,
        setRows: setDetails,
        normalize: renumberRows,
        locked: !isOpen || !isEditing || itemModal.isOpen || saving || confirmDiscard,
        containerRef,
        describe: (row, i) => `Row ${i + 1}${row.itemcode ? ` (${row.itemcode})` : ""}`,
    });

    // --- Item modal state ---
    const [itemForm, setItemForm] = useState<FormState>({ ...emptyForm });
    const [editingItemIndex, setEditingItemIndex] = useState<number | null>(null);
    const [itemResetKey, setItemResetKey] = useState(0);
    const [selectedType, setSelectedType] = useState("Item");
    const [comboTotal, setComboTotal] = useState(0);

    // --- Proposal file state ---
    const [proposals, setProposals] = useState<any[]>([]);

    const { profile } = useProfile();
    const isAdmin = profile?.role === "admin";

    const {
        results: verifyResults,
        loading: verifying,
        error: verifyError,
        verifiedAt,
        verify,
        reset: resetVerify,
    } = usePOSVerify();

    const [expandedDiff, setExpandedDiff] = useState<number | null>(null);

    const verifyMap = new Map<number, POSVerifyResult>(
        verifyResults.map((r) => [r.reqdtlid, r])
    );

    const handleVerifyPOS = () => {
        const comboCombos = details
            .filter((d) => d.itemtype === "combo")
            .map((d) => ({
                reqdtlid: d.reqdtlid,
                itemcode: d.itemcode,
                itemname: d.itemname,
                enddate: d.enddate || null,
            }));
        verify(comboCombos);
        setExpandedDiff(null);
    };

    // Saved fields only, in the same shapes handleSave sends, so re-saving an
    // unchanged row (string vs number discount, inferred type) is not a change.
    type ComparableRow = {
        reqdtlid?: number | null;
        itemcode?: string | null;
        itemname?: string | null;
        description?: string | null;
        itemtype?: string | null;
        discount?: string | number | null;
        price?: string | number | null;
        startdate?: string | null;
        enddate?: string | null;
        servicetype?: string | null;
        notes?: string | null;
        metadata?: unknown;
    };
    const comparableRows = (rows: ComparableRow[]) =>
        JSON.stringify(
            rows.map((d) => {
                const description = toDBDescription(String(d.description ?? ""));
                return [
                    d.reqdtlid ?? null,
                    d.itemcode ?? "",
                    d.itemname ?? "",
                    description,
                    d.itemtype || (description.includes("|") ? "combo" : "item"),
                    d.discount === null || d.discount === undefined || d.discount === "" ? null : String(d.discount),
                    d.price === null || d.price === undefined || d.price === "" ? null : Number(d.price),
                    d.startdate || "",
                    d.enddate || "",
                    d.servicetype || "",
                    d.notes || "",
                    d.metadata ?? null,
                ];
            })
        );

    const mapDetailsFromRequest = (req: any) =>
        sortBySavedOrder(req.promotiondetail).map((item: any, idx: number) => ({
            no: idx + 1,
            reqdtlid: item.reqdtlid,
            sortorder: item.sortorder ?? null,
            itemcode: item.itemcode ?? "",
            itemname: item.itemname ?? "",
            description: item.description ?? "",
            _descriptionFull: item.description ?? "",
            itemtype: item.itemtype ?? "",
            servicetype: item.servicetype ?? "",
            discount: item.discount ?? null,
            price: item.price ?? null,
            startdate: item.startdate ?? "",
            enddate: item.enddate ?? "",
            notes: item.notes ?? "",
            metadata: item.discount_metadata?.metadata ?? null,
        }));

    useEffect(() => {
        if (request) {
            setEditData({
                promotionname: request.promotionname ?? "",
                startdate: request.startdate ?? "",
                enddate: request.enddate ?? "",
            });
            const initialProposals = Array.isArray(request.proposals) && request.proposals.length > 0
                ? request.proposals
                : request.proposal_file_id
                ? [{
                    fileId: request.proposal_file_id,
                    fileName: request.proposal_file_name || "Proposal.pdf",
                    url: request.proposal_url || null,
                  }]
                : [];
            setProposals(initialProposals);
            const mapped = mapDetailsFromRequest(request);
            setDetails(mapped);
            setOriginalDetails(mapped);
        }
        setIsEditing(false);
        setViewSort("saved");
        resetVerify();
        setExpandedDiff(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [request, isOpen]);

    // --- Header edit handlers ---
    const handleEdit = () => {
        setPickerResetKey((k) => k + 1);
        setIsEditing(true);
    };

    const handleCancelEdit = () => {
        setEditData({
            promotionname: request.promotionname ?? "",
            startdate: request.startdate ?? "",
            enddate: request.enddate ?? "",
        });
        setDetails(mapDetailsFromRequest(request));
        setNewSttId(null);
        setIsEditing(false);
    };

    const handleSave = async () => {
        if (saving) return;
        try {
            setSaving(true);
            // Array order = order shown in the edit table (user may have reordered it).
            const mappedDetails = details.map((d, index) => ({
                sortorder: index + 1,
                reqdtlid: d.reqdtlid,
                itemcode: d.itemcode,
                itemname: d.itemname,
                description: d.description,
                itemtype: d.itemtype || null,
                discount: d.discount ?? null,
                price: d.price ?? null,
                startdate: d.startdate || null,
                enddate: d.enddate || null,
                servicetype: d.servicetype || null,
                notes: d.notes || null,
                metadata: d.itemtype === "discount" ? (d.metadata ?? null) : null,
            }));
            await onSave(request.reqid, editData, mappedDetails, originalDetails);
            if (newSttId === 2 && onDeactivate) {
                await onDeactivate(request.reqid);
            }
            toast.success("Request updated successfully!", { position: "top-center" });
            setIsEditing(false);
            setNewSttId(null);
            onClose();
        } catch (err: any) {
            toast.error(err.message ?? "Update failed", { position: "top-center" });
        } finally {
            setSaving(false);
        }
    };

    // --- Item modal handlers ---
    const handleOpenAddItem = () => {
        setEditingItemIndex(null);
        setItemForm({ ...emptyForm });
        setSelectedType("Item");
        itemModal.openModal();
    };

    const handleOpenEditItem = (index: number) => {
        const item = details[index];
        setItemForm({
            itemcode: item.itemcode,
            itemname: item.itemname,
            description: item._descriptionFull ?? item.description,
            servicetype: item.servicetype ? item.servicetype.split(",").filter(Boolean) : [],
            discount: item.discount === null ? "" : String(item.discount),
            price: item.price ?? "",
            startdate: item.startdate,
            enddate: item.enddate,
            notes: item.notes,
            metadata: item.metadata ?? null,
        });
        setEditingItemIndex(index);
        editingItemRef.current = item;
        const typeMap: Record<string, string> = { item: "Item", combo: "Combo", discount: "Discount" };
        setSelectedType(item.itemtype ? (typeMap[item.itemtype] || "Item") : (item.description?.includes("|") ? "Combo" : "Item"));
        itemModal.openModal();
    };

    const normalizeItemForm = (f: FormState) => ({
        itemcode: f.itemcode,
        itemname: f.itemname,
        description: toDBDescription(f.description),
        _descriptionFull: f.description,
        itemtype: selectedType.toLowerCase(),
        servicetype: f.servicetype.join(","),
        discount: f.discount === "" ? null : f.discount,
        price: f.price === "" ? null : Number(f.price),
        startdate: f.startdate,
        enddate: f.enddate,
        notes: f.notes,
        metadata: selectedType === "Discount" ? (f.metadata ?? null) : null,
    });

    const handleConfirmItem = () => {
        if (selectedType === "Combo") {
            const comboItems = itemForm.description
                ? itemForm.description.split(" + ").filter((p) => p.includes("|"))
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
            if (comboTotal > 0 && Number(itemForm.price) > comboTotal) {
                toast.error(
                    `Combo price (${Number(itemForm.price).toLocaleString("vi-VN")}) cannot exceed total items price (${comboTotal.toLocaleString("vi-VN")})`,
                    { position: "top-center" }
                );
                return;
            }
        }

        const normalized = normalizeItemForm(itemForm);

        if (editingItemIndex === null) {
            // Add mode: thêm row, giữ modal mở
            setDetails((prev) => [...prev, { ...normalized, no: prev.length + 1 }]);
            setItemForm({ ...emptyForm });
            setItemResetKey((k) => k + 1);
        } else {
            // Edit mode: cập nhật row, đóng modal
            const targetIndex = editingItemRef.current ? details.indexOf(editingItemRef.current) : -1;
            if (targetIndex === -1) {
                toast.error("This row was changed or removed. Please close and edit it again.", { position: "top-center" });
                return;
            }
            editingItemRef.current = null;
            setDetails((prev) =>
                prev.map((item, i) =>
                    i === targetIndex
                        ? { ...item, ...normalized }
                        : item
                )
            );
            setItemForm({ ...emptyForm });
            setItemResetKey((k) => k + 1);
            setEditingItemIndex(null);
            itemModal.closeModal();
        }
    };

    const handleCancelItem = () => {
        editingItemRef.current = null;
        if (editingItemIndex !== null) {
            setItemForm({ ...emptyForm });
            setItemResetKey((k) => k + 1);
            setEditingItemIndex(null);
        }
        itemModal.closeModal();
    };

    // Edit mode with anything changed: closing (Esc, Close, X, backdrop) asks first.
    const hasUnsavedChanges =
        isEditing &&
        (newSttId !== null ||
            editData.promotionname !== (request?.promotionname ?? "") ||
            editData.startdate !== (request?.startdate ?? "") ||
            editData.enddate !== (request?.enddate ?? "") ||
            comparableRows(details) !== comparableRows(originalDetails));

    const handleRequestClose = () => {
        if (saving) return;
        if (hasUnsavedChanges) {
            setConfirmDiscard(true);
            return;
        }
        onClose();
    };

    if (!request) return null;

    const displayedDetails =
        !isEditing && viewSort === "itemcode" ? sortByItemcode(details) : details;

    const editingColCount = isEditing ? 1 : 0;
    const posColCount     = verifyResults.length > 0 ? 1 : 0;
    const totalColSpan    = 11 + editingColCount + posColCount;

    return (
        <>
            <Modal
                isOpen={isOpen}
                onClose={handleRequestClose}
                className="max-w-[min(1500px,95vw)] max-h-[90vh] flex flex-col p-0"
            >
                {/* Fixed Header */}
                <div className="flex-shrink-0 px-4 pr-14 sm:px-6 sm:pr-16 lg:px-8 lg:pr-20 pt-5 sm:pt-6 pb-4 border-b border-gray-100 dark:border-white/[0.07]">
                    <div className="flex flex-wrap items-center justify-between mb-3 gap-3">
                        <span className="text-xs font-semibold uppercase tracking-widest text-brand-500 dark:text-brand-400">
                            {request.requestcode}
                        </span>

                        <div className="flex items-center gap-2.5">
                            <RequestStatusSwitch
                                value={newSttId ?? request.stt?.id}
                                editable={isEditing && request.stt?.id === 1}
                                onChange={(nextId) => setNewSttId(nextId === 2 ? 2 : null)}
                            />
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={isEditing ? handleCancelEdit : handleEdit}
                            >
                                <PencilIcon />
                                {isEditing ? "Cancel Edit" : "Edit"}
                            </Button>
                        </div>
                    </div>
                    <Input
                        type="text"
                        value={editData.promotionname}
                        disabled={!isEditing}
                        onChange={(e) =>
                            setEditData((prev) => ({ ...prev, promotionname: e.target.value }))
                        }
                    />
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto min-h-0 px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
                    {/* Info Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
                        <div className="rounded-xl border border-gray-100 dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.03] px-4 py-3">
                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Requester</p>
                            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {request.employees?.fullname ?? "-"}
                            </p>
                        </div>
                        <div className="rounded-xl border border-gray-100 dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.03] px-4 py-3">
                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Department</p>
                            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {request.department?.deptname ?? "-"}
                            </p>
                        </div>
                        <div className="rounded-xl border border-gray-100 dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.03] px-4 py-3">
                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Created date</p>
                            <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                {formatVNDateTime(request.createdate)}
                            </p>
                        </div>

                        <div className="rounded-xl border border-gray-100 dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.03] px-4 py-3">
                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Start date</p>
                            {isEditing ? (
                                <DatePicker
                                    key={`startdate-${pickerResetKey}`}
                                    id="view-modal-startdate"
                                    defaultDate={editData.startdate || undefined}
                                    onChange={(_dates, dateStr) =>
                                        setEditData((prev) => ({ ...prev, startdate: dateStr }))
                                    }
                                />
                            ) : (
                                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                    {editData.startdate || "-"}
                                </p>
                            )}
                        </div>
                        <div className="rounded-xl border border-gray-100 dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.03] px-4 py-3 [&_.flatpickr-calendar.static]:!left-auto [&_.flatpickr-calendar.static]:!right-0">
                            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">End date</p>
                            {isEditing ? (
                                <DatePicker
                                    key={`enddate-${pickerResetKey}`}
                                    id="view-modal-enddate"
                                    defaultDate={editData.enddate || undefined}
                                    onChange={(_dates, dateStr) =>
                                        setEditData((prev) => ({ ...prev, enddate: dateStr }))
                                    }
                                />
                            ) : (
                                <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
                                    {editData.enddate || "-"}
                                </p>
                            )}
                        </div>

                        {/* Proposal Document Multi-Files Panel */}
                        <ProposalAttachmentCard
                            reqid={request.reqid}
                            requestCode={request.requestcode}
                            deptCode={request.department?.deptcode}
                            proposals={proposals}
                            canEdit={isEditing}
                            onUpdate={(updatedList) => {
                                setProposals(updatedList);
                                request.proposals = updatedList;
                                request.proposal_file_id = updatedList[0]?.fileId || null;
                                request.proposal_file_name = updatedList[0]?.fileName || null;
                                request.proposal_url = updatedList[0]?.url || null;
                            }}
                            className="col-span-2 sm:col-span-3 lg:col-span-5"
                        />
                    </div>

                    {/* Promotion Items Table */}
                    <div className="rounded-xl border border-gray-100 dark:border-white/[0.07] overflow-hidden">
                        <div className="px-4 py-3 border-b border-gray-100 dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.03] flex flex-wrap items-center justify-between gap-2">
                            <p className="text-base font-semibold text-gray-800 dark:text-white/90">
                                Promotion Items
                                <span className="ml-2 text-xs font-normal text-gray-400">
                                    ({details.length} item{details.length !== 1 ? "s" : ""})
                                </span>
                            </p>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                                {!isEditing && details.length > 1 && (
                                    <DetailSortToggle value={viewSort} onChange={setViewSort} />
                                )}
                                {isEditing && viewSort === "itemcode" && (
                                    <span className="text-xs text-gray-500 dark:text-gray-400">
                                        Editing uses the saved order
                                    </span>
                                )}
                                {isEditing && details.length > 1 && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={sortByItemcodeOnce}
                                        title="Reorder rows: Item → Combo → Discount, then by item code. Use the arrows to fine-tune."
                                    >
                                        <ArrowDown01 className="h-4 w-4" aria-hidden="true" /> Sort by item code
                                    </Button>
                                )}
                                {isAdmin && !isEditing && details.some((d) => d.itemtype === "combo") && (
                                    <POSVerifyButton onClick={handleVerifyPOS} loading={verifying} />
                                )}
                                {isEditing && (
                                    <Button variant="outline" size="sm" onClick={handleOpenAddItem}>
                                        <PlusIcon /> Add Item
                                    </Button>
                                )}
                            </div>
                        </div>
                        {verifyError && (
                            <div className="px-4 py-2 text-xs text-red-500 bg-red-50 dark:bg-red-500/10 border-b border-red-100 dark:border-red-500/20">
                                Verify error: {verifyError}
                            </div>
                        )}
                        <div ref={containerRef} className="overflow-x-auto">
                            <table className="min-w-full text-sm">
                                <thead>
                                    <tr className="border-b border-gray-100 dark:border-white/[0.07]">
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap sm:sticky sm:left-0 sm:z-[1] shadow-[inset_-1px_0_0_#f2f4f7] dark:shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)] bg-white dark:bg-gray-900">No.</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">Item Code</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap min-w-[200px]">Item Name</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">Type</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap min-w-[240px]">Description</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">Service Type</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">Discount</th>
                                        <th className="px-4 py-2.5 text-right text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">Price</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">Start</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">End</th>
                                        <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap min-w-[140px]">Notes</th>
                                        {isEditing && (
                                             <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap sm:sticky sm:right-0 sm:z-[1] shadow-[inset_1px_0_0_#f2f4f7] dark:shadow-[inset_1px_0_0_rgba(255,255,255,0.05)] bg-white dark:bg-gray-900">Action</th>
                                        )}
                                        {verifyResults.length > 0 && (
                                            <th className="px-4 py-2.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400 whitespace-nowrap">
                                                POS Status
                                            </th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                                    {details.length === 0 ? (
                                        <tr>
                                            <td colSpan={totalColSpan} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">
                                                No items found.
                                            </td>
                                        </tr>
                                    ) : (
                                        displayedDetails.map((item, idx) => {
                                            const posResult = item.reqdtlid ? verifyMap.get(item.reqdtlid) : undefined;
                                            const isCombo = item.itemtype === "combo";
                                            const isExpanded = expandedDiff === item.reqdtlid;

                                            return (
                                                <React.Fragment key={item.reqdtlid ? `id-${item.reqdtlid}` : `new-${idx}`}>
                                                    <tr
                                                        data-undo-row={isEditing ? idx : undefined}
                                                        className={`motion-safe:transition-colors motion-safe:duration-500 ${isEditing && highlightIndex === idx ? "bg-brand-50 dark:bg-[#281a29]" : "bg-white hover:bg-gray-50 dark:bg-gray-900 dark:hover:bg-[#141c2b]"}`}
                                                    >
                                                        <td className={`${isEditing ? "pl-3 pr-2 py-2" : "px-4 py-3"} text-gray-500 dark:text-gray-400 sm:sticky sm:left-0 sm:z-[1] shadow-[inset_-1px_0_0_#f2f4f7] dark:shadow-[inset_-1px_0_0_rgba(255,255,255,0.05)] bg-inherit`}>
                                                            {isEditing ? (
                                                                <div className="flex items-center gap-1">
                                                                    <span className="w-6 text-right tabular-nums">{idx + 1}</span>
                                                                    <RowMoveButtons
                                                                        index={idx}
                                                                        total={displayedDetails.length}
                                                                        onMove={move}
                                                                        rowLabel={item.itemcode || undefined}
                                                                    />
                                                                </div>
                                                            ) : (
                                                                idx + 1
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-gray-700 dark:text-gray-300 font-medium whitespace-nowrap">{item.itemcode || "-"}</td>
                                                        <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{item.itemname || "-"}</td>
                                                        <td className="px-4 py-3"><ItemTypeChip itemtype={item.itemtype} description={item.description} /></td>
                                                        <td className="px-4 py-3 text-gray-700 dark:text-gray-300">
                                                            <DescriptionCell value={item.description ?? ""} />
                                                        </td>
                                                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400 whitespace-nowrap">{item.servicetype || "-"}</td>
                                                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400 whitespace-nowrap">{item.discount ?? "-"}</td>
                                                        <td className="px-4 py-3 text-gray-700 dark:text-gray-300 font-medium whitespace-nowrap text-right tabular-nums">
                                                            {formatCurrency(item.price)}
                                                        </td>
                                                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400 whitespace-nowrap tabular-nums">{item.startdate || "-"}</td>
                                                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400 whitespace-nowrap tabular-nums">{item.enddate || "-"}</td>
                                                        <td className="px-4 py-3 text-gray-500 dark:text-gray-400">{item.notes || "-"}</td>
                                                        {isEditing && (
                                                            <td className="px-3 py-2 sm:sticky sm:right-0 sm:z-[1] shadow-[inset_1px_0_0_#f2f4f7] dark:shadow-[inset_1px_0_0_rgba(255,255,255,0.05)] bg-inherit">
                                                                <div className="flex items-center gap-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleOpenEditItem(idx)}
                                                                        className="p-1.5 text-gray-500 hover:text-brand-500 rounded transition-colors dark:text-gray-400"
                                                                        aria-label={`Edit row ${idx + 1}${item.itemcode ? ` (${item.itemcode})` : ""}`}
                                                                        title="Edit item"
                                                                    >
                                                                        <PencilIcon />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => deleteRow(idx, e)}
                                                                        data-undo-delete={idx}
                                                                        className={`p-1.5 text-gray-500 hover:text-red-500 rounded dark:text-gray-400 ${undoDeleteButtonClass}`}
                                                                        aria-label={`Delete row ${idx + 1}${item.itemcode ? ` (${item.itemcode})` : ""}`}
                                                                        title="Delete item"
                                                                    >
                                                                        <TrashLidIcon />
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        )}
                                                        {verifyResults.length > 0 && (
                                                            <td className="px-4 py-3">
                                                                <POSVerifyStatusCell
                                                                    posResult={posResult}
                                                                    isCombo={isCombo}
                                                                    isExpanded={isExpanded}
                                                                    onToggle={() => setExpandedDiff(isExpanded ? null : item.reqdtlid)}
                                                                />
                                                            </td>
                                                        )}
                                                    </tr>

                                                    {isExpanded && posResult?.differences && (
                                                        <POSVerifyDiffRow
                                                            colSpan={totalColSpan}
                                                            differences={posResult.differences}
                                                        />
                                                    )}
                                                </React.Fragment>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {verifiedAt && (
                            <div className="px-4 py-2 text-xs text-gray-400 dark:text-gray-500 border-t border-gray-100 dark:border-white/[0.07] text-right">
                                Verified at: {new Date(verifiedAt).toLocaleString("vi-VN")}
                            </div>
                        )}
                    </div>
                </div>

                {/* Fixed Footer */}
                <div className="flex-shrink-0 flex flex-wrap justify-between gap-2 px-4 sm:px-6 lg:px-8 py-4 border-t border-gray-100 dark:border-white/[0.07]">
                    <div>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                exportRequestToExcel(request, displayedDetails).catch((err) =>
                                    toast.error(err.message ?? "Export failed", { position: "top-center" })
                                )
                            }
                        >
                            <FileIcon />
                            <span className="sm:hidden">Excel</span>
                            <span className="hidden sm:inline">Export to Excel</span>
                        </Button>
                    </div>
                    <div className=" flex gap-3">
                        {isEditing && (
                            <Button onClick={handleSave} disabled={saving}>
                                {saving ? "Saving..." : "Save"}
                            </Button>
                        )}
                        <button
                            onClick={handleRequestClose}
                            className="px-5 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-700 transition-colors"
                        >
                            Close
                        </button>
                    </div>
                </div>




            </Modal>

            <ConfirmDialog
                isOpen={confirmDiscard}
                animate={false}
                title="Discard your changes?"
                description={`Your unsaved edits to ${request.requestcode} will be lost.`}
                confirmLabel="Discard"
                cancelLabel="Keep editing"
                onConfirm={() => {
                    setConfirmDiscard(false);
                    onClose();
                }}
                onCancel={() => setConfirmDiscard(false)}
            />

            {/* Item Detail Modal — outside main Modal để tránh z-index conflict */}
            <EditItemModal
                isOpen={itemModal.isOpen}
                editingIndex={editingItemIndex}
                form={itemForm}
                resetKey={itemResetKey}
                selectedType={selectedType}
                onFormChange={(field, value) =>
                    setItemForm((prev) => ({ ...prev, [field]: value }))
                }
                onTypeChange={setSelectedType}
                onComboTotalChange={setComboTotal}
                onConfirm={handleConfirmItem}
                onCancel={handleCancelItem}
            />

            {undoPill}
        </>
    );
}
