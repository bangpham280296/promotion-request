/**
 * Start/end chips shown for a request on Dashboard and My Requests
 * (desktop table and phone cards use the same wording and colours).
 */
export type DateBadge = { color: "success" | "warning" | "error" | "info"; label: string };

type RequestDates = {
    startdate?: string | null;
    enddate?: string | null;
    stt?: { name?: string | null } | null;
};

/** "YYYY-MM-DD" is read as a local date (not UTC), so the result is the same in every time zone. */
function parseLocalDate(dateStr: string | null | undefined): Date {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr ?? "");
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dateStr ?? "");
}

/** Whole days from today to the given date (time of day ignored). */
export function daysFromNow(dateStr: string | null | undefined, today: Date = new Date()): number {
    return Math.round(
        (parseLocalDate(dateStr).setHours(0, 0, 0, 0) - new Date(today).setHours(0, 0, 0, 0)) /
        (1000 * 60 * 60 * 24),
    );
}

export function startBadge(req: RequestDates, today: Date = new Date()): DateBadge {
    const startDays = daysFromNow(req.startdate, today);
    const endDays = daysFromNow(req.enddate, today);
    if (startDays > 1) return { color: "success", label: `Starts in ${startDays} days` };
    if (startDays === 1) return { color: "warning", label: "Starts tomorrow" };
    if (endDays <= 0 || req.stt?.name?.toLowerCase() === "inactive") return { color: "error", label: "Started" };
    return { color: "info", label: "Running" };
}

export function endBadge(req: RequestDates, today: Date = new Date()): DateBadge {
    const endDays = daysFromNow(req.enddate, today);
    if (endDays > 1) return { color: "success", label: `Ends in ${endDays} days` };
    if (endDays === 1) return { color: "warning", label: "Ends tomorrow" };
    return { color: "error", label: "Ended" };
}
