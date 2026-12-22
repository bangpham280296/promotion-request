/**
 * Validate + resolve + build. The single place that decides whether an import is
 * correct. Pure function of (parsed file, master data, current table) so the UI can
 * re-run it after every inline edit.
 *
 * Source of truth rules (agreed with the product owner):
 *  - Component name/price come from the system, never from the file.
 *    Lookup order: item lines in the same file -> rows already in the table -> `items` master.
 *  - Any error blocks the whole import (all or nothing).
 */
import type {
    ImportPlan,
    ImportedRow,
    Issue,
    MasterItem,
    ParsedFile,
    PlanLine,
    PlanOptions,
    RawComp,
    RawLine,
    ResolvedComp,
} from "./types.ts";
import { EMPTY_DISCOUNT_METADATA } from "../../../types/discount-metadata.ts";
import {
    codeKey,
    editDistance,
    headerKey,
    normText,
    parseDate,
    parseIntStrict,
    parseMoney,
    parseYesNo,
} from "./normalize.ts";
import { toDBDescription } from "../../utils/comboParser.ts";

export const MAX_QTY = 10; // same limit as ComboDescriptionTable (per item)
/** Most components a combo may have; same limit and counting as ComboDescriptionTable. */
export const MAX_COMPONENTS = 10;

const TYPES = ["item", "combo", "discount"] as const;
type ItemType = (typeof TYPES)[number];

const fmt = (n: number) => n.toLocaleString("vi-VN");

/** Keep user/master text from breaking the "a|b|c + d OR e" serialization. */
export const safeSegment = (s: string): string =>
    s.replace(/\|/g, "/").replace(/ \+ /g, " & ").replace(/ OR /g, " or ").trim();

function suggest(code: string, pool: { code: string; name: string }[]): string[] {
    const k = codeKey(code);
    if (!k) return [];
    const maxDist = k.length >= 6 ? 2 : 1;
    const hits: { label: string; score: number }[] = [];
    const lowerInput = code.toLowerCase();
    for (const p of pool) {
        const pk = codeKey(p.code);
        let score = Infinity;
        const d = editDistance(k, pk, maxDist);
        if (d <= maxDist) score = d;
        else if (k.length >= 3 && (pk.startsWith(k) || k.startsWith(pk))) score = 2;
        else if (lowerInput.length >= 4 && p.name.toLowerCase().includes(lowerInput)) score = 3;
        if (score !== Infinity) hits.push({ label: `${p.code} – ${p.name}`, score });
    }
    return hits.sort((a, b) => a.score - b.score).slice(0, 3).map((h) => h.label);
}

type FileItem = { code: string; name: string; price: number | null };

