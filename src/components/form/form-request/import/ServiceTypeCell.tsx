"use client";

import React, { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AnchoredPanel } from "./useAnchoredPanel";
import type { Tone } from "./ItemCombobox";

const toneClass = (t: Tone) =>
    t === "error"
        ? "border-error-500 bg-error-50 dark:bg-error-500/10"
        : t === "warning"
          ? "border-warning-500 bg-warning-50 dark:bg-warning-500/10"
          : "border-gray-200 dark:border-gray-700";

const split = (v: string) => v.split(/[,;]/).map((s) => s.trim()).filter(Boolean);

/** Pick one or more of the service types that exist in the system. */
export default function ServiceTypeCell({
    value,
    options,
    onChange,
    tone,
    title,
}: {
    value: string;
    options: string[];
    onChange: (v: string) => void;
    tone: Tone;
    title?: string;
}) {
    const ref = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const selected = split(value);
    const key = (s: string) => s.toLowerCase();
    const isOn = (name: string) => selected.some((s) => key(s) === key(name));

    const toggle = (name: string) => {
        const next = isOn(name)
            ? selected.filter((s) => key(s) !== key(name))
            : [...selected.filter((s) => options.some((o) => key(o) === key(s))), name];
        // keep the system's order
        onChange(options.filter((o) => next.some((s) => key(s) === key(o))).join(","));
    };

    return (
        <>
            <button
                ref={ref}
                type="button"
                title={title ?? (selected.join(", ") || undefined)}
                aria-label="Service Type"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
                className={`flex h-8 w-full items-center justify-between gap-1 rounded-md border bg-white px-2 text-start text-xs text-gray-800 outline-none focus:ring-2 focus:ring-brand-500/40 dark:bg-gray-900 dark:text-white/90 ${toneClass(tone)}`}
            >
                <span className={`truncate ${selected.length ? "" : "text-gray-400"}`}>{selected.length ? selected.join(", ") : "Select…"}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
            </button>
            <AnchoredPanel open={open} anchorRef={ref} onClose={() => setOpen(false)} minWidth={200} label="Service Type">
                {options.map((o) => (
                    <label key={o} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-gray-50 dark:hover:bg-white/[0.06]">
                        <input type="checkbox" checked={isOn(o)} onChange={() => toggle(o)} className="h-3.5 w-3.5" />
                        <span className="text-gray-800 dark:text-white/90">{o}</span>
                    </label>
                ))}
                {selected.some((s) => !options.some((o) => key(o) === key(s))) && (
                    <div className="border-t border-gray-100 px-3 py-1.5 text-[11px] text-error-600">
                        “{selected.filter((s) => !options.some((o) => key(o) === key(s))).join(", ")}” is not a service type. Tick one above to replace it.
                    </div>
                )}
            </AnchoredPanel>
        </>
    );
}
