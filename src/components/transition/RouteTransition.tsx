// Lucian UX/UI Prompt #321 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#321
"use client";

/**
 * Route transition for the admin shell, tuned for a tool used all day.
 *
 * On click (0ms):  the menu item becomes the selected one (optimistic).
 * After 120ms:     if the page is still loading, a 2px progress line crawls
 *                  along the top of the content column and the page being
 *                  left dims, so it reads as "on its way", never as frozen.
 * On arrival:      the line runs out and fades; the new page's top blocks
 *                  rise 8px into place, 40ms apart, about 300ms in all.
 * Fast navigation: nothing but the rise. No time is ever added.
 * Reduced motion:  no rise and no slide; state changes land at once.
 *
 * Purely visual: it never blocks, delays or cancels a navigation.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { usePathname } from "next/navigation";
import { useLinkStatus } from "next/link";
import styles from "./RouteTransition.module.css";

/** Show the progress line only for navigations slower than this. */
const SHOW_DELAY_MS = 120;
/** Line runs out (.2s) then fades (.24s after .18s). */
const DONE_MS = 450;
/** Failsafe: stop showing "loading" after this long. */
const MAX_LOADING_MS = 15000;
/** Enter: small, quick, no bounce (expo-out). */
const ENTER_RISE_PX = 8;
const ENTER_FADE_MS = 220;
const ENTER_MOVE_MS = 340;
const ENTER_STAGGER_MS = 40;
const ENTER_MAX_BLOCKS = 4;
const EASE_OUT = "cubic-bezier(.16,1,.3,1)";

type Phase = "idle" | "loading" | "done";
type TimerRef = RefObject<ReturnType<typeof setTimeout> | null>;

type RouteTransitionContextValue = {
  reportPending: (href: string, pending: boolean) => void;
  /** The link the user just chose, while its page is on the way. */
  pendingHref: string | null;
  contentRef: RefObject<HTMLDivElement | null>;
  stale: boolean;
};

const RouteTransitionContext = createContext<RouteTransitionContextValue | null>(null);

