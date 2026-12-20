// Run: node --experimental-strip-types --test tests/matchInsertedRows.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchInsertedIds } from "../src/lib/utils/matchInsertedRows.ts";

test("matches by sortorder even when the database returns rows in another order", () => {
    const sent = [{ sortorder: 3 }, { sortorder: 5 }, { sortorder: 7 }];
    const returned = [
        { reqdtlid: 70, sortorder: 7 },
        { reqdtlid: 30, sortorder: 3 },
        { reqdtlid: 50, sortorder: 5 },
    ];
    assert.deepEqual(matchInsertedIds(sent, returned), [30, 50, 70]);
});

test("falls back to position when a sent row has no sortorder", () => {
    const sent = [{ sortorder: 3 }, {}];
    const returned = [
        { reqdtlid: 11, sortorder: 3 },
        { reqdtlid: 12, sortorder: null },
    ];
    assert.deepEqual(matchInsertedIds(sent, returned), [11, 12]);
});

test("falls back to position when sortorder values repeat", () => {
    const sent = [{ sortorder: 2 }, { sortorder: 2 }];
    const returned = [
        { reqdtlid: 21, sortorder: 2 },
        { reqdtlid: 22, sortorder: 2 },
    ];
    assert.deepEqual(matchInsertedIds(sent, returned), [21, 22]);
});

test("a sent row whose sortorder did not come back gets undefined", () => {
    const sent = [{ sortorder: 1 }, { sortorder: 2 }];
    const returned = [
        { reqdtlid: 31, sortorder: 1 },
        { reqdtlid: 32, sortorder: 9 },
    ];
    assert.deepEqual(matchInsertedIds(sent, returned), [31, undefined]);
});

test("missing returned rows give undefined, never a wrong id", () => {
    assert.deepEqual(matchInsertedIds([{ sortorder: 1 }, { sortorder: 2 }], [{ reqdtlid: 41, sortorder: 1 }]), [41, undefined]);
    // Only row 2 came back: row 1 must not take its id.
    assert.deepEqual(matchInsertedIds([{ sortorder: 1 }, { sortorder: 2 }], [{ reqdtlid: 42, sortorder: 2 }]), [undefined, 42]);
    assert.deepEqual(matchInsertedIds([{ sortorder: 1 }], null), [undefined]);
});

test("falls back to position when returned rows have no sortorder", () => {
    assert.deepEqual(matchInsertedIds([{ sortorder: 1 }, { sortorder: 2 }], [{ reqdtlid: 51 }, { reqdtlid: 52 }]), [51, 52]);
});
