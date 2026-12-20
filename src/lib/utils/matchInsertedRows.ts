/**
 * Pair rows we just inserted with the ids the database handed back.
 *
 * PostgREST normally returns inserted rows in the order they were sent, but
 * that is not guaranteed, and a SELECT policy could hide some of them.
 * When every sent row has its own sortorder and every returned row carries a
 * distinct sortorder, we pair by sortorder: a sent row whose sortorder did not
 * come back gets undefined, never another row's id.
 * Otherwise we fall back to pairing by position (the old behaviour).
 *
 * Returns one id per sent row, in the sent order; undefined when no row matches.
 */
export function matchInsertedIds(
    sent: ReadonlyArray<{ sortorder?: number | null }>,
    returned: ReadonlyArray<{ reqdtlid: number; sortorder?: number | null }> | null | undefined,
): Array<number | undefined> {
    const rows = returned ?? [];
    const byPosition = () => sent.map((_, i) => rows[i]?.reqdtlid);

    const sentOrders = sent.map((d) => d.sortorder);
    if (!sentOrders.every((o): o is number => typeof o === "number")) return byPosition();
    if (new Set(sentOrders).size !== sentOrders.length) return byPosition();

    const idByOrder = new Map<number, number>();
    for (const row of rows) {
        if (typeof row.sortorder !== "number" || idByOrder.has(row.sortorder)) return byPosition();
        idByOrder.set(row.sortorder, row.reqdtlid);
    }

    return sentOrders.map((o) => idByOrder.get(o));
}
