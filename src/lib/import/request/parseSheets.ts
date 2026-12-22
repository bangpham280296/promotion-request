import type { Issue, ParsedFile, RawComp, RawLine, RawSheet } from "./types.ts";
import { codeKey, headerKey, normCode, normText } from "./normalize.ts";
import { parseComboGroups } from "../../utils/comboParser.ts";

/** Accepted header spellings (after headerKey: lowercase, no accents/spaces). */
const LINE_COLS = {
    type: ["type", "loai", "loaimon", "itemtype"],
    code: ["itemcode", "code", "mamon", "ma", "macode"],
    name: ["itemname", "name", "tenmon", "ten"],
    price: ["price", "gia", "giaban", "giadexuat"],
    qty: ["qty", "quantity", "sl", "soluong"],
    group: ["group", "nhom", "slot", "groupno", "nhomso"],
    service: ["servicetype", "service", "dichvu", "kenhban", "loaihinhphucvu"],
    discount: ["discount", "giamgia"],
    start: ["startdate", "start", "ngaybatdau", "tungay"],
    end: ["enddate", "end", "ngayketthuc", "denngay"],
    notes: ["notes", "note", "ghichu"],
    description: ["description", "mota", "thanhphan"],
} as const;

/** Second sheet of the previous template version (kept so those files still import). */
const COMP_COLS = {
    comboCode: ["combocode", "combo", "macombo", "belongstocombo"],
    group: ["group", "nhom", "slot", "groupno", "nhomso"],
    itemCode: ["itemcode", "code", "mamon", "mathanhphan", "componentcode", "item"],
    qty: ["qty", "quantity", "sl", "soluong"],
} as const;

/** Values of the Type column that mark a component row. */
const COMPONENT_TYPES = ["component", "comp", "components", "thanhphan"];

type ColMap<T extends string> = Partial<Record<T, number>>;

function mapHeader<T extends string>(headerRow: unknown[], spec: Record<T, readonly string[]>): ColMap<T> {
    const out: ColMap<T> = {};
    headerRow.forEach((cell, idx) => {
        const k = headerKey(cell);
        if (!k) return;
        for (const field of Object.keys(spec) as T[]) {
            if (out[field] === undefined && spec[field].includes(k)) out[field] = idx;
        }
    });
    return out;
}

function findHeaderRow<T extends string>(
    sheet: RawSheet,
    spec: Record<T, readonly string[]>,
    ok: (m: ColMap<T>) => boolean
): { index: number; map: ColMap<T> } | null {
    for (let i = 0; i < Math.min(sheet.rows.length, 15); i++) {
        const map = mapHeader(sheet.rows[i], spec);
        if (ok(map)) return { index: i, map };
    }
    return null;
}

const cell = (row: unknown[], idx: number | undefined): unknown => (idx === undefined ? "" : row[idx]);
const isBlank = (row: unknown[]) => row.every((c) => normText(c) === "");

/**
 * Turn the sheets of a workbook into raw (text) lines and components.
 *
 * Current layout: ONE sheet. A component row (Type = "component") belongs to the
 * nearest row above it that is not a component, i.e. its combo.
 * Also understood: the previous 2-sheet layout and the very first layout
 * (components packed in a Description cell).
 */
