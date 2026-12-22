// Lucian UX/UI Prompt #043 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#043
"use client";

import { useLayoutEffect, useRef } from "react";
import styles from "./Pagination.module.css";

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

type Slot = number | "gap";

/** At most 7 slots, so the pill always moves inside a fixed row of buttons. */
function getSlots(current: number, total: number): Slot[] {
  if (total <= 0) return [];
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, "gap", total];
  if (current >= total - 3)
    return [1, "gap", total - 4, total - 3, total - 2, total - 1, total];
  return [1, "gap", current - 1, current, current + 1, "gap", total];
}

const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
}) => {
  const total = Math.max(0, totalPages);
  const cur = total > 0 ? Math.min(Math.max(currentPage, 1), total) : 0;
  const slots = getSlots(cur, total);

  const pagerRef = useRef<HTMLElement>(null);
  const indRef = useRef<HTMLSpanElement>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const prevPageRef = useRef<number | null>(null);
  const focusPendingRef = useRef(false);

  const canPrev = cur > 1;
  const canNext = cur > 0 && cur < total;

  const go = (page: number, focus = false) => {
    if (total <= 0 || page < 1 || page > total || page === cur) return;
    focusPendingRef.current = focus;
    onPageChange(page);
  };

  // Place the pill on the current page. The direction class decides which
  // edge leads (fast ease) and which trails (spring, slight delay).
  useLayoutEffect(() => {
    const pager = pagerRef.current;
    const ind = indRef.current;
    const btn = activeRef.current;
    if (!pager || !ind) return;

    if (!btn) {
      ind.dataset.ready = "false";
      prevPageRef.current = null;
      return;
    }

    const prev = prevPageRef.current;
    const dir = prev === null || prev === cur ? 0 : cur > prev ? 1 : -1;
    prevPageRef.current = cur;

    pager.classList.toggle(styles.goR, dir > 0);
    pager.classList.toggle(styles.goL, dir < 0);
    ind.style.setProperty("--l", `${btn.offsetLeft}px`);
    ind.style.setProperty(
      "--r",
      `${pager.clientWidth - btn.offsetLeft - btn.offsetWidth}px`
    );
    ind.dataset.ready = "true";

    if (focusPendingRef.current) {
      focusPendingRef.current = false;
      btn.focus();
    }
  }, [cur, total]);

  // On resize, snap the pill to the new layout without animating.
  useLayoutEffect(() => {
    const pager = pagerRef.current;
    const ind = indRef.current;
    if (!pager || !ind || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const btn = activeRef.current;
      if (!btn) return;
      const hadR = pager.classList.contains(styles.goR);
      const hadL = pager.classList.contains(styles.goL);
      pager.classList.remove(styles.goR, styles.goL);
      ind.style.setProperty("--l", `${btn.offsetLeft}px`);
      ind.style.setProperty(
        "--r",
        `${pager.clientWidth - btn.offsetLeft - btn.offsetWidth}px`
      );
      void ind.offsetWidth;
      pager.classList.toggle(styles.goR, hadR);
      pager.classList.toggle(styles.goL, hadL);
    });
    ro.observe(pager);
    return () => ro.disconnect();
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (d) {
      e.preventDefault();
      go(cur + d, true);
    }
  };

  return (
    <div className="flex items-center justify-center">
      <nav
        ref={pagerRef}
        className={styles.u043}
        aria-label="Pagination"
        onKeyDown={onKeyDown}
      >
        <span ref={indRef} className={styles.ind} aria-hidden="true" />
        <button
          type="button"
          className={styles.ar}
          aria-label="Previous page"
          aria-disabled={!canPrev}
          onClick={() => go(cur - 1, true)}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5L5.5 8l4.5 4.5" />
          </svg>
        </button>

        {slots.map((slot, i) =>
          slot === "gap" ? (
            <span key={`slot-${i}`} className={styles.gap} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={`slot-${i}`}
              ref={slot === cur ? activeRef : undefined}
              type="button"
              className={styles.pg}
              aria-label={`Page ${slot}`}
              aria-current={slot === cur ? "page" : undefined}
              onClick={() => go(slot)}
            >
              {slot}
            </button>
          )
        )}

        <button
          type="button"
          className={styles.ar}
          aria-label="Next page"
          aria-disabled={!canNext}
          onClick={() => go(cur + 1, true)}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M6 3.5L10.5 8 6 12.5" />
          </svg>
        </button>
      </nav>
    </div>
  );
};

export default Pagination;
