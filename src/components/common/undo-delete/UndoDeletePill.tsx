// Lucian UX/UI Prompt #470 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#470
"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { UNDO_LIFE_MS, nextRemaining, ringDash, secondsLeft } from "@/lib/utils/undoDelete";
import s from "./UndoDelete.module.css";

type Props = {
    /** Changes on every delete and restarts the countdown; null hides the pill. */
    token: number | null;
    /** Move keyboard focus to the pill when it appears (row was deleted with the keyboard). */
    focusOnShow: boolean;
    /** Screen reader announcement ("… deleted", "… restored"). */
    message: string;
    onUndo: (keyboard: boolean) => void;
    /** Countdown ran out. `hadFocus`: the pill had keyboard focus. */
    onExpire: (hadFocus: boolean) => void;
};

/**
 * "Undo" pill fixed at the bottom of the screen. Its ring empties and the
 * number counts down over 5 seconds; hovering or focusing it pauses the timer.
 * Rendered in a portal so it also shows above an open modal.
 */
export default function UndoDeletePill({ token, focusOnShow, message, onUndo, onExpire }: Props) {
    const [mounted, setMounted] = useState(false);
    const btnRef = useRef<HTMLButtonElement>(null);
    const fgRef = useRef<SVGCircleElement>(null);
    const numRef = useRef<HTMLElement>(null);
    const pausedRef = useRef(false);
    const onExpireRef = useRef(onExpire);
    const on = token !== null;

    useEffect(() => {
        onExpireRef.current = onExpire;
    });

    useEffect(() => setMounted(true), []);

    useEffect(() => {
        if (token === null || !mounted) return;
        let left = UNDO_LIFE_MS;
        let last = performance.now();
        let raf = 0;
        const paint = () => {
            fgRef.current?.setAttribute("stroke-dasharray", ringDash(left));
            if (numRef.current) numRef.current.textContent = String(secondsLeft(left));
        };
        const tick = (now: number) => {
            left = nextRemaining(left, now - last, pausedRef.current);
            last = now;
            paint();
            if (left <= 0) {
                onExpireRef.current(document.activeElement === btnRef.current);
                return;
            }
            raf = requestAnimationFrame(tick);
        };

        pausedRef.current = false;
        paint();
        if (focusOnShow) btnRef.current?.focus({ preventScroll: true });
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
        // focusOnShow is read once per delete (token).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, mounted]);

    if (!mounted) return null;

    return createPortal(
        <div className={s.u470}>
            <button
                ref={btnRef}
                type="button"
                className={`${s.undo} ${on ? s.on : ""}`}
                tabIndex={on ? 0 : -1}
                aria-hidden={on ? undefined : true}
                aria-label="Undo delete"
                onClick={(e) => {
                    if (on) onUndo(e.detail === 0);
                }}
                onPointerEnter={() => { pausedRef.current = true; }}
                onPointerLeave={() => { pausedRef.current = false; }}
                onFocus={() => { pausedRef.current = true; }}
                onBlur={() => { pausedRef.current = false; }}
            >
                <span className={s.rg} aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                        <circle className={s.rgBg} cx="12" cy="12" r="10" />
                        <circle ref={fgRef} className={s.rgFg} cx="12" cy="12" r="10" />
                    </svg>
                    <b ref={numRef}>5</b>
                </span>
                <span>Undo</span>
                <svg className={s.ar} viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M4.5 3.5 2 6l2.5 2.5" />
                    <path d="M2.5 6h7a4 4 0 0 1 0 8H7" />
                </svg>
            </button>
            <p className={s.live} role="status">{message}</p>
        </div>,
        document.body
    );
}

/** Trash icon whose lid tilts on hover; put `undoDeleteButtonClass` on the button. */
export function TrashLidIcon() {
    return (
        <svg className={s.delIcon} viewBox="0 0 18 18" aria-hidden="true">
            <path className={s.lid} d="M2.5 4.5h13M7 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5" />
            <path d="M4 6.5l.8 8.2a1.5 1.5 0 0 0 1.5 1.3h5.4a1.5 1.5 0 0 0 1.5-1.3L14 6.5M7.5 9v4M10.5 9v4" />
        </svg>
    );
}

export const undoDeleteButtonClass = s.del;
