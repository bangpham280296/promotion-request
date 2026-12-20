/**
 * Idempotency key for one "Create request" draft.
 *
 * The same key is sent with every submit attempt of a draft, so the database
 * creates the request at most once (insert_request_with_details returns the
 * existing request when the key was already used). A new key is made only
 * after the request was created and the form was reset.
 *
 * crypto.randomUUID only exists on secure pages (https / localhost), so on a
 * plain-http address we build the same v4 UUID from crypto.getRandomValues.
 */
export function newClientRequestId(): string {
    const c = globalThis.crypto;
    if (typeof c?.randomUUID === "function") return c.randomUUID();

    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
