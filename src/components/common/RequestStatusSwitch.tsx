"use client";

import React from "react";

export type RequestStatusValue = 1 | 2;

type Props = {
  value: number | null | undefined;
  editable?: boolean;
  loading?: boolean;
  onChange?: (nextStatusId: RequestStatusValue) => void;
};

const OPTIONS: { id: RequestStatusValue; label: string; dotClass: string; activeClass: string }[] = [
  {
    id: 1,
    label: "Active",
    dotClass: "bg-emerald-500",
    activeClass:
      "bg-white text-emerald-700 shadow-xs ring-1 ring-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/40",
  },
  {
    id: 2,
    label: "Inactive",
    dotClass: "bg-rose-500",
    activeClass:
      "bg-white text-rose-700 shadow-xs ring-1 ring-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/40",
  },
];

export default function RequestStatusSwitch({
  value,
  editable = false,
  loading = false,
  onChange,
}: Props) {
  const currentId: RequestStatusValue = value === 2 ? 2 : 1;
  const activeOption = OPTIONS.find((o) => o.id === currentId) ?? OPTIONS[0];

  if (!editable) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap ${
          currentId === 1
            ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400"
            : "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-500/20 dark:bg-rose-500/10 dark:text-rose-400"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${activeOption.dotClass}`} />
        {activeOption.label}
      </span>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Request status"
      className="inline-flex items-center rounded-full bg-gray-100 p-1 ring-1 ring-inset ring-gray-200/80 dark:bg-gray-800/80 dark:ring-white/[0.08]"
    >
      {OPTIONS.map((opt) => {
        const isSelected = currentId === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={loading}
            onClick={() => {
              if (!isSelected && !loading) {
                onChange?.(opt.id);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all whitespace-nowrap cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
              isSelected
                ? opt.activeClass
                : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full transition-opacity ${opt.dotClass} ${
                isSelected ? "opacity-100" : "opacity-40"
              }`}
            />
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
