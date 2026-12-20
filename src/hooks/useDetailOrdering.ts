"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { moveRow, sortByItemcode } from "@/lib/utils/detailOrder";

const HIGHLIGHT_MS = 1200;

type ItemcodeRow = { itemtype?: string | null; itemcode?: string | null; description?: string | null };

type Options<T> = {
    /** Runs on every reordered list (e.g. renumber `no`). */
    normalize?: (rows: T[]) => T[];
    /**
     * True while something holds a row index (edit-item modal open, saving…).
     * Moving and Undo are then ignored, and a pending "Undo" toast is closed,
     * so an index captured elsewhere can never point at a different row.
     */
    locked?: boolean;
};

const identity = <T,>(rows: T[]) => rows;

/**
 * Manual ordering for an editable promotion detail list (Create request,
 * My Request → Edit): move a row up/down and "sort by item code" once.
 *
 * - After a move the moved row is highlighted briefly and keyboard focus
 *   follows it, so pressing Enter again keeps moving the same row.
 * - "Sort by item code" offers Undo on the toast; Undo only applies while
 *   the list is still exactly the sorted result and the list is not locked.
 */
export function useDetailOrdering<T extends ItemcodeRow>(
    rows: T[],
    setRows: (rows: T[]) => void,
    { normalize = identity, locked = false }: Options<T> = {}
) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [highlightIndex, setHighlightIndex] = useState<number | null>(null);
    const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const latestRows = useRef(rows);
    const lockedRef = useRef(locked);
    const undoToast = useRef<{ id: string | number; sorted: T[] } | null>(null);

    const dismissUndo = useCallback(() => {
        if (undoToast.current) {
            toast.dismiss(undoToast.current.id);
            undoToast.current = null;
        }
    }, []);

    useLayoutEffect(() => {
        latestRows.current = rows;
        // Any change other than the sort itself ends the Undo window.
        if (undoToast.current && undoToast.current.sorted !== rows) dismissUndo();
    }, [rows, dismissUndo]);

    useLayoutEffect(() => {
        lockedRef.current = locked;
        if (locked) dismissUndo();
    }, [locked, dismissUndo]);

    useEffect(
        () => () => {
            if (highlightTimer.current) clearTimeout(highlightTimer.current);
        },
        []
    );

    const flash = useCallback((index: number) => {
        if (highlightTimer.current) clearTimeout(highlightTimer.current);
        setHighlightIndex(index);
        highlightTimer.current = setTimeout(() => setHighlightIndex(null), HIGHLIGHT_MS);
    }, []);

    const move = useCallback(
        (index: number, direction: -1 | 1) => {
            if (lockedRef.current) return;
            const current = latestRows.current;
            const moved = moveRow(current, index, direction);
            if (moved === current) return;
            const next = normalize(moved);
            latestRows.current = next;
            setRows(next);

            const newIndex = index + direction;
            flash(newIndex);

            // Keep focus on the moved row. Prefer the same arrow; if that one
            // is now disabled (row reached the top/bottom), use the other one.
            requestAnimationFrame(() => {
                const root = containerRef.current;
                if (!root) return;
                const pick = (dir: number) =>
                    root.querySelector<HTMLButtonElement>(
                        `button[data-move-row="${newIndex}"][data-move-dir="${dir}"]:not(:disabled)`
                    );
                (pick(direction) ?? pick(-direction))?.focus();
            });
        },
        [flash, normalize, setRows]
    );

    const sortByItemcodeOnce = useCallback(() => {
        if (lockedRef.current) return;
        const before = latestRows.current;
        if (before.length < 2) return;
        dismissUndo();
        const sorted = normalize(sortByItemcode(before));
        latestRows.current = sorted;
        setRows(sorted);

        const id = toast.success("Sorted by item code (Item → Combo → Discount).", {
            position: "top-center",
            action: {
                label: "Undo",
                onClick: () => {
                    if (lockedRef.current || latestRows.current !== sorted) {
                        toast.info("Cannot undo: the list was changed after sorting.", {
                            position: "top-center",
                        });
                        return;
                    }
                    undoToast.current = null;
                    latestRows.current = before;
                    setRows(before);
                },
            },
            onDismiss: () => {
                if (undoToast.current?.id === id) undoToast.current = null;
            },
            onAutoClose: () => {
                if (undoToast.current?.id === id) undoToast.current = null;
            },
        });
        undoToast.current = { id, sorted };
    }, [dismissUndo, normalize, setRows]);

    return { containerRef, highlightIndex, move, sortByItemcodeOnce };
}
