// Run: node --experimental-strip-types --test tests/undoDelete.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    UNDO_LIFE_MS,
    RING_CIRCUMFERENCE,
    deleteRowAt,
    canUndo,
    nextRemaining,
    ringDash,
    secondsLeft,
} from "../src/lib/utils/undoDelete.ts";
import { renumberRows } from "../src/lib/utils/detailOrder.ts";

const rows = () => [
    { no: 1, itemcode: "A" },
    { no: 2, itemcode: "B" },
    { no: 3, itemcode: "C" },
];

test("deleteRowAt removes the row, renumbers, keeps the original list for Undo", () => {
    const list = rows();
    const p = deleteRowAt(list, 1, renumberRows);
    assert.ok(p);
    assert.deepEqual(p.after, [
        { no: 1, itemcode: "A" },
        { no: 2, itemcode: "C" },
    ]);
    assert.equal(p.before, list, "Undo restores the exact same array");
    assert.equal(p.row, list[1]);
    assert.equal(p.index, 1);
    assert.equal(list.length, 3, "input is not mutated");
});

test("deleteRowAt: first, last and only row", () => {
    assert.deepEqual(deleteRowAt(rows(), 0, renumberRows)?.after.map((r) => r.itemcode), ["B", "C"]);
    assert.deepEqual(deleteRowAt(rows(), 2, renumberRows)?.after.map((r) => r.itemcode), ["A", "B"]);
    assert.deepEqual(deleteRowAt([{ no: 1, itemcode: "X" }], 0, renumberRows)?.after, []);
});

test("deleteRowAt returns null for an index that is not a row", () => {
    assert.equal(deleteRowAt(rows(), -1), null);
    assert.equal(deleteRowAt(rows(), 3), null);
    assert.equal(deleteRowAt(rows(), 1.5), null);
    assert.equal(deleteRowAt([], 0), null);
});

test("deleteRowAt without normalize keeps the other row objects", () => {
    const list = rows();
    const p = deleteRowAt(list, 0);
    assert.equal(p?.after[0], list[1]);
});

test("canUndo only while the list is still the delete's result", () => {
    const p = deleteRowAt(rows(), 0, renumberRows);
    assert.ok(p);
    assert.equal(canUndo(p, p.after), true);
    assert.equal(canUndo(p, [...p.after]), false, "any other change ends Undo");
    assert.equal(canUndo(null, p.after), false);
});

test("nextRemaining: counts down, pauses, caps a long frame gap", () => {
    assert.equal(nextRemaining(5000, 16, false), 4984);
    assert.equal(nextRemaining(5000, 16, true), 5000);
    assert.equal(nextRemaining(5000, 3000, false), 4900);
    assert.equal(nextRemaining(5000, -5, false), 5000);
});

test("ringDash: full, half, empty, clamped", () => {
    const c = RING_CIRCUMFERENCE.toFixed(2);
    assert.equal(ringDash(UNDO_LIFE_MS), `${c} ${c}`);
    assert.equal(ringDash(UNDO_LIFE_MS / 2), `${(RING_CIRCUMFERENCE / 2).toFixed(2)} ${c}`);
    assert.equal(ringDash(0), `0.00 ${c}`);
    assert.equal(ringDash(-100), `0.00 ${c}`);
    assert.equal(ringDash(9999), `${c} ${c}`);
});

test("secondsLeft: 5 → 1, never 0", () => {
    assert.equal(secondsLeft(5000), 5);
    assert.equal(secondsLeft(4001), 5);
    assert.equal(secondsLeft(4000), 4);
    assert.equal(secondsLeft(1), 1);
    assert.equal(secondsLeft(0), 1);
    assert.equal(secondsLeft(-50), 1);
});
