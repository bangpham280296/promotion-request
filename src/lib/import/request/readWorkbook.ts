import type ExcelJS from "exceljs";
import type { RawSheet } from "./types.ts";

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS_PER_SHEET = 2000;

export class ImportFileError extends Error {}

/** exceljs cell value -> plain value (formula results, rich text, hyperlinks, dates). */
export function cellToPlain(v: ExcelJS.CellValue | undefined): unknown {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) {
        if (isNaN(v.getTime())) return "";
        // exceljs gives UTC midnight for date cells; keep the calendar day, not the instant.
        return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, "0")}-${String(v.getUTCDate()).padStart(2, "0")}`;
    }
    if (typeof v === "object") {
        const o = v as unknown as Record<string, unknown>;
        if ("result" in o) return cellToPlain(o.result as ExcelJS.CellValue);
        if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((r) => r.text).join("");
        if (typeof o.text === "string") return o.text;
        if ("error" in o) return "";
        return "";
    }
    return v;
}

/** Read every visible sheet into a plain grid. Accepts .xlsx only. */
export async function readWorkbook(buffer: ArrayBuffer): Promise<RawSheet[]> {
    if (buffer.byteLength > MAX_FILE_BYTES) {
        throw new ImportFileError("This file is too large (5 MB maximum).");
    }
    const bytes = new Uint8Array(buffer);
    // .xlsx is a zip ("PK"); old .xls is not.
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
        throw new ImportFileError("Only .xlsx files can be read. Open the file in Excel and use Save As → Excel Workbook (.xlsx).");
    }
    const mod = await import("exceljs");
    const Workbook = (mod as unknown as { default?: typeof ExcelJS }).default?.Workbook ?? (mod as unknown as typeof ExcelJS).Workbook;
    const wb = new Workbook();
    try {
        await wb.xlsx.load(buffer);
    } catch {
        throw new ImportFileError("The file could not be read. It may be damaged or password-protected.");
    }

    const sheets: RawSheet[] = [];
    wb.eachSheet((ws) => {
        if (ws.state !== "visible") return;
        if (ws.actualRowCount > MAX_ROWS_PER_SHEET + 50) {
            throw new ImportFileError(`Sheet "${ws.name}" has too many rows (${MAX_ROWS_PER_SHEET} maximum).`);
        }
        const rows: unknown[][] = [];
        for (let r = 1; r <= ws.rowCount; r++) {
            const row = ws.getRow(r);
            const cells: unknown[] = [];
            for (let c = 1; c <= Math.max(ws.columnCount, 1); c++) cells.push(cellToPlain(row.getCell(c).value));
            rows.push(cells);
        }
        sheets.push({ name: ws.name, rows });
    });
    return sheets;
}
