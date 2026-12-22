/**
 * Writes the .xlsx files of this feature with exceljs. ONE data sheet:
 * a combo row is followed by its component rows (Type = "component").
 *  - the import template (dropdowns, auto-filled component name/price, hidden item master)
 *  - "export current request in import format" (edit in Excel, import again)
 *  - the error report (same layout + an Issues column, safe to fix and re-upload)
 */
import type ExcelJS from "exceljs";
import type { ImportedRow, Issue, MasterItem, RawComp, RawLine } from "./types.ts";
import { parseDate, parseIntStrict, parseMoney } from "./normalize.ts";
import { parseComboGroups } from "../../utils/comboParser.ts";

export const TEMPLATE_VERSION = 3;
export const DATA_SHEET = "Request Details";
const MIN_DATA_ROWS = 500; // rows pre-formatted with dropdowns / formulas
const BRAND = "FFFF2E2E";

export const HEADERS = ["Type", "Item Code", "Item Name", "Price", "Qty", "Group", "Service Type", "Discount", "Start Date", "End Date", "Notes"] as const;
const AUTO_COLS = [3, 4]; // Item Name / Price: filled by formula on component rows

/** Rows of the request table -> raw lines + components (for "export in import format"). */
export function rowsToRaw(
    rows: Pick<ImportedRow, "itemtype" | "itemcode" | "itemname" | "price" | "servicetype" | "discount" | "startdate" | "enddate" | "notes" | "description" | "_descriptionFull">[]
): { lines: RawLine[]; comps: RawComp[] } {
    const lines: RawLine[] = [];
    const comps: RawComp[] = [];
    rows.forEach((r, i) => {
        const id = `l${i + 1}`;
        lines.push({
            id, srcRow: i + 2,
            type: r.itemtype || "item",
            code: r.itemcode, name: r.itemname,
            price: r.price === null || r.price === undefined ? "" : String(r.price),
            service: r.servicetype, discount: r.discount ?? "",
            start: r.startdate, end: r.enddate, notes: r.notes,
        });
        if ((r.itemtype || "").toLowerCase() === "combo") {
            parseComboGroups(r._descriptionFull || r.description).forEach((g, gi) =>
                g.items.forEach((it) =>
                    comps.push({ id: `c${comps.length + 1}`, srcRow: 0, parentId: id, comboCode: r.itemcode, group: String(gi + 1), itemCode: it.code, qty: String(it.qty) })
                )
            );
        }
    });
    return { lines, comps };
}

type BuildOptions = {
    lines?: RawLine[];
    comps?: RawComp[];
    master: MasterItem[];
    serviceTypes?: string[];
    /** When given, an Issues column + Issues sheet are added (error report). */
    issues?: Issue[];
};

type Entry = { kind: "line"; line: RawLine } | { kind: "comp"; comp: RawComp };

/** Each line followed by its components; components without a combo go last. */
function layout(lines: RawLine[], comps: RawComp[]): Entry[] {
    const out: Entry[] = [];
    const ids = new Set(lines.map((l) => l.id));
    for (const l of lines) {
        out.push({ kind: "line", line: l });
        for (const c of comps) if (c.parentId === l.id) out.push({ kind: "comp", comp: c });
    }
    for (const c of comps) if (!ids.has(c.parentId)) out.push({ kind: "comp", comp: c });
    return out;
}

const numOrText = (s: string): string | number => {
    const p = parseMoney(s);
    return p.ok && p.value !== null ? p.value : s;
};
const intOrText = (s: string): string | number => {
    const p = parseIntStrict(s);
    return p.ok ? p.value : s;
};
const dateOrText = (s: string): string | Date => {
    const p = parseDate(s);
    if (p.ok && p.value) {
        const [y, m, d] = p.value.split("-").map(Number);
        return new Date(Date.UTC(y, m - 1, d));
    }
    return s;
};