export function buildPlan(parsed: Pick<ParsedFile, "lines" | "comps" | "legacy" | "fileIssues" | "sheetNames">, opts: PlanOptions): ImportPlan {
    const linesSheet = parsed.sheetNames.lines ?? "Lines";
    const compsSheet = parsed.sheetNames.comps ?? linesSheet;
    const allIssues: Issue[] = [...parsed.fileIssues];

    const master = new Map<string, MasterItem>();
    for (const m of opts.master) master.set(codeKey(m.code), m);
    const masterPool = opts.master.map((m) => ({ code: m.code, name: m.name }));

    const existingKeys = new Set((opts.existingRows ?? []).map((r) => `${(r.itemtype || "item").toLowerCase()}:${codeKey(r.itemcode)}`));
    const existingItems = new Map<string, FileItem>();
    for (const r of opts.existingRows ?? []) {
        if ((r.itemtype || "item").toLowerCase() === "item" && r.itemcode) {
            existingItems.set(codeKey(r.itemcode), { code: r.itemcode, name: r.itemname ?? "", price: r.price ?? null });
        }
    }

    // ── 1. classify lines ────────────────────────────────────────────────────
    const compsByLine = new Map<string, RawComp[]>();
    for (const c of parsed.comps) {
        if (!c.parentId) continue;
        if (!compsByLine.has(c.parentId)) compsByLine.set(c.parentId, []);
        compsByLine.get(c.parentId)!.push(c);
    }

    const typeOf = new Map<string, ItemType | null>(); // line.id -> type
    for (const l of parsed.lines) {
        const t = headerKey(l.type);
        if (t === "") typeOf.set(l.id, compsByLine.has(l.id) ? "combo" : "item");
        else if ((TYPES as readonly string[]).includes(t)) typeOf.set(l.id, t as ItemType);
        else typeOf.set(l.id, null);
    }

    const fileItems = new Map<string, FileItem>(); // item lines of this file
    const otherTypeCodes = new Set<string>(); // codes of combo/discount lines
    for (const l of parsed.lines) {
        const t = typeOf.get(l.id);
        if (!l.code) continue;
        if (t === "item") {
            const p = parseMoney(l.price);
            fileItems.set(codeKey(l.code), { code: l.code, name: l.name, price: p.ok ? p.value : null });
        } else if (t === "combo" || t === "discount") otherTypeCodes.add(codeKey(l.code));
    }

    const lineIds = new Set(parsed.lines.map((l) => l.id));

    // ── 2. per line ──────────────────────────────────────────────────────────
    const seen = new Map<string, number>(); // type:code -> first srcRow
    const planLines: PlanLine[] = [];

    for (const line of parsed.lines) {
        const issues: Issue[] = [];
        const addLine = (severity: Issue["severity"], code: string, message: string, field?: keyof RawLine) =>
            issues.push({ severity, code, message, target: { kind: "line", id: line.id, field }, sheet: linesSheet, row: line.srcRow });

        const itemtype = typeOf.get(line.id) ?? null;
        if (itemtype === null) {
            addLine("error", "E_TYPE_INVALID", `"${line.type}" is not a valid Type. Use item, combo or discount.`, "type");
        }

        if (!line.code) addLine("error", "E_CODE_EMPTY", "Item Code is required.", "code");

        const masterHit = line.code ? master.get(codeKey(line.code)) : undefined;
        let name = line.name;
        if (!name) {
            if (itemtype === "item" && masterHit) name = masterHit.name;
            else addLine("error", "E_NAME_EMPTY", "Item Name is required.", "name");
        }

        // duplicates
        if (line.code && itemtype) {
            const key = `${itemtype}:${codeKey(line.code)}`;
            const first = seen.get(key);
            if (first !== undefined) {
                addLine("error", "E_DUP_IN_FILE", `Code "${line.code}" is already used in row ${first} of this file.`, "code");
            } else seen.set(key, line.srcRow);
            if (existingKeys.has(key)) {
                addLine("error", "E_DUP_EXISTING", `Code "${line.code}" is already in the Request Details table.`, "code");
            }
        }

        // price
        const price = parseMoney(line.price);
        if (!price.ok) addLine("error", "E_PRICE_INVALID", `"${line.price}" is not a valid price. Enter a number such as 55000.`, "price");
        else if (price.value === null && (itemtype === "item" || itemtype === "combo")) {
            addLine("warning", "W_PRICE_MISSING", "No price entered.", "price");
        }

        // dates
        const start = parseDate(line.start);
        const end = parseDate(line.end);
        if (!start.ok) addLine("error", "E_DATE_INVALID", `Start Date "${line.start}" is not a valid date. Use dd/mm/yyyy.`, "start");
        if (!end.ok) addLine("error", "E_DATE_INVALID", `End Date "${line.end}" is not a valid date. Use dd/mm/yyyy.`, "end");
        if (start.ok && end.ok && start.value && end.value && end.value < start.value) {
            addLine("error", "E_DATE_RANGE", "End Date must be on or after Start Date.", "end");
        }

        // discount flag
        const disc = parseYesNo(line.discount);
        if (!disc.ok) addLine("error", "E_DISCOUNT_INVALID", `Discount must be yes or no (found "${line.discount}").`, "discount");

        // service types
        let service = line.service;
        if (line.service && opts.serviceTypes) {
            const canon = new Map(opts.serviceTypes.map((s) => [headerKey(s), s]));
            const out: string[] = [];
            for (const part of line.service.split(/[,;]/).map((s) => s.trim()).filter(Boolean)) {
                const hit = canon.get(headerKey(part));
                if (hit) out.push(hit);
                else addLine("error", "E_SERVICE_INVALID", `Service Type "${part}" does not exist. Choose from: ${opts.serviceTypes.join(", ")}.`, "service");
            }
            service = out.join(",");
        } else if (line.service) {
            service = line.service.split(/[,;]/).map((s) => s.trim()).filter(Boolean).join(",");
        }

        // master cross-checks for plain items
        if (itemtype === "item" && masterHit) {
            if (!masterHit.active) addLine("warning", "W_ITEM_INACTIVE", `Item ${masterHit.code} is inactive in the system.`, "code");
            if (name && headerKey(name) !== headerKey(masterHit.name)) {
                addLine("warning", "W_NAME_MISMATCH", `In the system this code is named "${masterHit.name}".`, "name");
            }
            if (price.ok && price.value !== null && price.value !== masterHit.price) {
                addLine("warning", "W_PRICE_CHANGE", `Price differs from the system (${fmt(masterHit.price)} → ${fmt(price.value)}).`, "price");
            }
        }

        // combos: code range
        if (itemtype === "combo" && /^\d+$/.test(line.code)) {
            const n = Number(line.code);
            if (n < 10000 || n > 22999) {
                addLine("warning", "W_COMBO_CODE_RANGE", "Combo code is outside the usual range (10000–22999).", "code");
            }
        }

        // ── components ─────────────────────────────────────────────────────
        const resolved: ResolvedComp[] = [];
        let componentTotal: number | null = null;
        let componentQty: number | null = null;
        if (itemtype === "combo") {
            const comps = compsByLine.get(line.id) ?? [];
            if (comps.length === 0) {
                addLine("error", "E_COMBO_NO_COMPONENTS", "This combo has no components. Add component rows below it.");
            }
            const seenInGroup = new Set<string>();
            // A blank Group means "its own group" (an AND part of the combo).
            const explicit = comps.map((c) => parseIntStrict(c.group)).flatMap((g) => (g.ok ? [g.value] : []));
            let nextAuto = (explicit.length ? Math.max(...explicit) : 0) + 1;
            for (const c of comps) {
                const addComp = (severity: Issue["severity"], code: string, message: string, field?: keyof RawComp) =>
                    issues.push({ severity, code, message, target: { kind: "comp", id: c.id, field }, sheet: compsSheet, row: c.srcRow });

                const g = c.group === "" ? ({ ok: true, value: nextAuto++ } as const) : parseIntStrict(c.group);
                if (!g.ok || g.value < 1) addComp("error", "E_COMP_GROUP", `Group "${c.group}" is not valid. Use a whole number from 1.`, "group");
                let qty = 1;
                if (c.qty !== "") {
                    const q = parseIntStrict(c.qty);
                    if (!q.ok) addComp("error", "E_COMP_QTY", `Qty "${c.qty}" is not valid. Use a whole number.`, "qty");
                    else if (q.value < 1 || q.value > MAX_QTY) addComp("error", "E_COMP_QTY", `Qty must be between 1 and ${MAX_QTY}.`, "qty");
                    else qty = q.value;
                }

                let item: ResolvedComp["item"] = null;
                if (!c.itemCode) {
                    addComp("error", "E_COMP_CODE_EMPTY", "Component Item Code is required.", "itemCode");
                } else {
                    const k = codeKey(c.itemCode);
                    const m = master.get(k);
                    const f = fileItems.get(k) ?? existingItems.get(k);
                    const source: "file" | "table" = fileItems.has(k) ? "file" : "table";
                    if (otherTypeCodes.has(k) && !f && !m) {
                        addComp("error", "E_COMP_IS_COMBO", `"${c.itemCode}" is a combo or discount, so it cannot be a component.`, "itemCode");
                    } else if (f) {
                        const name = f.name || m?.name || "";
                        const unit = f.price ?? m?.price ?? null;
                        if (unit === null) addComp("error", "E_COMP_NO_PRICE", `Item "${f.code}" has no price yet. Enter its price on its own row.`, "itemCode");
                        else if (!name) addComp("error", "E_COMP_NO_NAME", `Item "${f.code}" has no name.`, "itemCode");
                        else item = { code: f.code, name, unitPrice: unit, source };
                    } else if (m) {
                        if (!m.active) addComp("warning", "W_ITEM_INACTIVE", `Item ${m.code} is inactive in the system.`, "itemCode");
                        item = { code: m.code, name: m.name, unitPrice: m.price, source: "master" };
                    } else {
                        const pool = [
                            ...masterPool,
                            ...[...fileItems.values()].map((x) => ({ code: x.code, name: x.name })),
                        ];
                        const sug = suggest(c.itemCode, pool);
                        addComp(
                            "error",
                            "E_COMP_ITEM_UNKNOWN",
                            `Item "${c.itemCode}" was not found in the system.${sug.length ? ` Did you mean: ${sug.join(" | ")}?` : ""}`,
                            "itemCode"
                        );
                    }
                    if (g.ok && item) {
                        const dupKey = `${g.value}:${codeKey(item.code)}`;
                        if (seenInGroup.has(dupKey)) addComp("error", "E_COMP_DUP", `Item "${item.code}" appears twice in group ${g.value}.`, "itemCode");
                        seenInGroup.add(dupKey);
                    }
                }
                resolved.push({ comp: c, group: g.ok ? g.value : 0, qty, item });
            }

            // group-level rules (same as the manual modal)
            const groupNos = [...new Set(resolved.filter((r) => r.group > 0).map((r) => r.group))].sort((a, b) => a - b);
            if (comps.length > 0 && groupNos.length < 2 && !issues.some((i) => i.code === "E_COMP_GROUP")) {
                addLine("error", "E_COMBO_MIN_GROUPS", "A combo needs at least 2 groups. Rows with the same Group are alternatives (OR); a different Group number adds another part to the combo.");
            }
            // Component limit, counted like the manual combo editor: alternatives (OR) in a group
            // count once, with the Qty of the first one; groups add up.
            if (resolved.length > 0) {
                const firstQty = new Map<number, number>();
                for (const r of resolved) if (r.group > 0 && !firstQty.has(r.group)) firstQty.set(r.group, r.qty);
                componentQty = [...firstQty.values()].reduce((a, b) => a + b, 0);
                if (componentQty > MAX_COMPONENTS) {
                    addLine(
                        "error",
                        "E_COMBO_TOO_MANY",
                        `This combo has ${componentQty} components, but the maximum is ${MAX_COMPONENTS}. Alternatives (OR) in the same group count once, using the Qty of the first one. Remove some components or lower their Qty.`
                    );
                }
            }
            if (resolved.length > 0 && resolved.every((r) => r.item)) {
                // Same rule as the manual combo modal: per OR group the most expensive item counts.
                componentTotal = groupNos.reduce((sum, gno) => {
                    const prices = resolved.filter((r) => r.group === gno && r.item).map((r) => r.item!.unitPrice * r.qty);
                    return sum + (prices.length ? Math.max(...prices) : 0);
                }, 0);
                if (price.ok && price.value !== null && componentTotal > 0 && price.value > componentTotal) {
                    addLine(
                        "error",
                        "E_COMBO_PRICE_EXCEEDS",
                        `The combo price (${fmt(price.value)}) is higher than the total price of its components (${fmt(componentTotal)}). Lower the combo price to ${fmt(componentTotal)} or less, or change the components. For alternatives in the same group, the most expensive item is counted.`,
                        "price"
                    );
                }
            }
        } else if (itemtype && (compsByLine.get(line.id)?.length ?? 0) > 0) {
            addLine("error", "E_NOT_COMBO", `This row has components, so its Type must be "combo" (it is "${itemtype}").`, "type");
        }

        // ── build row if this line is clean ────────────────────────────────
        const hasError = issues.some((i) => i.severity === "error");
        let row: ImportedRow | null = null;
        if (!hasError && itemtype && price.ok && start.ok && end.ok && disc.ok) {
            let description = "";
            let full: string | undefined;
            if (itemtype === "combo") {
                const groupNos = [...new Set(resolved.map((r) => r.group))].sort((a, b) => a - b);
                full = groupNos
                    .map((gno) =>
                        resolved
                            .filter((r) => r.group === gno)
                            .map((r) => {
                                const it = r.item!;
                                return `${safeSegment(it.code)}|${safeSegment(it.name)}|${r.qty}|${it.unitPrice * r.qty}|${it.unitPrice}`;
                            })
                            .join(" OR ")
                    )
                    .join(" + ");
                description = toDBDescription(full);
            }
            row = {
                no: 0,
                itemcode: line.code,
                itemname: name,
                description,
                _descriptionFull: full ?? "",
                servicetype: service,
                discount: disc.value,
                price: price.value,
                startdate: start.value,
                enddate: end.value,
                notes: line.notes,
                itemtype,
                metadata:
                    itemtype === "discount"
                        ? {
                              ...EMPTY_DISCOUNT_METADATA,
                              title_en: name,
                              title_vi: name,
                              short_description_en: line.notes || name,
                              short_description_vi: line.notes || name,
                          }
                        : null,
            };
        }

        planLines.push({ line, itemtype, comps: resolved, row, issues, componentTotal, componentQty });
        allIssues.push(...issues);
    }

    // ── 3. orphan components ─────────────────────────────────────────────────
    const orphanComps: RawComp[] = [];
    for (const c of parsed.comps) {
        if (c.parentId && lineIds.has(c.parentId)) continue;
        orphanComps.push(c);
        allIssues.push({
            severity: "error",
            code: "E_COMP_ORPHAN",
            message: c.comboCode
                ? `Combo "${c.comboCode}" was not found in the list.`
                : "This component is not under a combo. Move it below its combo row.",
            target: { kind: "comp", id: c.id, field: "itemCode" },
            sheet: compsSheet,
            row: c.srcRow,
        });
    }

    const errorCount = allIssues.filter((i) => i.severity === "error").length;
    const warningCount = allIssues.length - errorCount;
    const startNo = opts.startNo ?? 0;
    const rows = errorCount === 0 ? planLines.flatMap((p) => (p.row ? [p.row] : [])).map((r, i) => ({ ...r, no: startNo + i + 1 })) : [];

    const stats = {
        items: planLines.filter((p) => p.itemtype === "item").length,
        combos: planLines.filter((p) => p.itemtype === "combo").length,
        discounts: planLines.filter((p) => p.itemtype === "discount").length,
        components: planLines.reduce((s, p) => s + p.comps.length, 0),
        totalPrice: planLines.reduce((s, p) => {
            const v = parseMoney(p.line.price);
            return s + (v.ok && v.value ? v.value : 0);
        }, 0),
    };

    return {
        lines: planLines,
        orphanComps,
        issues: allIssues,
        errorCount,
        warningCount,
        canImport: errorCount === 0 && rows.length > 0,
        rows,
        stats,
    };
}

/** Blank rows for the "add row" buttons of the review table. */
export const emptyLine = (id: string): RawLine => ({
    id, srcRow: 0, type: "item", code: "", name: "", price: "", service: "", discount: "", start: "", end: "", notes: "",
});
/** Blank Group = "its own group"; Qty defaults to 1. */
export const emptyComp = (id: string, parentId: string, comboCode = ""): RawComp => ({
    id, srcRow: 0, parentId, comboCode, group: "", itemCode: "", qty: "1",
});

export { normText };
