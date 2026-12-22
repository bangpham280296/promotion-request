"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import UndoDeletePill from "@/components/common/undo-delete/UndoDeletePill";
import { canUndo, deleteRowAt, type PendingDelete } from "@/lib/utils/undoDelete";

/** Put on each data row: `<tr data-undo-row={index}>` (index in the editable list). */
export const UNDO_ROW_ATTR = "data-undo-row";
/** Put on each row's Delete button: `data-undo-delete={index}` (focus returns there). */
export const UNDO_DELETE_ATTR = "data-undo-delete";

// Motion values from Lucian UX/UI Prompt #470 (see UndoDelete.module.css).
const EASE = "cubic-bezier(.2,.8,.2,1)";
const OUT_X = "translateX(-46px) scale(.96)";
const GHOST_MS = 560;

type Options<T> = {
    rows: T[];
    setRows: (rows: T[]) => void;
    /** Runs on the list after a delete (e.g. renumber `no`). */
    normalize?: (rows: T[]) => T[];
    /**
     * True while something holds a row index or covers the table (item modal,
     * import, confirm dialog, saving, not in edit mode…). A pending delete
     * then becomes final and the pill closes; deleting still works, without Undo.
     */
    locked?: boolean;
    /** The table's scroll container (rows carry UNDO_ROW_ATTR). */
    containerRef: RefObject<HTMLElement | null>;
    /** Short name for announcements, e.g. "Row 3 (100002)". */
    describe: (row: T, index: number) => string;
};

type Motion<T> =
    | { kind: "remove"; expect: T[]; index: number; rowH: number; boxH: number }
    | { kind: "restore"; expect: T[]; index: number };

const reducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const rowAt = (root: HTMLElement, index: number) =>
    root.querySelector<HTMLTableRowElement>(`tr[${UNDO_ROW_ATTR}="${index}"]`);

/** The row and every table row after it (POS diff rows included). */
const fromRow = (row: Element | null) => {
    const list: HTMLElement[] = [];
    for (let el = row; el; el = el.nextElementSibling) list.push(el as HTMLElement);
    return list;
};

/** Part of `el` that is actually visible (clipped by scrolling ancestors and the viewport). */
function visibleRect(el: HTMLElement) {
    const r = el.getBoundingClientRect();
    let { left, top, right, bottom } = r;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const pr = p.getBoundingClientRect();
        left = Math.max(left, pr.left);
        top = Math.max(top, pr.top);
        right = Math.min(right, pr.right);
        bottom = Math.min(bottom, pr.bottom);
    }
    right = Math.min(right, window.innerWidth);
    bottom = Math.min(bottom, window.innerHeight);
    return { left: Math.max(left, 0), top: Math.max(top, 0), right, bottom };
}

/**
 * Deleting a promotion detail row with a 5-second Undo (Lucian #470):
 * the row slides aside, the rows below glide up and an "Undo" pill springs up.
 *
 * The row leaves `rows` at once, so Submit / Save never include it. Undo puts
 * back the exact list from before the delete, but only while the list is still
 * exactly the delete's result: any other change (edit, move, sort, import,
 * reload) makes the delete final, like Sort → Undo in useDetailOrdering.
 */
