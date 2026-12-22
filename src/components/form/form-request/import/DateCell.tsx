"use client";

import React, { useCallback, useRef } from "react";
import { X } from "lucide-react";
import DatePicker from "@/components/form/date-picker";
import { parseDate } from "@/lib/import/request/normalize";
import type { Tone } from "./ItemCombobox";

/** The app's own DatePicker (flatpickr), with a clear button. `value` is yyyy-mm-dd or text from the file. */
export default function DateCell({ id, value, onChange, tone, title }: { id: string; value: string; onChange: (v: string) => void; tone: Tone; title?: string }) {
    const latest = useRef(onChange);
    latest.current = onChange;
    // stable handler: DatePicker rebuilds flatpickr whenever this changes
    const handle = useCallback((_dates: Date[], dateStr: string) => latest.current(dateStr), []);

    const parsed = parseDate(value);
    const iso = parsed.ok ? parsed.value : "";
    const rawInvalid = !parsed.ok && value !== "";

    const ring =
        tone === "error" || rawInvalid
            ? "!border-error-500 !bg-error-50"
            : tone === "warning"
              ? "!border-warning-500 !bg-warning-50"
              : "";

    return (
        <div className="relative" title={title}>
            <DatePicker
                key={iso || "empty"}
                id={id}
                size="sm"
                defaultDate={iso || undefined}
                placeholder={rawInvalid ? value : "yyyy-mm-dd"}
                onChange={handle}
                inputClassName={`!h-8 !pl-2 !pr-12 ${ring}`}
            />
            {(iso || rawInvalid) && (
                <button
                    type="button"
                    aria-label="Clear date"
                    onClick={() => onChange("")}
                    className="absolute right-7 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-700"
                >
                    <X className="h-3.5 w-3.5" aria-hidden />
                </button>
            )}
        </div>
    );
}
