// Run: node --experimental-strip-types --test tests/requestDateBadge.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { daysFromNow, startBadge, endBadge } from "../src/lib/utils/requestDateBadge.ts";

const today = new Date(2026, 11, 19, 15, 30); // 19/12/2026, afternoon

test("daysFromNow ignores the time of day", () => {
    assert.equal(daysFromNow("2026-12-19", today), 0);
    assert.equal(daysFromNow("2026-12-20", today), 1);
    assert.equal(daysFromNow("2026-12-18", today), -1);
});

test("startBadge: future, tomorrow, running, started", () => {
    const active = { name: "Actived" };
    assert.deepEqual(startBadge({ startdate: "2026-12-25", enddate: "2027-01-10", stt: active }, today), { color: "success", label: "Starts in 6 days" });
    assert.deepEqual(startBadge({ startdate: "2026-12-20", enddate: "2027-01-10", stt: active }, today), { color: "warning", label: "Starts tomorrow" });
    assert.deepEqual(startBadge({ startdate: "2026-12-10", enddate: "2027-01-10", stt: active }, today), { color: "info", label: "Running" });
    assert.deepEqual(startBadge({ startdate: "2026-12-10", enddate: "2026-12-19", stt: active }, today), { color: "error", label: "Started" });
    assert.deepEqual(startBadge({ startdate: "2026-12-10", enddate: "2027-01-10", stt: { name: "Inactive" } }, today), { color: "error", label: "Started" });
});

test("endBadge: days left, tomorrow, ended", () => {
    assert.deepEqual(endBadge({ enddate: "2026-12-29" }, today), { color: "success", label: "Ends in 10 days" });
    assert.deepEqual(endBadge({ enddate: "2026-12-20" }, today), { color: "warning", label: "Ends tomorrow" });
    assert.deepEqual(endBadge({ enddate: "2026-12-19" }, today), { color: "error", label: "Ended" });
});
