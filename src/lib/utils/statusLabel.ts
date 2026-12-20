/**
 * Display label for a request status name from the `status` table.
 * Only the shown text changes: the stored name ("Actived") and the status id
 * used by filters stay exactly as they are.
 */
export function statusLabel(name: string | null | undefined): string {
    const trimmed = String(name ?? "").trim();
    if (trimmed.toLowerCase() === "actived") return "Active";
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}
