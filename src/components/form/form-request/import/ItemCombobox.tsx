"use client";

import React, { useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AnchoredPanel } from "./useAnchoredPanel";

export type PickOption = { code: string; name: string; price: number | null; active: boolean; source: "system" | "file" };
export type Tone = "error" | "warning" | null;

const toneClass = (t: Tone) =>
    t === "error"
        ? "border-error-500 bg-error-50 dark:bg-error-500/10"
        : t === "warning"
          ? "border-warning-500 bg-warning-50 dark:bg-warning-500/10"
          : "border-gray-200 dark:border-gray-700";

const fmt = (n: number) => n.toLocaleString("vi-VN");
const MAX_SHOWN = 40;

/**
 * Text box + pick list of the items that exist in the system (and the new items of this file).
 *  - freeText: what you type is the value (a new item code/name is allowed); picking fills it.
 *  - otherwise the box shows `display` (read-only, from the system) and typing only searches.
 */
export default function ItemCombobox({
    value,
    display,
    freeText,
    options,
    onType,
    onPick,
    tone,
    title,
    ariaLabel,
    placeholder,
}: {
    value: string;
    display?: string;
    freeText: boolean;
    options: PickOption[];
    onType?: (text: string) => void;
    onPick: (o: PickOption) => void;
    tone: Tone;
    title?: string;
    ariaLabel: string;
    placeholder?: string;
}) {
    const wrapRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [active, setActive] = useState(0);

    const needle = (freeText ? value : query).trim().toLowerCase();
    const shown = useMemo(() => {
        if (!open) return [];
        const hits = needle
            ? options.filter((o) => o.code.toLowerCase().includes(needle) || o.name.toLowerCase().includes(needle))
            : options;
        // code-prefix matches first
        const rank = (o: PickOption) => (o.code.toLowerCase().startsWith(needle) ? 0 : 1);
        return (needle ? [...hits].sort((a, b) => rank(a) - rank(b)) : hits).slice(0, MAX_SHOWN);
    }, [open, needle, options]);

    const close = () => {
        setOpen(false);
        setQuery("");
    };
    const pick = (o: PickOption) => {
        onPick(o);
        close();
    };

    const shownText = freeText ? value : open ? query : display ?? "";

    return (
        <div ref={wrapRef} className="relative">
            <input
                ref={inputRef}
                aria-label={ariaLabel}
                aria-expanded={open}
                aria-autocomplete="list"
                role="combobox"
                title={title}
                placeholder={placeholder}
                value={shownText}
                onFocus={() => setOpen(true)}
                onChange={(e) => {
                    setOpen(true);
                    setActive(0);
                    if (freeText) onType?.(e.target.value);
                    else setQuery(e.target.value);
                }}
                onKeyDown={(e) => {
                    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, shown.length - 1)); }
                    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                    else if (e.key === "Enter" && open && shown[active]) { e.preventDefault(); pick(shown[active]); }
                    else if (e.key === "Escape" && open) { e.nativeEvent.stopPropagation(); close(); }
                    else if (e.key === "Tab") close();
                }}
                className={`h-8 w-full rounded-md border bg-white pl-2 pr-6 text-xs text-gray-800 outline-none focus:ring-2 focus:ring-brand-500/40 dark:bg-gray-900 dark:text-white/90 ${toneClass(tone)}`}
            />
            <button
                type="button"
                tabIndex={-1}
                aria-label={`Show list: ${ariaLabel}`}
                onMouseDown={(e) => { e.preventDefault(); if (open) close(); else { setOpen(true); inputRef.current?.focus(); } }}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-gray-700"
            >
                <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            </button>
            <AnchoredPanel open={open} anchorRef={wrapRef} onClose={close} minWidth={360} label={ariaLabel}>
                {shown.length === 0 ? (
                    <div className="px-3 py-2 text-gray-500">{freeText ? "No match. What you typed will be used as a new item." : "No matching item."}</div>
                ) : (
                    shown.map((o, i) => (
                        <div
                            key={`${o.source}:${o.code}`}
                            role="option"
                            aria-selected={i === active}
                            onMouseDown={(e) => { e.preventDefault(); pick(o); }}
                            onMouseEnter={() => setActive(i)}
                            className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 ${i === active ? "bg-brand-50 dark:bg-white/[0.06]" : ""}`}
                        >
                            <span className="w-20 shrink-0 font-medium tabular-nums text-gray-800 dark:text-white/90">{o.code}</span>
                            <span className="min-w-0 flex-1 truncate text-gray-600 dark:text-gray-300">{o.name}</span>
                            {o.source === "file" && <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">this file</span>}
                            {!o.active && <span className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600">inactive</span>}
                            {o.price !== null && <span className="shrink-0 tabular-nums text-gray-500">{fmt(o.price)}</span>}
                        </div>
                    ))
                )}
            </AnchoredPanel>
        </div>
    );
}
