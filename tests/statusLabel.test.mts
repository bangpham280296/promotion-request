// Run: node --experimental-strip-types --test tests/statusLabel.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { statusLabel } from "../src/lib/utils/statusLabel.ts";

test("statusLabel: stored 'Actived' is shown as 'Active' (any case)", () => {
    assert.equal(statusLabel("Actived"), "Active");
    assert.equal(statusLabel("actived"), "Active");
    assert.equal(statusLabel(" ACTIVED "), "Active");
});

test("statusLabel: other names keep their text, first letter upper-cased", () => {
    assert.equal(statusLabel("Inactive"), "Inactive");
    assert.equal(statusLabel("inactive"), "Inactive");
    assert.equal(statusLabel("Pending"), "Pending");
});

test("statusLabel: empty values give an empty label", () => {
    assert.equal(statusLabel(null), "");
    assert.equal(statusLabel(undefined), "");
    assert.equal(statusLabel(""), "");
});
