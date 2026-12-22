/**
 * Helpers for the OR / AND connectors between the components of a combo.
 * Same Group number = alternatives (OR). A different number = another part of the combo (AND).
 */
import type { RawComp } from "./types.ts";
import { parseIntStrict } from "./normalize.ts";

/** Group number when it is a valid whole number >= 1, else null (blank / invalid text). */
const groupNo = (c: RawComp): number | null => {
    const g = parseIntStrict(c.group);
    return g.ok && g.value >= 1 ? g.value : null;
};

/**
 * Display order of one combo's components: by Group number, so alternatives sit next to
 * each other. Blank / invalid groups go last (the importer gives blank ones their own groups
 * after the highest number, so this matches). Stable: file order is kept inside a group.
 */
export function orderByGroup(comps: readonly RawComp[]): RawComp[] {
    return comps
        .map((c, i) => ({ c, i, g: groupNo(c) ?? Number.POSITIVE_INFINITY }))
        .sort((a, b) => (a.g === b.g ? a.i - b.i : a.g < b.g ? -1 : 1))
        .map((x) => x.c);
}

const sameGroup = (a: RawComp, b: RawComp) => {
    const ga = groupNo(a);
    const gb = groupNo(b);
    return ga !== null && ga === gb;
};

/** True when `c` is an alternative (OR) of the component just before it. */
export function isOrWithPrevious(ordered: readonly RawComp[], index: number): boolean {
    return index > 0 && sameGroup(ordered[index - 1], ordered[index]);
}

/**
 * Flip the connector in front of ordered[index] between OR and AND, then renumber every
 * Group of the combo 1, 2, 3 … so the result is always clean.
 * Returns the new Group text per component id.
 */
export function toggleOr(ordered: readonly RawComp[], index: number): Map<string, string> {
    const same = ordered.map((_, k) => isOrWithPrevious(ordered, k));
    if (index > 0 && index < ordered.length) same[index] = !same[index];
    const out = new Map<string, string>();
    let g = 0;
    ordered.forEach((c, k) => {
        if (k === 0 || !same[k]) g++;
        out.set(c.id, String(g));
    });
    return out;
}