function styleHeader(ws: ExcelJS.Worksheet, autoCols: number[] = []) {
    const row = ws.getRow(1);
    row.height = 24;
    row.eachCell((cell, col) => {
        const auto = autoCols.includes(col);
        cell.font = { bold: true, color: { argb: auto ? "FF475467" : "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: auto ? "FFD0D5DD" : BRAND } };
        cell.alignment = { vertical: "middle", horizontal: "left" };
    });
    ws.views = [{ state: "frozen", ySplit: 1 }];
}

export async function buildWorkbook(opts: BuildOptions): Promise<ArrayBuffer> {
    const mod = await import("exceljs");
    const Excel = (mod as unknown as { default?: typeof ExcelJS }).default ?? (mod as unknown as typeof ExcelJS);
    const wb = new Excel.Workbook();
    wb.creator = "Promotion Request System";

    const entries = layout(opts.lines ?? [], opts.comps ?? []);
    const last = Math.max(MIN_DATA_ROWS + 1, entries.length + 50);
    const masterLast = Math.max(2, opts.master.length + 1);

    // ── Request Details (the only data sheet) ────────────────────────────────
    const ws = wb.addWorksheet(DATA_SHEET);
    ws.addRow([...HEADERS]);
    [12, 16, 34, 12, 7, 8, 22, 10, 13, 13, 28].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    styleHeader(ws, AUTO_COLS);

    const rowOf = new Map<string, number>(); // line/comp id -> sheet row
    entries.forEach((e, i) => {
        const r = i + 2;
        if (e.kind === "line") {
            const l = e.line;
            rowOf.set(l.id, r);
            ws.addRow([l.type, l.code, l.name, numOrText(l.price), null, null, l.service, l.discount, dateOrText(l.start), dateOrText(l.end), l.notes]);
        } else {
            const c = e.comp;
            rowOf.set(c.id, r);
            ws.addRow(["component", c.itemCode, null, null, intOrText(c.qty), intOrText(c.group)]);
        }
    });

    const compRow = (r: number) => {
        ws.getCell(`C${r}`).value = {
            formula: `IF($A${r}<>"component","",IF(B${r}="","",IFERROR(INDEX('Item master'!$B$2:$B$${masterLast},MATCH(B${r}&"",'Item master'!$A$2:$A$${masterLast},0)),IF(COUNTIFS($A$2:$A$${last},"item",$B$2:$B$${last},B${r}&"")>0,"(new item in this file)","⚠ not found"))))`,
        };
        ws.getCell(`D${r}`).value = {
            formula: `IF($A${r}<>"component","",IF(B${r}="","",IFERROR(INDEX('Item master'!$C$2:$C$${masterLast},MATCH(B${r}&"",'Item master'!$A$2:$A$${masterLast},0)),"")))`,
        };
    };

    for (let r = 2; r <= last; r++) {
        const e = entries[r - 2];
        // Auto-filled cells: component rows and still-empty rows (typing over them is fine).
        if (!e || e.kind === "comp") compRow(r);
        ws.getCell(`B${r}`).numFmt = "@";
        ws.getCell(`D${r}`).numFmt = "#,##0";
        ws.getCell(`I${r}`).numFmt = "dd/mm/yyyy";
        ws.getCell(`J${r}`).numFmt = "dd/mm/yyyy";
        ws.getCell(`A${r}`).dataValidation = { type: "list", allowBlank: true, formulae: ['"item,combo,discount,component"'], showErrorMessage: true, errorTitle: "Type", error: "Choose item, combo, discount or component." };
        ws.getCell(`E${r}`).dataValidation = { type: "whole", operator: "between", formulae: [1, 10], allowBlank: true, showErrorMessage: true, errorTitle: "Qty", error: "Qty is a whole number from 1 to 10." };
        ws.getCell(`F${r}`).dataValidation = { type: "whole", operator: "between", formulae: [1, 20], allowBlank: true, showErrorMessage: true, errorTitle: "Group", error: "Group is a whole number from 1." };
        ws.getCell(`H${r}`).dataValidation = { type: "list", allowBlank: true, formulae: ['"yes,no"'], showErrorMessage: true, errorTitle: "Discount", error: "Choose yes or no." };
        if (opts.serviceTypes?.length) {
            ws.getCell(`G${r}`).dataValidation = {
                type: "custom", allowBlank: true, formulae: ["TRUE"], showInputMessage: true,
                promptTitle: "Service Type", prompt: `Valid values: ${opts.serviceTypes.join(", ")}. Separate several values with a comma.`.slice(0, 250),
            };
        }
    }

    ws.addConditionalFormatting({
        ref: `A2:K${last}`,
        rules: [
            { type: "expression", formulae: ['$A2="component"'], priority: 1, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFF2F4F7" } } } },
            { type: "expression", formulae: ['$A2="combo"'], priority: 2, style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFEF3F2" } }, font: { bold: true } } },
        ],
    });

    // ── hidden helpers ───────────────────────────────────────────────────────
    const wm = wb.addWorksheet("Item master", { state: "hidden" });
    wm.addRow(["Item Code", "Item Name", "Price"]);
    wm.getColumn(1).numFmt = "@";
    opts.master.forEach((m) => wm.addRow([m.code, m.name, m.price]));
    const meta = wb.addWorksheet("Meta", { state: "hidden" });
    meta.addRow(["templateVersion", TEMPLATE_VERSION]);
    meta.addRow(["generatedAt", new Date().toISOString()]);

    // ── error report extras ──────────────────────────────────────────────────
    if (opts.issues) {
        const errCol = HEADERS.length + 1;
        ws.getCell(1, errCol).value = "Problems";
        ws.getColumn(errCol).width = 80;
        styleHeader(ws, AUTO_COLS);

        const byRow = new Map<number, Issue[]>();
        for (const i of opts.issues) {
            if (i.target.kind === "file") continue;
            const r = rowOf.get(i.target.id);
            if (r === undefined) continue;
            byRow.set(r, [...(byRow.get(r) ?? []), i]);
        }
        for (const [r, list] of byRow) {
            const hasErr = list.some((i) => i.severity === "error");
            ws.getCell(r, errCol).value = list.map((i) => `${i.severity === "error" ? "ERROR" : "Warning"}: ${i.message}`).join("\n");
            ws.getCell(r, errCol).alignment = { wrapText: true, vertical: "top" };
            for (let c = 1; c <= errCol; c++) {
                ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: hasErr ? "FFFEE4E2" : "FFFEF0C7" } };
            }
        }

        const wi = wb.addWorksheet("Issues");
        wi.addRow(["Level", "Row", "Message"]);
        [10, 8, 110].forEach((w, i) => (wi.getColumn(i + 1).width = w));
        styleHeader(wi);
        opts.issues.forEach((i) => {
            const r = i.target.kind === "file" ? undefined : rowOf.get(i.target.id);
            wi.addRow([i.severity === "error" ? "Error" : "Warning", r ?? "", i.message]);
        });
    }

    // ── Guide: last sheet ────────────────────────────────────────────────────
    const guide = wb.addWorksheet("Guide");
    const g: string[] = [
        "HOW TO FILL THIS FILE",
        "",
        "1. Use the sheet “Request Details”. Each row is one Item, Combo or Discount. Pick the Type from the dropdown.",
        "2. For a combo, add one row under it for EACH component. Set Type to “component”, enter the Item Code and the Qty.",
        "   The component’s name and price appear by themselves. You do not type them.",
        "3. Save the file as .xlsx, then click Import Excel in the system. It checks every row and tells you exactly what to fix.",
        "",
        "GROUPS (alternatives)",
        "• Component rows with the SAME Group are alternatives: the customer picks one of them (OR).",
        "• A different Group number is another part of the combo (AND). A combo needs at least 2 groups.",
        "• If you leave Group empty, that component becomes its own group.",
        "",
        "EXAMPLE",
        "   Type        Item Code  Item Name        Price   Qty  Group",
        "   combo       20001      Chicken + Drink  65000",
        "   component   100002     (auto)           (auto)  1    1      ← 2 pc chicken",
        "   component   300002     (auto)           (auto)  1    1      ← OR a shrimp burger (same group)",
        "   component   700070     (auto)           (auto)  2    2      ← AND 2 Pepsi (group 2)",
        "",
        "GOOD TO KNOW",
        "• Component prices always come from the system. A price written in the file is ignored.",
        "• A NEW item of this request can be a component: just add its own item row somewhere in the sheet.",
        "• Components belong to the nearest combo ABOVE them. Do not sort or filter the sheet in a way that separates them.",
        "• Dates: dd/mm/yyyy. Service Type: several values separated by a comma. Only .xlsx files are accepted.",
    ];
    g.forEach((t) => guide.addRow([t]));
    guide.getColumn(1).width = 120;
    guide.getCell("A1").font = { bold: true, size: 14 };
    for (const r of [8, 13, 20]) guide.getCell(`A${r}`).font = { bold: true };
    for (const r of [15, 16, 17, 18]) guide.getCell(`A${r}`).font = { name: "Consolas" };

    return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
