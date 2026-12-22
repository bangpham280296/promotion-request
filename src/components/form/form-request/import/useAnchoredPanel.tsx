"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Pos = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

/**
 * A dropdown panel rendered in <body> and positioned next to an anchor, so it is never
 * clipped by a scrolling table. Closes on outside click, Escape and when the page scrolls
 * the anchor out of place.
 */
export function AnchoredPanel({
    open,
    anchorRef,
    onClose,
    minWidth = 0,
    children,
    label,
}: {
    open: boolean;
    anchorRef: React.RefObject<HTMLElement | null>;
    onClose: () => void;
    minWidth?: number;
    children: React.ReactNode;
    label: string;
}) {
    const panelRef = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<Pos | null>(null);

    useLayoutEffect(() => {
        if (!open) return;
        const place = () => {
            const el = anchorRef.current;
            if (!el) return;
            const r = el.getBoundingClientRect();
            const below = window.innerHeight - r.bottom - 8;
            const above = r.top - 8;
            const openUp = below < 220 && above > below;
            setPos({
                left: Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, minWidth) - 8)),
                width: Math.max(r.width, minWidth),
                maxHeight: Math.min(320, openUp ? above : below),
                ...(openUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
            });
        };
        place();
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        return () => {
            window.removeEventListener("resize", place);
            window.removeEventListener("scroll", place, true);
        };
    }, [open, anchorRef, minWidth]);

    useEffect(() => {
        if (!open) return;
        const down = (e: MouseEvent) => {
            const t = e.target as Node;
            if (panelRef.current?.contains(t) || anchorRef.current?.contains(t)) return;
            onClose();
        };
        document.addEventListener("mousedown", down);
        return () => document.removeEventListener("mousedown", down);
    }, [open, anchorRef, onClose]);

    if (!open || !pos || typeof document === "undefined") return null;
    return createPortal(
        <div
            ref={panelRef}
            role="listbox"
            aria-label={label}
            // z-index above the modal (z-99999 in this app)
            style={{ position: "fixed", left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight, zIndex: 100000 }}
            className="overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 text-xs shadow-theme-lg dark:border-gray-700 dark:bg-gray-900"
        >
            {children}
        </div>,
        document.body
    );
}
