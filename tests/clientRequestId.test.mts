// Run: node --experimental-strip-types --test tests/clientRequestId.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { newClientRequestId } from "../src/lib/utils/clientRequestId.ts";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("newClientRequestId returns a v4 UUID", () => {
    assert.match(newClientRequestId(), UUID_V4);
});

test("newClientRequestId works without crypto.randomUUID (plain-http pages)", () => {
    const original = globalThis.crypto.randomUUID;
    try {
        // @ts-expect-error simulate a non-secure context
        globalThis.crypto.randomUUID = undefined;
        assert.match(newClientRequestId(), UUID_V4);
    } finally {
        globalThis.crypto.randomUUID = original;
    }
});

test("newClientRequestId does not repeat", () => {
    const seen = new Set(Array.from({ length: 2000 }, () => newClientRequestId()));
    assert.equal(seen.size, 2000);
});
