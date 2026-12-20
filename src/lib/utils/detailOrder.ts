/**
 * Ordering rules for promotion detail rows (Item / Combo / Discount).
 *
 * Pure functions only (no React, no Supabase) so every screen shares the
 * exact same rules and they can be unit tested:
 *   tests/detailOrder.test.mts
 *
 * Spec: docs/superpowers/specs/2026-12-19-promotion-detail-sort-design.md
 */

type SavedOrderRow = {
    reqdtlid?: number | null;
    sortorder?: number | null;
};

type ItemcodeRow = {
    itemtype?: string | null;
    itemcode?: string | null;
    description?: string | null;
};

/** Item → Combo → Discount → anything else. */
const TYPE_RANK: Record<string, number> = { item: 0, combo: 1, discount: 2 };
const OTHER_TYPE_RANK = 3;

/**
 * Rows saved before itemtype existed have no type; infer it the same way the
 * edit modals do: a description containing "|" is a combo, otherwise an item.
 */
const typeRank = (row: ItemcodeRow): number => {
    const type = String(row.itemtype ?? "").trim().toLowerCase();
    if (type === "") return String(row.description ?? "").includes("|") ? TYPE_RANK.combo : TYPE_RANK.item;
    return TYPE_RANK[type] ?? OTHER_TYPE_RANK;
};

const NUMERIC_CODE = /^\d+$/;

/** 0 = numeric code, 1 = code with letters, 2 = empty code. */
const codeKind = (code: string): number => {
    if (code === "") return 2;
    return NUMERIC_CODE.test(code) ? 0 : 1;
};

/** Compares two digit-only strings by value, without float precision loss. */
const compareNumericStrings = (a: string, b: string): number => {
    const x = a.replace(/^0+(?=\d)/, "");
    const y = b.replace(/^0+(?=\d)/, "");
    if (x.length !== y.length) return x.length - y.length;
    return x < y ? -1 : x > y ? 1 : 0;
};

const compareItemcode = (rawA: string | null | undefined, rawB: string | null | undefined): number => {
    const a = String(rawA ?? "").trim();
    const b = String(rawB ?? "").trim();
    const kindDiff = codeKind(a) - codeKind(b);
    if (kindDiff !== 0) return kindDiff;
    if (codeKind(a) === 0) return compareNumericStrings(a, b);
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
};

/**
 * Saved order: sortorder ascending (rows without sortorder go last),
 * then reqdtlid ascending. Legacy requests (all sortorder NULL) therefore
 * keep their creation order. Returns a new array.
 */
export function sortBySavedOrder<T extends SavedOrderRow>(rows: readonly T[] | null | undefined): T[] {
    return [...(rows ?? [])].sort((a, b) => {
        const sa = a.sortorder ?? Number.POSITIVE_INFINITY;
        const sb = b.sortorder ?? Number.POSITIVE_INFINITY;
        if (sa !== sb) return sa < sb ? -1 : 1;
        const ia = a.reqdtlid ?? Number.POSITIVE_INFINITY;
        const ib = b.reqdtlid ?? Number.POSITIVE_INFINITY;
        if (ia !== ib) return ia < ib ? -1 : 1;
        return 0;
    });
}

/**
 * Itemcode order: grouped by type (Item → Combo → Discount → other; rows
 * without a type are inferred as Item/Combo), then
 * numeric codes by value, codes with letters in natural order, empty codes
 * last. Stable: rows with equal keys keep their current relative order.
 * Returns a new array.
 */
export function sortByItemcode<T extends ItemcodeRow>(rows: readonly T[] | null | undefined): T[] {
    return [...(rows ?? [])].sort(
        (a, b) => typeRank(a) - typeRank(b) || compareItemcode(a.itemcode, b.itemcode)
    );
}

/**
 * Moves the row at `index` one step up (-1) or down (+1).
 * Returns the same array reference when the move is not possible.
 */
export function moveRow<T>(rows: readonly T[], index: number, direction: -1 | 1): T[] {
    const target = index + direction;
    if (index < 0 || index >= rows.length || target < 0 || target >= rows.length) {
        return rows as T[];
    }
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
}

/** Sets the display number `no` to position + 1. */
export function renumberRows<T extends { no?: number }>(rows: readonly T[]): T[] {
    return rows.map((row, i) => ({ ...row, no: i + 1 }));
}

/** Sets `sortorder` to position + 1 (the value saved in promotiondetail). */
export function withSortOrder<T extends object>(rows: readonly T[]): (T & { sortorder: number })[] {
    return rows.map((row, i) => ({ ...row, sortorder: i + 1 }));
}
