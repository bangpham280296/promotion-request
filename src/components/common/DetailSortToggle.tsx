"use client";

import { ArrowDown01, ListOrdered } from "lucide-react";

export type DetailViewSort = "saved" | "itemcode";

type Props = {
    value: DetailViewSort;
    onChange: (value: DetailViewSort) => void;
    className?: string;
};

const OPTIONS: { value: DetailViewSort; label: string; hint: string; Icon: typeof ListOrdered }[] = [
    { value: "saved", label: "Saved order", hint: "Show rows in the order saved with the request", Icon: ListOrdered },
    { value: "itemcode", label: "By item code", hint: "Item → Combo → Discount, then item code (view only, not saved)", Icon: ArrowDown01 },
];

/**
 * View-only sort switch for read-only promotion detail tables
 * (My Request view mode, Dashboard). It never changes saved data.
 */
export default function DetailSortToggle({ value, onChange, className = "" }: Props) {
    return (
        <div
            role="group"
            aria-label="Sort promotion items"
            className={`inline-flex items-center rounded-lg bg-gray-100 p-0.5 dark:bg-white/[0.04] ${className}`}
        >
            {OPTIONS.map(({ value: optionValue, label, hint, Icon }) => {
                const active = value === optionValue;
                return (
                    <button
                        key={optionValue}
                        type="button"
                        aria-pressed={active}
                        title={hint}
                        onClick={() => onChange(optionValue)}
                        className={
                            "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium whitespace-nowrap transition-colors " +
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 " +
                            (active
                                ? "bg-white text-gray-800 shadow-theme-xs dark:bg-gray-800 dark:text-white/90"
                                : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200")
                        }
                    >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        {label}
                    </button>
                );
            })}
        </div>
    );
}
