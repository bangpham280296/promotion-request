/**
 * Delete-with-Undo rules for editable promotion detail lists
 * (Create request, My Request → Edit).
 *
 * Pure functions only (no React) so they can be unit tested:
 *   tests/undoDelete.test.mts
 *
 * The deleted row leaves the list at once, so anything that reads the list
 * during the Undo window (Submit, Save, Export) never sees it. Undo puts back
 * the exact list from before the delete, and only while the list is still
 * exactly the result of that delete; any other change makes the delete final.
 */

/** How long Undo is offered. */
export const UNDO_LIFE_MS = 5000;

/** Circumference of the countdown ring (r = 10 in a 24×24 viewBox). */
export const RING_CIRCUMFERENCE = 2 * Math.PI * 10;

export type PendingDelete<T> = {
    /** The list before the delete (restored as-is by Undo). */
    before: T[];
    /** The list right after the delete. */
    after: T[];
    row: T;
    index: number;
};

const identity = <T,>(rows: T[]) => rows;

/** Removes the row at `index`. Returns null when `index` is not a row. */
export function deleteRowAt<T>(
    rows: T[],
    index: number,
    normalize: (rows: T[]) => T[] = identity
): PendingDelete<T> | null {
    if (!Number.isInteger(index) || index < 0 || index >= rows.length) return null;
    const after = normalize(rows.filter((_, i) => i !== index));
    return { before: rows, after, row: rows[index], index };
}

/** Undo applies only while the list is still exactly the delete's result. */
export function canUndo<T>(pending: PendingDelete<T> | null, current: T[]): boolean {
    return pending !== null && current === pending.after;
}

/**
 * Time left after one animation frame. A frame gap is capped at 100 ms so a
 * background tab does not use up the whole window at once.
 */
export function nextRemaining(left: number, elapsed: number, paused: boolean): number {
    if (paused) return left;
    return left - Math.min(100, Math.max(0, elapsed));
}

/** stroke-dasharray for the ring: full at the start, empty at the end. */
export function ringDash(left: number, life: number = UNDO_LIFE_MS): string {
    const f = Math.max(0, Math.min(1, left / life));
    return `${(RING_CIRCUMFERENCE * f).toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`;
}

/** Whole seconds shown in the ring (never below 1 while visible). */
export function secondsLeft(left: number): number {
    return Math.max(1, Math.ceil(left / 1000));
}
