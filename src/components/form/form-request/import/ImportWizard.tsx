"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CornerDownRight, CheckCircle2, Download, FileSpreadsheet, Plus, Trash2, Upload, XCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import { useItemMaster } from "@/hooks/useItemMaster";
import { readWorkbook, ImportFileError } from "@/lib/import/request/readWorkbook";
import { parseSheets } from "@/lib/import/request/parseSheets";
import { buildPlan, emptyComp, emptyLine } from "@/lib/import/request/plan";
import { buildWorkbook } from "@/lib/import/request/workbook";
import { isOrWithPrevious, toggleOr } from "@/lib/import/request/groups";
import { MAX_COMPONENTS } from "@/lib/import/request/plan";
import { parseMoney } from "@/lib/import/request/normalize";
import { downloadBuffer, downloadRequestTemplate, downloadRowsInImportFormat } from "@/lib/import/request/client";
import type { Issue, ParsedFile, RawComp, RawLine } from "@/lib/import/request/types";
import { renumberRows } from "@/lib/utils/detailOrder";
import type { Row } from "../requestDetailExcel";
import ItemCombobox, { type PickOption, type Tone } from "./ItemCombobox";
import ServiceTypeCell from "./ServiceTypeCell";
import DateCell from "./DateCell";

type Mode = "append" | "replace";

type Props = {
    isOpen: boolean;
    onClose: () => void;
    existingRows: Row[];
    onImport: (rows: Row[], mode: Mode) => void;
};

const TH = "px-2 py-2.5 text-start text-theme-xs font-medium text-gray-500 whitespace-nowrap dark:text-gray-400";
const INPUT = "h-8 w-full rounded-md border bg-white px-2 text-xs text-gray-800 outline-none focus:ring-2 focus:ring-brand-500/40 dark:bg-gray-900 dark:text-white/90";
const toneBorder = (t: Tone) =>
    t === "error"
        ? "border-error-500 bg-error-50 dark:bg-error-500/10"
        : t === "warning"
          ? "border-warning-500 bg-warning-50 dark:bg-warning-500/10"
          : "border-gray-200 dark:border-gray-700";
const fmt = (n: number) => n.toLocaleString("vi-VN");