export function useUndoDelete<T>({
    rows,
    setRows,
    normalize,
    locked = false,
    containerRef,
    describe,
}: Options<T>) {
    const [token, setToken] = useState<number | null>(null);
    const [focusOnShow, setFocusOnShow] = useState(false);
    const [message, setMessage] = useState("");
    const pending = useRef<PendingDelete<T> | null>(null);
    const latestRows = useRef(rows);
    const lockedRef = useRef(locked);
    const motion = useRef<Motion<T> | null>(null);
    const focusAfter = useRef<number | null>(null);
    const counter = useRef(0);
    const ghosts = useRef(new Set<HTMLElement>());

    const focusDeleteButton = useCallback(
        (index: number) => {
            const root = containerRef.current;
            if (!root) return;
            const buttons = root.querySelectorAll<HTMLButtonElement>(`button[${UNDO_DELETE_ATTR}]`);
            if (buttons.length === 0) return;
            const exact = root.querySelector<HTMLButtonElement>(`button[${UNDO_DELETE_ATTR}="${index}"]`);
            (exact ?? buttons[buttons.length - 1]).focus({ preventScroll: true });
        },
        [containerRef]
    );

    /** Makes the pending delete final and closes the pill. */
    const commit = useCallback(
        (hadFocus: boolean) => {
            const p = pending.current;
            pending.current = null;
            setToken(null);
            if (hadFocus && p) focusDeleteButton(Math.min(p.index, latestRows.current.length - 1));
        },
        [focusDeleteButton]
    );

    /** A copy of the row that slides aside above the page while the list updates. */
    const spawnGhost = (root: HTMLElement, tr: HTMLTableRowElement) => {
        const clip = visibleRect(root);
        const rr = tr.getBoundingClientRect();
        if (clip.right <= clip.left || clip.bottom <= clip.top || rr.height === 0) return;

        const widths = Array.from(tr.cells, (c) => c.getBoundingClientRect().width);
        const clone = tr.cloneNode(true) as HTMLTableRowElement;
        clone.removeAttribute(UNDO_ROW_ATTR);
        clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
        Array.from(clone.cells).forEach((c, i) => {
            const w = `${widths[i]}px`;
            c.style.width = w;
            c.style.minWidth = w;
            c.style.maxWidth = w;
        });

        const table = document.createElement("table");
        table.className = tr.closest("table")?.className ?? "";
        Object.assign(table.style, {
            position: "absolute",
            left: `${rr.left - clip.left}px`,
            top: `${rr.top - clip.top}px`,
            width: `${rr.width}px`,
            minWidth: "0",
            margin: "0",
            tableLayout: "fixed",
            borderCollapse: "collapse",
        });
        const body = document.createElement("tbody");
        body.appendChild(clone);
        table.appendChild(body);

        const layer = document.createElement("div");
        layer.setAttribute("aria-hidden", "true");
        layer.inert = true;
        Object.assign(layer.style, {
            position: "fixed",
            left: `${clip.left}px`,
            top: `${clip.top}px`,
            width: `${clip.right - clip.left}px`,
            height: `${clip.bottom - clip.top}px`,
            overflow: "hidden",
            pointerEvents: "none",
            zIndex: "100000",
        });
        layer.appendChild(table);
        document.body.appendChild(layer);
        ghosts.current.add(layer);

        table.animate([{ transform: "none" }, { transform: OUT_X }], { duration: 320, easing: EASE, fill: "forwards" });
        table.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: EASE, fill: "forwards" });
        window.setTimeout(() => {
            layer.remove();
            ghosts.current.delete(layer);
        }, GHOST_MS);
    };

    const runMotion = (m: Motion<T>) => {
        const root = containerRef.current;
        if (!root) return;
        if (m.kind === "remove") {
            // Rows below start where they were and glide up into the gap.
            fromRow(rowAt(root, m.index)).forEach((el) =>
                el.animate([{ transform: `translateY(${m.rowH}px)` }, { transform: "none" }], {
                    duration: 420,
                    delay: 120,
                    easing: "cubic-bezier(.65,0,.35,1)",
                    fill: "backwards",
                })
            );
            const newH = root.getBoundingClientRect().height;
            if (m.boxH > newH) {
                const overflowY = root.style.overflowY;
                root.style.overflowY = "hidden";
                const a = root.animate([{ height: `${m.boxH}px` }, { height: `${newH}px` }], {
                    duration: 420,
                    delay: 120,
                    easing: "cubic-bezier(.65,0,.35,1)",
                    fill: "backwards",
                });
                const done = () => { root.style.overflowY = overflowY; };
                a.onfinish = done;
                a.oncancel = done;
            }
        } else {
            // The restored row bounces back; rows below make room.
            const row = rowAt(root, m.index);
            if (!row) return;
            row.animate([{ transform: OUT_X }, { transform: "none" }], {
                duration: 620,
                delay: 80,
                easing: "cubic-bezier(.34,1.56,.64,1)",
                fill: "backwards",
            });
            row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 80, easing: EASE, fill: "backwards" });
            const h = row.getBoundingClientRect().height;
            fromRow(row.nextElementSibling).forEach((el) =>
                el.animate([{ transform: `translateY(${-h}px)` }, { transform: "none" }], { duration: 400, easing: EASE })
            );
        }
    };

    useLayoutEffect(() => {
        latestRows.current = rows;
        const m = motion.current;
        motion.current = null;
        if (m && m.expect === rows) runMotion(m);
        if (focusAfter.current !== null) {
            focusDeleteButton(focusAfter.current);
            focusAfter.current = null;
        }
        // Any change other than the delete itself ends the Undo window.
        if (pending.current && !canUndo(pending.current, rows)) commit(false);
        // runMotion only reads refs.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rows, commit, focusDeleteButton]);

    useLayoutEffect(() => {
        lockedRef.current = locked;
        if (locked && pending.current) commit(false);
    }, [locked, commit]);

    useEffect(() => {
        const layers = ghosts.current;
        return () => {
            layers.forEach((l) => l.remove());
            layers.clear();
        };
    }, []);

    /** Delete the row at `index` (index in `rows`). Pass the click event to detect keyboard use. */
    const deleteRow = useCallback(
        (index: number, event?: { detail: number }) => {
            const p = deleteRowAt(latestRows.current, index, normalize);
            if (!p) return;
            const root = containerRef.current;
            const tr = root ? rowAt(root, index) : null;
            if (root && tr && !reducedMotion()) {
                spawnGhost(root, tr);
                motion.current = {
                    kind: "remove",
                    expect: p.after,
                    index,
                    rowH: tr.getBoundingClientRect().height,
                    boxH: root.getBoundingClientRect().height,
                };
            }
            latestRows.current = p.after;
            const name = describe(p.row, index);
            if (lockedRef.current) {
                pending.current = null;
                setToken(null);
                setRows(p.after);
                setMessage(`${name} deleted`);
                return;
            }
            // A previous pending delete becomes final (one Undo at a time).
            pending.current = p;
            setRows(p.after);
            counter.current += 1;
            setToken(counter.current);
            setFocusOnShow(event?.detail === 0);
            setMessage(`${name} deleted. You can undo for 5 seconds`);
        },
        [containerRef, describe, normalize, setRows]
    );

    const undo = useCallback(
        (keyboard: boolean) => {
            const p = pending.current;
            if (!p) return;
            if (lockedRef.current || !canUndo(p, latestRows.current)) {
                commit(false);
                return;
            }
            pending.current = null;
            setToken(null);
            if (!reducedMotion()) motion.current = { kind: "restore", expect: p.before, index: p.index };
            if (keyboard) focusAfter.current = p.index;
            latestRows.current = p.before;
            setRows(p.before);
            setMessage(`${describe(p.row, p.index)} restored`);
        },
        [commit, describe, setRows]
    );

    const undoPill = (
        <UndoDeletePill
            token={token}
            focusOnShow={focusOnShow}
            message={message}
            onUndo={undo}
            onExpire={commit}
        />
    );

    return { deleteRow, undoPill };
}
