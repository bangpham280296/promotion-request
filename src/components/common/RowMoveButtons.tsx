"use client";

import { ChevronDown, ChevronUp } from "lucide-react";

type Props = {
    index: number;
    total: number;
    onMove: (index: number, direction: -1 | 1) => void;
    /** Text used in the accessible label, e.g. the item code. */
    rowLabel?: string;
};

const BUTTON_CLASS =
    "inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 transition-colors dark:text-gray-400 " +
    "hover:bg-gray-100 hover:text-brand-500 dark:hover:bg-white/[0.06] " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 " +
    "disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-500";

/**
 * Up/down buttons that move one promotion detail row.
 * `data-move-row` / `data-move-dir` let useDetailOrdering restore focus
 * on the moved row.
 */
export default function RowMoveButtons({ index, total, onMove, rowLabel }: Props) {
    const name = rowLabel ? `row ${index + 1} (${rowLabel})` : `row ${index + 1}`;
    const isFirst = index === 0;
    const isLast = index === total - 1;

    return (
        <div className="inline-flex items-center" role="group" aria-label={`Reorder ${name}`}>
            <button
                type="button"
                data-move-row={index}
                data-move-dir={-1}
                disabled={isFirst}
                onClick={() => onMove(index, -1)}
                aria-label={`Move ${name} up`}
                title="Move up"
                className={BUTTON_CLASS}
            >
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
                type="button"
                data-move-row={index}
                data-move-dir={1}
                disabled={isLast}
                onClick={() => onMove(index, 1)}
                aria-label={`Move ${name} down`}
                title="Move down"
                className={BUTTON_CLASS}
            >
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </button>
        </div>
    );
}