function clear(t: TimerRef) {
  if (t.current !== null) {
    clearTimeout(t.current);
    t.current = null;
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function RouteTransitionProvider({
  children,
  rail,
}: {
  children: ReactNode;
  /** Sidebar width on desktop, so the line spans only the content column. */
  rail: "wide" | "narrow";
}) {
  const pathname = usePathname();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const pendingRef = useRef(false);
  const pendingHrefRef = useRef<string | null>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failsafeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animations = useRef<Animation[]>([]);

  /** The new page's top blocks rise into place one after another. */
  const runEnter = useCallback(() => {
    animations.current.forEach((a) => a.cancel());
    animations.current = [];
    if (prefersReducedMotion()) return;

    const root = contentRef.current?.firstElementChild;
    if (!(root instanceof HTMLElement)) return;
    const kids = Array.from(root.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement,
    );
    const targets = (kids.length > 0 ? kids : [root]).slice(0, ENTER_MAX_BLOCKS);

    targets.forEach((el, i) => {
      if (typeof el.animate !== "function") return;
      const delay = i * ENTER_STAGGER_MS;
      // fill "backwards": styles apply only before/while running, so nothing
      // lingers on the element (no leftover transform or opacity) afterwards.
      animations.current.push(
        el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: ENTER_FADE_MS,
          delay,
          easing: "linear",
          fill: "backwards",
        }),
        el.animate(
          [
            { transform: `translateY(${ENTER_RISE_PX}px)` },
            { transform: "translateY(0)" },
          ],
          {
            duration: ENTER_MOVE_MS,
            delay,
            easing: EASE_OUT,
            fill: "backwards",
            composite: "add", // keep any transform the element already has
          },
        ),
      );
    });
  }, []);

  /** Navigation was abandoned (or timed out): finish the line if showing. */
  const settle = useCallback(() => {
    clear(showTimer);
    clear(failsafeTimer);
    pendingRef.current = false;
    pendingHrefRef.current = null;
    setPendingHref(null);
    setPhase((p) => (p === "loading" ? "done" : p));
  }, []);

  const reportPending = useCallback(
    (href: string, pending: boolean) => {
      if (!pending) {
        // Only the latest chosen link may end the wait (click A, then B:
        // A's cancellation must not clear B's state).
        if (pendingRef.current && pendingHrefRef.current === href) settle();
        return;
      }
      pendingRef.current = true;
      pendingHrefRef.current = href;
      setPendingHref(href);
      clear(showTimer);
      showTimer.current = setTimeout(() => {
        showTimer.current = null;
        if (!pendingRef.current) return;
        setPhase("loading");
        clear(failsafeTimer);
        failsafeTimer.current = setTimeout(settle, MAX_LOADING_MS);
      }, SHOW_DELAY_MS);
    },
    [settle],
  );

  // New route: adjust state while rendering (React's pattern for reacting to
  // a changed value), then do the timers and the rise in a layout effect.
  const [prevPath, setPrevPath] = useState(pathname);
  if (pathname !== prevPath) {
    setPrevPath(pathname);
    setPendingHref(null);
    setPhase((p) => (p === "loading" ? "done" : p));
  }

  const firstRender = useRef(true);
  useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    clear(showTimer);
    clear(failsafeTimer);
    pendingRef.current = false;
    pendingHrefRef.current = null;
    runEnter();
  }, [pathname, runEnter]);

  // "done": the line runs out and fades, then rests.
  useEffect(() => {
    if (phase !== "done") return;
    const t = setTimeout(() => setPhase("idle"), DONE_MS);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(
    () => () => {
      [showTimer, failsafeTimer].forEach(clear);
      animations.current.forEach((a) => a.cancel());
    },
    [],
  );

  const stale = phase === "loading";
  const value = useMemo(
    () => ({ reportPending, pendingHref, contentRef, stale }),
    [reportPending, pendingHref, stale],
  );

  const barClass = [
    styles.bar,
    phase === "loading" ? styles.loading : "",
    phase === "done" ? styles.done : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <RouteTransitionContext.Provider value={value}>
      {children}
      <div className={barClass} data-rail={rail} aria-hidden="true">
        <span />
      </div>
    </RouteTransitionContext.Provider>
  );
}

/** Wraps the page area; dims while leaving, its top blocks rise on arrival. */
export function RouteTransitionContent({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ctx = useContext(RouteTransitionContext);
  const cls = [className, styles.content, ctx?.stale ? styles.stale : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div ref={ctx?.contentRef} className={cls} aria-busy={ctx?.stale || undefined}>
      {children}
    </div>
  );
}

/** The href of the link whose page is on the way, or null. */
export function usePendingHref(): string | null {
  return useContext(RouteTransitionContext)?.pendingHref ?? null;
}

/**
 * Place inside a next/link <Link>. Reports that link's pending navigation.
 * Renders nothing.
 */
export function LinkPendingReporter({ href }: { href: string }) {
  const { pending } = useLinkStatus();
  const report = useContext(RouteTransitionContext)?.reportPending;
  const reported = useRef(false);

  useEffect(() => {
    if (!report) return;
    if (pending) {
      reported.current = true;
      report(href, true);
    } else if (reported.current) {
      reported.current = false;
      report(href, false);
    }
  }, [pending, href, report]);

  useEffect(
    () => () => {
      if (reported.current) report?.(href, false);
    },
    [href, report],
  );

  return null;
}

/**
 * Sliding current-location marker for a menu. Put it inside a positioned
 * container whose selected link carries data-nav-selected="true".
 */
export function ActiveMarker({
  containerRef,
  watch,
}: {
  containerRef: RefObject<HTMLElement | null>;
  /** Any value that changes when the menu's layout or selected item changes. */
  watch: string;
}) {
  const markerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const box = containerRef.current;
    const mk = markerRef.current;
    if (!box || !mk) return;

    const update = () => {
      const link = box.querySelector<HTMLElement>('[data-nav-selected="true"]');
      if (!link) {
        mk.style.opacity = "0";
        return;
      }
      const b = box.getBoundingClientRect();
      const r = link.getBoundingClientRect();
      // Hide while the link sits in a closed or still-opening submenu.
      const clip = link.closest<HTMLElement>("[data-submenu]");
      if (clip) {
        const c = clip.getBoundingClientRect();
        if (c.height < 1 || c.bottom < r.bottom - 1) {
          mk.style.opacity = "0";
          return;
        }
      }
      mk.style.top = `${r.top - b.top + r.height * 0.25}px`;
      mk.style.height = `${r.height * 0.5}px`;
      mk.style.left = `${r.left - b.left}px`;
      mk.style.opacity = "1";
    };

    update();
    // Enable the slide only after the first placement (no slide-in on load).
    const raf = requestAnimationFrame(() => {
      mk.dataset.ready = "true";
    });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(box);
    window.addEventListener("resize", update);
    const settleTimer = setTimeout(update, 320); // after the 300ms submenu animation
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", update);
      clearTimeout(settleTimer);
    };
  }, [containerRef, watch]);

  return <span ref={markerRef} className={styles.mk} aria-hidden="true" />;
}
