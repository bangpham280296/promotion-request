"use client";

import { useEffect, useRef, useState } from "react";
import motion from "./modalMotion.module.css";

/** Close animation length (matches .panelGone in modalMotion.module.css). */
export const MODAL_EXIT_MS = 320;

type Phase = "pre" | "open" | "gone";

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Keeps a dialog mounted while it animates out, and gives the classes for each phase.
 * - `rendered`: render the dialog while this is true (it stays true during the close animation).
 * - `overlayClass` / `backdropClass` / `panelClass`: add to the wrapper, the dimmed backdrop and the dialog card.
 * - `closing`: true while it animates out (make the wrapper `inert`).
 * - `onExited`: called once the dialog has finished closing.
 */
export function useModalTransition(isOpen: boolean, onExited?: () => void) {
  const [rendered, setRendered] = useState(isOpen);
  const [phase, setPhase] = useState<Phase>(isOpen ? "pre" : "gone");
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const onExitedRef = useRef(onExited);
  useEffect(() => {
    onExitedRef.current = onExited;
  }, [onExited]);

  // React to open/close during render (no extra paint with stale classes).
  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setRendered(true);
      setPhase("pre");
    } else {
      setPhase("gone");
    }
  }

  // "pre" is painted for one frame, then the transition to "open" runs.
  useEffect(() => {
    if (phase !== "pre") return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setPhase("open"));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [phase]);

  // After the close animation, unmount and tell the owner.
  useEffect(() => {
    if (phase !== "gone" || !rendered) return;
    const timer = setTimeout(() => {
      setRendered(false);
      onExitedRef.current?.();
    }, prefersReducedMotion() ? 0 : MODAL_EXIT_MS);
    return () => clearTimeout(timer);
  }, [phase, rendered]);

  const overlayClass = phase === "gone" ? motion.overlayGone : "";
  const backdropClass =
    phase === "pre" ? `${motion.backdrop} ${motion.backdropPre}` : phase === "gone" ? `${motion.backdrop} ${motion.backdropGone}` : motion.backdrop;
  const panelClass =
    phase === "pre" ? `${motion.panel} ${motion.panelPre}` : phase === "gone" ? `${motion.panel} ${motion.panelGone}` : motion.panel;

  return { rendered, closing: phase === "gone", overlayClass, backdropClass, panelClass };
}
