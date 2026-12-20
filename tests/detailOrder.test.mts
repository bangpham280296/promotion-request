// Run: node --experimental-strip-types --test tests/detailOrder.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    sortBySavedOrder,
    sortByItemcode,
    moveRow,
    renumberRows,
    withSortOrder,
} from "../src/lib/utils/detailOrder.ts";

const codes = (rows: { itemcode?: string | null }[]) => rows.map((r) => r.itemcode);

test("sortBySavedOrder: sortorder asc, NULL last, then reqdtlid asc", () => {
    const rows = [
        { reqdtlid: 5, sortorder: null, itemcode: "E" },
        { reqdtlid: 9, sortorder: 2, itemcode: "B" },
        { reqdtlid: 3, sortorder: null, itemcode: "D" },
        { reqdtlid: 7, sortorder: 1, itemcode: "A" },
        { reqdtlid: 8, sortorder: 2, itemcode: "C" },
    ];
    assert.deepEqual(codes(sortBySavedOrder(rows)), ["A", "C", "B", "D", "E"]);
});

test("sortBySavedOrder: legacy request (all NULL) keeps reqdtlid order", () => {
    const rows = [
        { reqdtlid: 30, itemcode: "c" },
        { reqdtlid: 10, itemcode: "a" },
        { reqdtlid: 20, itemcode: "b" },
    ];
    assert.deepEqual(codes(sortBySavedOrder(rows)), ["a", "b", "c"]);
});

test("sortBySavedOrder: does not mutate input, handles null/undefined", () => {
    const rows = [{ reqdtlid: 2 }, { reqdtlid: 1 }];
    const copy = JSON.parse(JSON.stringify(rows));
    sortBySavedOrder(rows);
    assert.deepEqual(rows, copy);
    assert.deepEqual(sortBySavedOrder(null), []);
    assert.deepEqual(sortBySavedOrder(undefined), []);
});

test("sortByItemcode: groups item → combo → discount → other, numeric inside group", () => {
    const rows = [
        { itemtype: "combo", itemcode: "10590" },
        { itemtype: "item", itemcode: "300012" },
        { itemtype: "discount", itemcode: "5001" },
        { itemtype: "item", itemcode: "100045" },
        { itemtype: "combo", itemcode: "10589" },
        { itemtype: "voucher", itemcode: "1" },
        { itemtype: "item", itemcode: "99999" },
    ];
    assert.deepEqual(codes(sortByItemcode(rows)), [
        "99999", "100045", "300012", "10589", "10590", "5001", "1",
    ]);
});

test("sortByItemcode: numeric codes before alphanumeric, natural order, empty last", () => {
    const rows = [
        { itemtype: "item", itemcode: "FFR010" },
        { itemtype: "item", itemcode: "" },
        { itemtype: "item", itemcode: "FFR002" },
        { itemtype: "item", itemcode: " 200 " },
        { itemtype: "item", itemcode: null },
        { itemtype: "item", itemcode: "15" },
    ];
    assert.deepEqual(codes(sortByItemcode(rows)), ["15", " 200 ", "FFR002", "FFR010", "", null]);
});

test("sortByItemcode: type is case-insensitive and stable for equal keys", () => {
    const rows = [
        { itemtype: "Combo", itemcode: "10", itemname: "first" },
        { itemtype: "ITEM", itemcode: "20", itemname: "x" },
        { itemtype: "combo", itemcode: "10", itemname: "second" },
    ];
    const out = sortByItemcode(rows);
    assert.deepEqual(out.map((r) => r.itemname), ["x", "first", "second"]);
});

test("sortByItemcode: very long numeric codes compare correctly (no float overflow)", () => {
    const rows = [
        { itemtype: "item", itemcode: "100000000000000000002" },
        { itemtype: "item", itemcode: "100000000000000000001" },
        { itemtype: "item", itemcode: "0099" },
    ];
    assert.deepEqual(codes(sortByItemcode(rows)), [
        "0099", "100000000000000000001", "100000000000000000002",
    ]);
});

test("moveRow: moves up/down and returns new array", () => {
    const rows = ["a", "b", "c", "d"];
    assert.deepEqual(moveRow(rows, 2, -1), ["a", "c", "b", "d"]);
    assert.deepEqual(moveRow(rows, 0, 1), ["b", "a", "c", "d"]);
    assert.deepEqual(rows, ["a", "b", "c", "d"]);
});

test("moveRow: out-of-range moves return the same reference (no-op)", () => {
    const rows = ["a", "b"];
    assert.equal(moveRow(rows, 0, -1), rows);
    assert.equal(moveRow(rows, 1, 1), rows);
    assert.equal(moveRow(rows, 5, -1), rows);
    assert.equal(moveRow(rows, -1, 1), rows);
});

test("renumberRows: sets no = position + 1, keeps other fields", () => {
    const rows = [{ no: 7, x: 1 }, { no: 3, x: 2 }];
    assert.deepEqual(renumberRows(rows), [{ no: 1, x: 1 }, { no: 2, x: 2 }]);
});

test("withSortOrder: sets sortorder = position + 1, keeps other fields", () => {
    const rows = [{ reqdtlid: 4, sortorder: null }, { reqdtlid: 1, sortorder: 9 }];
    assert.deepEqual(withSortOrder(rows), [
        { reqdtlid: 4, sortorder: 1 },
        { reqdtlid: 1, sortorder: 2 },
    ]);
});

test("sortByItemcode: legacy rows without itemtype infer combo from '|' in description", () => {
    const rows = [
        { itemtype: null, itemcode: "10589", description: "100045|Ga ran + 700001|Pepsi" },
        { itemtype: "", itemcode: "300012", description: "Burger" },
        { itemtype: "discount", itemcode: "1" },
    ];
    assert.deepEqual(codes(sortByItemcode(rows)), ["300012", "10589", "1"]);
});

test("sortByItemcode: non-string itemcode values do not throw", () => {
    const rows = [
        { itemtype: "item", itemcode: 200 as unknown as string },
        { itemtype: "item", itemcode: "15" },
    ];
    assert.deepEqual(codes(sortByItemcode(rows)), ["15", 200 as unknown as string]);
});