export default function ImportWizard({ isOpen, onClose, existingRows, onImport }: Props) {
    const { master, serviceTypes, loading, error, reload } = useItemMaster(isOpen);
    const [parsed, setParsed] = useState<ParsedFile | null>(null);
    const [lines, setLines] = useState<RawLine[]>([]);
    const [comps, setComps] = useState<RawComp[]>([]);
    const [fileName, setFileName] = useState("");
    const [reading, setReading] = useState(false);
    const [readError, setReadError] = useState<string | null>(null);
    const [mode, setMode] = useState<Mode>("append");
    const [onlyProblems, setOnlyProblems] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const seq = useRef(0);
    const fileRef = useRef<HTMLInputElement>(null);

    const effectiveMode: Mode = existingRows.length === 0 ? "replace" : mode;

    const reset = useCallback(() => {
        setParsed(null);
        setLines([]);
        setComps([]);
        setFileName("");
        setReadError(null);
        setOnlyProblems(false);
        if (fileRef.current) fileRef.current.value = "";
    }, []);

    const close = () => {
        reset();
        onClose();
    };

    const handleFile = async (file: File | undefined) => {
        if (!file || !master || !serviceTypes) return;
        setReading(true);
        setReadError(null);
        try {
            const p = parseSheets(await readWorkbook(await file.arrayBuffer()));
            setParsed(p);
            setLines(p.lines);
            setComps(p.comps);
            setFileName(file.name);
        } catch (e) {
            setReadError(e instanceof ImportFileError ? e.message : "The file could not be read. Please check that it is an Excel (.xlsx) file.");
        } finally {
            setReading(false);
            if (fileRef.current) fileRef.current.value = "";
        }
    };

    // Re-validated after every edit: the plan is a pure function of the table below.
    const plan = useMemo(() => {
        if (!parsed || !master) return null;
        return buildPlan(
            { lines, comps, legacy: parsed.legacy, fileIssues: parsed.fileIssues, sheetNames: parsed.sheetNames },
            {
                master,
                serviceTypes,
                existingRows: effectiveMode === "append" ? existingRows : [],
                startNo: effectiveMode === "append" ? existingRows.length : 0,
            }
        );
    }, [parsed, master, serviceTypes, lines, comps, existingRows, effectiveMode]);

    const issuesOf = useMemo(() => {
        const m = new Map<string, Issue[]>();
        for (const i of plan?.issues ?? []) {
            if (i.target.kind === "file") continue;
            m.set(i.target.id, [...(m.get(i.target.id) ?? []), i]);
        }
        return m;
    }, [plan]);

    const toneOf = (id: string, field?: string): Tone => {
        const list = (issuesOf.get(id) ?? []).filter((i) => !field || (i.target as { field?: string }).field === field);
        if (list.some((i) => i.severity === "error")) return "error";
        if (list.length) return "warning";
        return null;
    };
    const titleOf = (id: string, field: string) =>
        (issuesOf.get(id) ?? []).filter((i) => (i.target as { field?: string }).field === field).map((i) => i.message).join("\n") || undefined;

    // Items the pick lists offer: the system's items + new items typed in this file.
    const options = useMemo<PickOption[]>(() => {
        const fileItems: PickOption[] = lines
            .filter((l) => l.code && l.type.toLowerCase() === "item")
            .map((l) => {
                const p = parseMoney(l.price);
                return { code: l.code, name: l.name, price: p.ok ? p.value : null, active: true, source: "file" as const };
            });
        const fileCodes = new Set(fileItems.map((o) => o.code.toLowerCase()));
        const sys: PickOption[] = (master ?? [])
            .filter((m) => !fileCodes.has(m.code.toLowerCase()))
            .map((m) => ({ code: m.code, name: m.name, price: m.price, active: m.active, source: "system" as const }));
        return [...fileItems, ...sys];
    }, [lines, master]);
    const lineOptions = useMemo(() => options.filter((o) => o.source === "system"), [options]);

    const maxPriceOf = useMemo(() => {
        const m = new Map<string, number>();
        for (const p of plan?.lines ?? []) if (p.componentTotal !== null) m.set(p.line.id, p.componentTotal);
        return m;
    }, [plan]);

    const qtyCountOf = useMemo(() => {
        const m = new Map<string, number>();
        for (const p of plan?.lines ?? []) if (p.componentQty !== null) m.set(p.line.id, p.componentQty);
        return m;
    }, [plan]);

    const resolvedOf = useMemo(() => {
        const m = new Map<string, { name: string; price: number } | null>();
        for (const p of plan?.lines ?? []) for (const rc of p.comps) m.set(rc.comp.id, rc.item ? { name: rc.item.name, price: rc.item.unitPrice } : null);
        return m;
    }, [plan]);

    const updateLine = (id: string, patch: Partial<RawLine>) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    const updateComp = (id: string, patch: Partial<RawComp>) => setComps((cs) => cs.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    const addLine = () => setLines((ls) => [...ls, emptyLine(`ln${++seq.current}`)]);
    const addComp = (line: RawLine) => setComps((cs) => [...cs, emptyComp(`cp${++seq.current}`, line.id, line.code)]);
    /** Flip OR <-> AND in front of the component at `index` of this combo (display order). */
    const toggleConnector = (ordered: RawComp[], index: number) => {
        const next = toggleOr(ordered, index);
        setComps((cs) => cs.map((c) => (next.has(c.id) ? { ...c, group: next.get(c.id)! } : c)));
    };
    const removeLine = (id: string) => {
        setLines((ls) => ls.filter((l) => l.id !== id));
        setComps((cs) => cs.filter((c) => c.parentId !== id));
    };

    const handleErrorReport = async () => {
        if (!plan || !master) return;
        const buf = await buildWorkbook({ lines, comps, master, serviceTypes, issues: plan.issues });
        downloadBuffer(buf, `import-problems-${fileName.replace(/\.xlsx$/i, "")}.xlsx`);
    };

    const handleConfirm = () => {
        if (!plan?.canImport) return;
        onImport(renumberRows(plan.rows) as Row[], effectiveMode);
        toast.success(`Imported ${plan.rows.length} row${plan.rows.length > 1 ? "s" : ""}.`, { position: "top-center" });
        reset();
        onClose();
    };

    const safe = (fn: () => Promise<void>, msg: string) => () => {
        fn().catch(() => toast.error(msg, { position: "top-center" }));
    };

    const ready = !!master && !!serviceTypes && !loading;

    // ── blocks: a line followed by its components ────────────────────────────
    const blocks = useMemo(() => {
        const ids = new Set(lines.map((l) => l.id));
        const list = lines.map((l) => ({ line: l as RawLine | null, comps: comps.filter((c) => c.parentId === l.id) }));
        const orphans = comps.filter((c) => !ids.has(c.parentId));
        if (orphans.length) list.push({ line: null, comps: orphans });
        return list;
    }, [lines, comps]);

    const hasProblem = (b: (typeof blocks)[number]) => (b.line && issuesOf.has(b.line.id)) || b.comps.some((c) => issuesOf.has(c.id));
    const visibleBlocks = onlyProblems ? blocks.filter(hasProblem) : blocks;

    const IssueRow = ({ ids, sub }: { ids: string[]; sub?: boolean }) => {
        const list = ids.flatMap((id) => issuesOf.get(id) ?? []);
        if (!list.length) return null;
        return (
            <tr className={sub ? "bg-gray-50/70 dark:bg-white/[0.02]" : ""}>
                <td />
                <td colSpan={12} className="px-2 pb-2 pt-0">
                    <ul className="space-y-0.5">
                        {list.map((i, k) => (
                            <li key={k} className={`flex items-start gap-1.5 text-xs ${i.severity === "error" ? "text-error-700 dark:text-error-400" : "text-warning-700 dark:text-warning-400"}`}>
                                {i.severity === "error" ? <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
                                <span>{i.message}</span>
                            </li>
                        ))}
                    </ul>
                </td>
                <td />
            </tr>
        );
    };

    return (
        <Modal isOpen={isOpen} onClose={close} className="max-w-[min(1500px,96vw)] max-h-[92vh] flex flex-col p-0">
            {/* Header */}
            <div className="flex-shrink-0 border-b border-gray-100 px-6 pb-4 pt-14 dark:border-white/[0.07] lg:px-8">
                <h4 className="text-lg font-medium text-gray-800 dark:text-white/90">Import from Excel</h4>
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    {parsed
                        ? `File: ${fileName}. Check the rows below and fix anything marked in red. Nothing is added to the request until every row is valid.`
                        : "Upload the template. Names and prices come from the system, and every row is checked before anything is added."}
                </p>
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 overflow-auto px-6 py-5 lg:px-8">
                {!parsed && (
                    <div className="space-y-4">
                        {error && (
                            <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
                                <span>Could not load the item list ({error.message}).</span>
                                <button type="button" onClick={() => reload()} className="font-medium underline">Try again</button>
                            </div>
                        )}
                        <div
                            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={(e) => { e.preventDefault(); setDragOver(false); if (ready) void handleFile(e.dataTransfer.files?.[0]); }}
                            className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors ${dragOver ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-gray-300 dark:border-gray-700"}`}
                        >
                            <FileSpreadsheet className="h-10 w-10 text-gray-400" aria-hidden />
                            <p className="text-sm text-gray-700 dark:text-gray-300">Drag an .xlsx file here, or</p>
                            <Button size="sm" disabled={!ready || reading} onClick={() => fileRef.current?.click()} startIcon={<Upload className="h-4 w-4" />}>
                                {reading ? "Reading…" : loading ? "Loading item list…" : "Choose file"}
                            </Button>
                            <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => void handleFile(e.target.files?.[0])} />
                            {readError && <p role="alert" className="max-w-xl text-sm text-error-600 dark:text-error-400">{readError}</p>}
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <button type="button" onClick={safe(downloadRequestTemplate, "Could not create the template.")} className="flex items-start gap-3 rounded-lg border border-gray-200 p-4 text-start hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-white/[0.04]">
                                <Download className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden />
                                <span>
                                    <span className="block text-sm font-medium text-gray-800 dark:text-white/90">Download the template</span>
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">One sheet. Dropdowns for Type; component names and prices fill in by themselves.</span>
                                </span>
                            </button>
                            <button
                                type="button"
                                disabled={existingRows.length === 0}
                                onClick={safe(() => downloadRowsInImportFormat(existingRows), "Could not export the table.")}
                                className="flex items-start gap-3 rounded-lg border border-gray-200 p-4 text-start hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:hover:bg-white/[0.04]"
                            >
                                <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" aria-hidden />
                                <span>
                                    <span className="block text-sm font-medium text-gray-800 dark:text-white/90">Export the current table</span>
                                    <span className="block text-xs text-gray-500 dark:text-gray-400">{existingRows.length === 0 ? "Available once the table has rows." : "Same layout as the template: edit in Excel, then import again."}</span>
                                </span>
                            </button>
                        </div>
                        <ul className="list-disc space-y-1 pl-5 text-xs text-gray-500 dark:text-gray-400">
                            <li>For a combo, add one “component” row under it for each item. Rows with the same Group are alternatives (OR).</li>
                            <li>Component names and prices always come from the system, not from the file. A new item of this request can be a component too.</li>
                            <li>Files from the older templates still work and are converted automatically.</li>
                        </ul>
                    </div>
                )}

                {parsed && plan && (
                    <div className="space-y-4">
                        {/* Summary + tools */}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-full bg-gray-100 px-2.5 py-1 font-medium text-gray-700 dark:bg-white/[0.06] dark:text-gray-300">
                                {plan.stats.items} item · {plan.stats.combos} combo ({plan.stats.components} components) · {plan.stats.discounts} discount
                            </span>
                            {plan.errorCount > 0 ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-error-50 px-2.5 py-1 font-medium text-error-700 dark:bg-error-500/10 dark:text-error-400"><XCircle className="h-3.5 w-3.5" aria-hidden />{plan.errorCount} error{plan.errorCount > 1 ? "s" : ""} to fix</span>
                            ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-success-50 px-2.5 py-1 font-medium text-success-700 dark:bg-success-500/10 dark:text-success-400"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />All rows are valid</span>
                            )}
                            {plan.warningCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-warning-50 px-2.5 py-1 font-medium text-warning-700 dark:bg-warning-500/10 dark:text-warning-400"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />{plan.warningCount} warning{plan.warningCount > 1 ? "s" : ""} (you can still import)</span>
                            )}
                            <label className="ml-auto flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
                                <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
                                Show only rows with problems
                            </label>
                            <button type="button" onClick={addLine} className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline"><Plus className="h-3.5 w-3.5" aria-hidden />Add row</button>
                        </div>

                        {parsed.legacy && (
                            <div className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-gray-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-gray-300">
                                This file uses an older template. It was converted, and component names and prices were read again from the system. Please check the combos below.
                            </div>
                        )}
                        {plan.issues.filter((i) => i.target.kind === "file").map((i, k) => (
                            <div key={k} role="alert" className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">{i.message}</div>
                        ))}

                        {/* Table: same look as Request Details */}
                        <div className="rounded-xl border border-gray-200 dark:border-white/[0.05]">
                            <table className="w-full min-w-[1400px] text-start">
                                <thead className="border-b border-gray-100 dark:border-white/[0.05]">
                                    <tr>
                                        <th className={`${TH} w-12`}>No.</th>
                                        <th className={`${TH} w-32`}>Type</th>
                                        <th className={`${TH} w-36`}>Item Code</th>
                                        <th className={`${TH} min-w-[220px]`}>Item Name</th>
                                        <th className={`${TH} w-28 text-end`}>Price</th>
                                        <th className={`${TH} w-16`}>Qty</th>
                                        <th className={`${TH} w-20`}>Group</th>
                                        <th className={`${TH} w-44`}>Service Type</th>
                                        <th className={`${TH} w-20`}>Disc.</th>
                                        <th className={`${TH} w-36`}>Start Date</th>
                                        <th className={`${TH} w-36`}>End Date</th>
                                        <th className={`${TH} min-w-[140px]`}>Notes</th>
                                        <th className={`${TH} w-12`}><span className="sr-only">Remove</span></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleBlocks.length === 0 && (
                                        <tr><td colSpan={13} className="px-4 py-10 text-center text-sm text-gray-500">{onlyProblems ? "No rows with problems." : "No rows. Use “Add row”."}</td></tr>
                                    )}
                                    {visibleBlocks.map((b) => {
                                        const l = b.line;
                                        const lineNo = l ? lines.indexOf(l) + 1 : 0;
                                        const isCombo = !!l && (l.type.toLowerCase() === "combo" || (l.type === "" && b.comps.length > 0));
                                        const rowTone = l ? toneOf(l.id) : null;
                                        return (
                                            <React.Fragment key={l?.id ?? "orphans"}>
                                                {l ? (
                                                    <tr className={`border-t border-gray-100 align-top dark:border-white/[0.05] ${rowTone === "error" ? "bg-error-50/40 dark:bg-error-500/[0.06]" : rowTone === "warning" ? "bg-warning-50/40 dark:bg-warning-500/[0.06]" : ""}`}>
                                                        <td className="px-2 py-2 text-theme-sm tabular-nums text-gray-500">{lineNo}</td>
                                                        <td className="px-1 py-1.5">
                                                            <select aria-label="Type" title={titleOf(l.id, "type")} className={`${INPUT} ${toneBorder(toneOf(l.id, "type"))}`} value={l.type} onChange={(e) => updateLine(l.id, { type: e.target.value })}>
                                                                {!["item", "combo", "discount"].includes(l.type.toLowerCase()) && <option value={l.type}>{l.type || "(auto)"}</option>}
                                                                <option value="item">Item</option>
                                                                <option value="combo">Combo</option>
                                                                <option value="discount">Discount</option>
                                                            </select>
                                                        </td>
                                                        <td className="px-1 py-1.5">
                                                            <ItemCombobox
                                                                ariaLabel="Item Code" freeText value={l.code} options={lineOptions} tone={toneOf(l.id, "code")} title={titleOf(l.id, "code")}
                                                                onType={(t) => updateLine(l.id, { code: t })}
                                                                onPick={(o) => updateLine(l.id, { code: o.code, name: o.name, ...(l.price === "" && o.price !== null ? { price: String(o.price) } : {}) })}
                                                            />
                                                        </td>
                                                        <td className="px-1 py-1.5">
                                                            <ItemCombobox
                                                                ariaLabel="Item Name" freeText value={l.name} options={lineOptions} tone={toneOf(l.id, "name")} title={titleOf(l.id, "name")}
                                                                onType={(t) => updateLine(l.id, { name: t })}
                                                                onPick={(o) => updateLine(l.id, { code: o.code, name: o.name, ...(l.price === "" && o.price !== null ? { price: String(o.price) } : {}) })}
                                                            />
                                                            {isCombo && qtyCountOf.has(l.id) && (
                                                                <p className={`mt-0.5 text-[11px] ${qtyCountOf.get(l.id)! > MAX_COMPONENTS ? "font-medium text-error-600" : "text-gray-500"}`} title="Alternatives (OR) in the same group count once">
                                                                    Components {qtyCountOf.get(l.id)}/{MAX_COMPONENTS}
                                                                </p>
                                                            )}
                                                        </td>
                                                        <td className="px-1 py-1.5">
                                                            <input aria-label="Price" inputMode="numeric" title={titleOf(l.id, "price")} className={`${INPUT} text-end tabular-nums ${toneBorder(toneOf(l.id, "price"))}`} value={l.price} onChange={(e) => updateLine(l.id, { price: e.target.value })} />
                                                            {isCombo && maxPriceOf.has(l.id) && <p className="mt-0.5 text-end text-[11px] text-gray-500">Max {fmt(maxPriceOf.get(l.id)!)}</p>}
                                                        </td>
                                                        <td className="px-1 py-1.5" />
                                                        <td className="px-1 py-1.5" />
                                                        <td className="px-1 py-1.5"><ServiceTypeCell value={l.service} options={serviceTypes ?? []} tone={toneOf(l.id, "service")} title={titleOf(l.id, "service")} onChange={(v) => updateLine(l.id, { service: v })} /></td>
                                                        <td className="px-1 py-1.5">
                                                            <select aria-label="Discount" title={titleOf(l.id, "discount")} className={`${INPUT} ${toneBorder(toneOf(l.id, "discount"))}`} value={["yes", "no"].includes(l.discount.toLowerCase()) ? l.discount.toLowerCase() : l.discount === "" ? "no" : l.discount} onChange={(e) => updateLine(l.id, { discount: e.target.value })}>
                                                                {!["yes", "no", ""].includes(l.discount.toLowerCase()) && <option value={l.discount}>{l.discount}</option>}
                                                                <option value="no">No</option>
                                                                <option value="yes">Yes</option>
                                                            </select>
                                                        </td>
                                                        <td className="px-1 py-1.5"><DateCell id={`imp-${l.id}-start`} value={l.start} tone={toneOf(l.id, "start")} title={titleOf(l.id, "start")} onChange={(v) => updateLine(l.id, { start: v })} /></td>
                                                        <td className="px-1 py-1.5"><DateCell id={`imp-${l.id}-end`} value={l.end} tone={toneOf(l.id, "end")} title={titleOf(l.id, "end")} onChange={(v) => updateLine(l.id, { end: v })} /></td>
                                                        <td className="px-1 py-1.5"><input aria-label="Notes" className={`${INPUT} ${toneBorder(null)}`} value={l.notes} onChange={(e) => updateLine(l.id, { notes: e.target.value })} /></td>
                                                        <td className="px-1 py-1.5"><button type="button" aria-label={`Remove row ${lineNo}${l.code ? ` (${l.code})` : ""}`} title="Remove row and its components" onClick={() => removeLine(l.id)} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-error-50 hover:text-error-700"><Trash2 className="h-4 w-4" aria-hidden /></button></td>
                                                    </tr>
                                                ) : (
                                                    <tr className="border-t border-gray-100 bg-error-50/40 dark:border-white/[0.05]"><td colSpan={13} className="px-3 py-2 text-xs font-medium text-error-700">Components that are not under a combo</td></tr>
                                                )}
                                                {l && <IssueRow ids={[l.id]} />}

                                                {b.comps.map((c, ci) => {
                                                    const info = resolvedOf.get(c.id);
                                                    const prev = ci > 0 ? b.comps[ci - 1] : null;
                                                    const isOr = isOrWithPrevious(b.comps, ci);
                                                    const ct = toneOf(c.id);
                                                    return (
                                                        <React.Fragment key={c.id}>
                                                            {l && prev && (
                                                                <tr className="bg-gray-50/70 dark:bg-white/[0.02]">
                                                                    <td />
                                                                    <td colSpan={12} className="py-0.5 pl-9">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => toggleConnector(b.comps, ci)}
                                                                            aria-label={`${isOr ? "OR" : "AND"} between ${prev.itemCode || "component"} and ${c.itemCode || "component"}. Click to switch to ${isOr ? "AND" : "OR"}.`}
                                                                            title={isOr ? "OR: the customer picks one of these. Click to change to AND." : "AND: both are part of the combo. Click to change to OR (alternative)."}
                                                                            className={`inline-flex h-5 min-w-[2.75rem] items-center justify-center rounded-full border px-2 text-[10px] font-bold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 ${isOr ? "border-brand-500 bg-brand-500 text-white hover:bg-brand-600" : "border-dashed border-gray-300 bg-white text-gray-400 hover:border-brand-500 hover:text-brand-600 dark:border-gray-600 dark:bg-gray-900"}`}
                                                                        >
                                                                            {isOr ? "OR" : "AND"}
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            )}
                                                            <tr className={`align-top ${ct === "error" ? "bg-error-50/40 dark:bg-error-500/[0.06]" : ct === "warning" ? "bg-warning-50/40 dark:bg-warning-500/[0.06]" : "bg-gray-50/70 dark:bg-white/[0.02]"}`}>
                                                                <td />
                                                                <td className="px-1 py-1.5">
                                                                    <span className="inline-flex items-center gap-1 pl-3 text-xs text-gray-500"><CornerDownRight className="h-3.5 w-3.5" aria-hidden />Component</span>
                                                                </td>
                                                                <td className="px-1 py-1.5">
                                                                    <ItemCombobox
                                                                        ariaLabel="Component Item Code" freeText value={c.itemCode} options={options} tone={toneOf(c.id, "itemCode")} title={titleOf(c.id, "itemCode")}
                                                                        onType={(t) => updateComp(c.id, { itemCode: t })}
                                                                        onPick={(o) => updateComp(c.id, { itemCode: o.code })}
                                                                    />
                                                                </td>
                                                                <td className="px-1 py-1.5">
                                                                    <ItemCombobox
                                                                        ariaLabel="Component Item Name" freeText={false} value={c.itemCode} display={info?.name ?? ""} options={options} tone={null} placeholder="Pick an item…"
                                                                        onPick={(o) => updateComp(c.id, { itemCode: o.code })}
                                                                    />
                                                                </td>
                                                                <td className="px-2 py-2 text-end text-theme-sm tabular-nums text-gray-600 dark:text-gray-300">{info ? fmt(info.price) : ""}</td>
                                                                <td className="px-1 py-1.5"><input aria-label="Qty" inputMode="numeric" title={titleOf(c.id, "qty")} className={`${INPUT} ${toneBorder(toneOf(c.id, "qty"))}`} value={c.qty} onChange={(e) => updateComp(c.id, { qty: e.target.value })} /></td>
                                                                <td className="px-1 py-1.5"><input aria-label="Group" inputMode="numeric" placeholder="auto" title={titleOf(c.id, "group") ?? "Same Group = alternatives (OR)"} className={`${INPUT} ${toneBorder(toneOf(c.id, "group"))}`} value={c.group} onChange={(e) => updateComp(c.id, { group: e.target.value })} /></td>
                                                                <td colSpan={5} />
                                                                <td className="px-1 py-1.5"><button type="button" aria-label={`Remove component ${c.itemCode}`} title="Remove component" onClick={() => setComps((cs) => cs.filter((x) => x.id !== c.id))} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-error-50 hover:text-error-700"><Trash2 className="h-4 w-4" aria-hidden /></button></td>
                                                            </tr>
                                                            <IssueRow ids={[c.id]} sub />
                                                        </React.Fragment>
                                                    );
                                                })}

                                                {l && isCombo && (
                                                    <tr className="bg-gray-50/70 dark:bg-white/[0.02]">
                                                        <td />
                                                        <td colSpan={12} className="px-3 py-1.5">
                                                            <button type="button" onClick={() => addComp(l)} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"><Plus className="h-3.5 w-3.5" aria-hidden />Add component</button>
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Component names and prices come from the system. Click OR / AND between two components to switch them. OR = the customer picks one; AND = both are in the combo.</p>
                    </div>
                )}
            </div>

            {/* Footer */}
            <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-6 py-4 dark:border-white/[0.07] lg:px-8">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                    {parsed && (
                        <>
                            <button type="button" onClick={reset} className="font-medium text-gray-600 hover:text-brand-600 dark:text-gray-300">Choose another file</button>
                            {plan && plan.issues.length > 0 && (
                                <button type="button" onClick={safe(handleErrorReport, "Could not create the report.")} className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline"><Download className="h-3.5 w-3.5" aria-hidden />Download problem report (.xlsx)</button>
                            )}
                            {existingRows.length > 0 && (
                                <fieldset className="flex items-center gap-3 text-gray-700 dark:text-gray-300">
                                    <legend className="sr-only">Import mode</legend>
                                    <label className="flex items-center gap-1.5"><input type="radio" name="import-mode" checked={mode === "append"} onChange={() => setMode("append")} />Add to the end</label>
                                    <label className="flex items-center gap-1.5"><input type="radio" name="import-mode" checked={mode === "replace"} onChange={() => setMode("replace")} />Replace the {existingRows.length} existing row{existingRows.length > 1 ? "s" : ""}</label>
                                </fieldset>
                            )}
                        </>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={close}>Cancel</Button>
                    {parsed && (
                        <Button size="sm" disabled={!plan?.canImport} onClick={handleConfirm} title={plan?.canImport ? undefined : "Fix every error first"}>
                            {plan?.canImport ? `Import ${plan.rows.length} row${plan.rows.length > 1 ? "s" : ""}` : plan && plan.errorCount > 0 ? `Fix ${plan.errorCount} error${plan.errorCount > 1 ? "s" : ""} to import` : "Import"}
                        </Button>
                    )}
                </div>
            </div>
        </Modal>
    );
}
