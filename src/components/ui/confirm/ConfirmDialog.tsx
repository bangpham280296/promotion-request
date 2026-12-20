// Lucian UX/UI Prompt #436 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#436
"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/ui/modal";
import s from "./ConfirmDialog.module.css";

/** Length of the trash-can sequence before the dialog closes (ms). */
const DELETE_ANIMATION_MS = 1350;
const DELETE_ANIMATION_REDUCED_MS = 200;

type Tone = "danger" | "default";

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description?: React.ReactNode;
  /** Extra content under the description (e.g. the file that will be removed). */
  children?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /**
   * "danger": red confirm button and the trash-can tile.
   * "default": brand confirm button, no tile.
   */
  tone?: Tone;
  /** Play the trash-can sequence after confirming (danger only). Default true. */
  animate?: boolean;
  /** Wider card for richer content. */
  wide?: boolean;
  /** Announced to screen readers once the action has succeeded. */
  doneMessage?: string;
  /**
   * Runs the action. While it runs the buttons are locked.
   * Close the dialog (isOpen=false) on success; if the dialog is still open when the
   * returned promise settles, it unlocks again so the user can retry or cancel.
   * A thrown error is shown inside the dialog.
   */
  onConfirm: () => void | Promise<unknown>;
  /** Cancel, Esc or a click on the backdrop. */
  onCancel: () => void;
  /** Called after the dialog has finished animating out. */
  onAfterClose?: () => void;
}

type Phase = "idle" | "working";

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string" && err.message) return err.message;
  return "Something went wrong. Please try again.";
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function TrashIcon({ uid }: { uid: string }) {
  const clipId = `${uid}c`;
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clipId}>
          <rect x="-10" y="-30" width="52" height="40.5" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <g className={s.doc}>
          <path d="M12.5 -1.5h5l3 3v8h-8z" />
          <path d="M14.5 3.5h3.5M14.5 6h3.5" strokeWidth="1.2" />
        </g>
      </g>
      <g className={s.lid}>
        <path d="M5.5 9.5h21" />
        <path d="M12.5 9V7a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 19.5 7v2" />
      </g>
      <g className={s.bd}>
        <path d="M8 10.5l1.3 14.6a2.4 2.4 0 0 0 2.4 2.2h8.6a2.4 2.4 0 0 0 2.4-2.2L24 10.5" />
        <path d="M13.5 15v7.5M18.5 15v7.5" />
      </g>
    </svg>
  );
}

export default function ConfirmDialog(props: ConfirmDialogProps) {
  const { isOpen, onConfirm, onCancel, onAfterClose } = props;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const titleId = `${uid}-t`;
  const descId = `${uid}-d`;

  // Keep what was shown while the dialog animates out (the owner may already have cleared it).
  const [shown, setShown] = useState(props);
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [phase, setPhase] = useState<Phase>("idle");
  const [animDone, setAnimDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState("");
  // Outcome of the last onConfirm call; handled during render so it sees the owner's isOpen
  // from the same batch (the owner usually closes right before its promise resolves).
  const [attempt, setAttempt] = useState(0);
  // Focus starts on the least destructive choice.
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [settled, setSettled] = useState<{ id: number; error?: string } | null>(null);

  if (isOpen && (shown.title !== props.title || shown.description !== props.description || shown.children !== props.children ||
      shown.confirmLabel !== props.confirmLabel || shown.cancelLabel !== props.cancelLabel || shown.tone !== props.tone ||
      shown.wide !== props.wide || shown.animate !== props.animate || shown.doneMessage !== props.doneMessage)) {
    setShown(props);
  }
  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      // Fresh open
      setPhase("idle");
      setAnimDone(false);
      setError(null);
      setLive("");
    } else if (phase === "working" && shown.doneMessage) {
      // Closed by the owner after the action: success.
      setLive(shown.doneMessage);
    }
  }
  if (settled) {
    setSettled(null);
    // Still open after the action finished: the owner kept it (failure) — unlock for retry or cancel.
    if (settled.id === attempt && isOpen && phase === "working") {
      setPhase("idle");
      if (settled.error) setError(settled.error);
    }
  }

  const tone: Tone = shown.tone ?? "danger";
  const playsTrash = tone === "danger" && (shown.animate ?? true);
  const deleting = phase === "working" && playsTrash;
  // Hold the dialog open until the trash sequence has finished, even if the owner closed it already.
  const modalOpen = isOpen || (deleting && !animDone);

  // Mounted from the first open until the close animation has finished.
  const [present, setPresent] = useState(modalOpen);
  if (modalOpen && !present) setPresent(true);

  // Clear the screen-reader message a while after it was announced.
  useEffect(() => {
    if (!live) return;
    const timer = setTimeout(() => setLive(""), 4000);
    return () => clearTimeout(timer);
  }, [live]);

  useEffect(() => {
    if (!deleting) return;
    const timer = setTimeout(() => setAnimDone(true), prefersReducedMotion() ? DELETE_ANIMATION_REDUCED_MS : DELETE_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [deleting]);

  const busy = phase === "working";

  const handleConfirm = () => {
    if (busy) return;
    setError(null);
    setAnimDone(false);
    setPhase("working");
    const id = attempt + 1;
    setAttempt(id);
    let result: unknown;
    try {
      result = onConfirm();
    } catch (err) {
      setPhase("idle");
      setError(errorMessage(err));
      return;
    }
    Promise.resolve(result).then(
      () => setSettled({ id }),
      (err: unknown) => setSettled({ id, error: errorMessage(err) })
    );
  };

  const handleCancel = () => {
    if (busy) return;
    onCancel();
  };

  if (typeof document === "undefined" || (!present && !live)) return null;

  return createPortal(
    <>
      {present && (
      <Modal
        isOpen={modalOpen}
        onClose={handleCancel}
        showCloseButton={false}
        role="alertdialog"
        initialFocusRef={cancelRef}
        ariaLabelledBy={titleId}
        ariaDescribedBy={shown.description ? descId : undefined}
        onExited={() => {
          setPresent(false);
          onAfterClose?.();
        }}
        className={`${s.u436} ${shown.wide ? s.wide : ""} ${deleting ? s.isDel : ""}`}
      >
        {tone === "danger" && (
          <div className={s.ic} aria-hidden="true">
            <TrashIcon uid={uid} />
          </div>
        )}
        <h3 id={titleId} className={s.title}>
          {shown.title}
        </h3>
        {shown.description && (
          <div id={descId} className={s.desc}>
            {shown.description}
          </div>
        )}
        {shown.children && <div className={s.extra}>{shown.children}</div>}
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <div className={s.bs}>
          <button ref={cancelRef} type="button" className={s.no} aria-disabled={busy || undefined} onClick={handleCancel}>
            {shown.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            className={`${s.ok} ${tone === "default" ? s.okPrimary : ""}`}
            aria-disabled={busy || undefined}
            onClick={handleConfirm}
          >
            {shown.confirmLabel ?? "Delete"}
          </button>
        </div>
      </Modal>
      )}
      <p className={s.live} role="status">
        {live}
      </p>
    </>,
    document.body
  );
}