export function parseSheets(sheets: RawSheet[]): ParsedFile {
    const fileIssues: Issue[] = [];
    const lines: RawLine[] = [];
    const comps: RawComp[] = [];
    let legacy = false;
    let linesSheet: string | null = null;
    let compsSheet: string | null = null;

    // Previous 2-sheet layout: a sheet with Combo Code + Item Code columns.
    let oldComps: { sheet: RawSheet; index: number; map: ColMap<keyof typeof COMP_COLS> } | null = null;
    for (const sh of sheets) {
        const h = findHeaderRow(sh, COMP_COLS, (m) => m.comboCode !== undefined && m.itemCode !== undefined && m.comboCode !== m.itemCode);
        if (h) {
            oldComps = { sheet: sh, ...h };
            compsSheet = sh.name;
            break;
        }
    }

    for (const sh of sheets) {
        if (sh.name === compsSheet) continue;
        const h = findHeaderRow(sh, LINE_COLS, (m) => m.code !== undefined && m.name !== undefined);
        if (!h) continue;
        linesSheet = sh.name;
        let lastLine: RawLine | null = null;

        for (let r = h.index + 1; r < sh.rows.length; r++) {
            const row = sh.rows[r];
            if (isBlank(row)) continue;
            const typeText = normText(cell(row, h.map.type));

            if (COMPONENT_TYPES.includes(headerKey(typeText))) {
                comps.push({
                    id: `c${comps.length + 1}`,
                    srcRow: r + 1,
                    parentId: lastLine?.id ?? "",
                    comboCode: lastLine?.code ?? "",
                    group: normText(cell(row, h.map.group)),
                    itemCode: normCode(cell(row, h.map.code)),
                    qty: normText(cell(row, h.map.qty)),
                });
                continue;
            }

            const line: RawLine = {
                id: `l${lines.length + 1}`,
                srcRow: r + 1,
                type: typeText,
                code: normCode(cell(row, h.map.code)),
                name: normText(cell(row, h.map.name)),
                price: normText(cell(row, h.map.price)),
                service: normText(cell(row, h.map.service)),
                discount: normText(cell(row, h.map.discount)),
                start: normText(cell(row, h.map.start)),
                end: normText(cell(row, h.map.end)),
                notes: normText(cell(row, h.map.notes)),
            };
            lines.push(line);
            lastLine = line;

            // First layout: components packed in one cell "code|name|price (qty) + … OR …"
            const desc = h.map.description !== undefined ? String(cell(row, h.map.description) ?? "").trim() : "";
            if (desc.includes("|")) {
                legacy = true;
                parseComboGroups(desc).forEach((g, gi) => {
                    g.items.forEach((it) => {
                        comps.push({
                            id: `c${comps.length + 1}`,
                            srcRow: r + 1,
                            parentId: line.id,
                            comboCode: line.code,
                            group: String(gi + 1),
                            itemCode: normCode(it.code),
                            qty: String(it.qty),
                        });
                    });
                });
            }
        }
        break;
    }

    // Previous 2-sheet layout: attach each component to the line with that code.
    if (oldComps && linesSheet) {
        legacy = true;
        const byCode = new Map<string, RawLine>();
        for (const l of lines) if (l.code && !byCode.has(codeKey(l.code))) byCode.set(codeKey(l.code), l);
        const { sheet, index, map } = oldComps;
        for (let r = index + 1; r < sheet.rows.length; r++) {
            const row = sheet.rows[r];
            if (isBlank(row)) continue;
            const comboCode = normCode(cell(row, map.comboCode));
            const itemCode = normCode(cell(row, map.itemCode));
            const group = normText(cell(row, map.group));
            const qty = normText(cell(row, map.qty));
            if (!comboCode && !itemCode && !group && !qty) continue;
            comps.push({
                id: `c${comps.length + 1}`,
                srcRow: r + 1,
                parentId: byCode.get(codeKey(comboCode))?.id ?? "",
                comboCode,
                group,
                itemCode,
                qty,
            });
        }
    }

    if (!linesSheet) {
        fileIssues.push({
            severity: "error",
            code: "E_NO_LINES_SHEET",
            message: 'No data table found. The sheet needs "Item Code" and "Item Name" columns. Please use the template.',
            target: { kind: "file" },
        });
    } else if (lines.length === 0) {
        fileIssues.push({
            severity: "error",
            code: "E_EMPTY",
            message: "The file has no data rows.",
            target: { kind: "file" },
            sheet: linesSheet,
        });
    }

    return { lines, comps, legacy, fileIssues, sheetNames: { lines: linesSheet, comps: compsSheet } };
}
