// Lucian UX/UI Prompt #428 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#428
"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { toast } from "sonner";
import s from "./SubmitEnvelope.module.css";

/** Timeline after the server confirmed (ms), from Prompt #428: fold → fly → submitted. */
const MIN_CARD_MS = 450; // the card stays visible at least this long before folding
const FLY_AFTER_FOLD_MS = 1450;
const SENT_AFTER_FOLD_MS = 2100;

export type SubmitStatus = "sending" | "success" | "error";

export interface SubmitSummary {
    promotionname: string;
    startdate: string;
    enddate: string;
    itemCount: number;
    fileCount: number;
}

export interface SubmitResult {
    requestcode: string;
    attachedCount: number;
    /** The server already had this request (an earlier attempt went through). */
    alreadyExisted?: boolean;
    /** Shown when the request was created but something after it failed (e.g. upload). */
    warning?: string;
}

interface Props {
    isOpen: boolean;
    status: SubmitStatus;
    /** What is happening right now, e.g. "Saving request…". */
    statusText: string;
    errorMessage?: string;
    summary: SubmitSummary;
    result: SubmitResult | null;
    onRetry: () => void;
    onBackToEdit: () => void;
    onCreateNew: () => void;
    onViewHistory: () => void;
}

type Stage = "card" | "fold" | "fly" | "sent";

function prefersReducedMotion() {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function SubmitEnvelope({
    isOpen,
    status,
    statusText,
    errorMessage,
    summary,
    result,
    onRetry,
    onBackToEdit,
    onCreateNew,
    onViewHistory,
}: Props) {
    const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
    const cardRef = useRef<HTMLDivElement>(null);
    const createNewRef = useRef<HTMLButtonElement>(null);
    const retryRef = useRef<HTMLButtonElement>(null);
    const headingRef = useRef<HTMLParagraphElement>(null);
    const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [stage, setStage] = useState<Stage>("card");
    const [lockedSize, setLockedSize] = useState<{ width: number; height: number } | null>(null);
    // When the current attempt started (the card stays at least MIN_CARD_MS before folding).
    const startedAtRef = useRef(0);
    const [shakeKey, setShakeKey] = useState(0);
    const [copied, setCopied] = useState(false);

    // Reset on every open.
    const [prevOpen, setPrevOpen] = useState(false);
    if (isOpen !== prevOpen) {
        setPrevOpen(isOpen);
        if (isOpen) {
            setStage("card");
            setLockedSize(null);
            setCopied(false);
        }
    }
    // A failed attempt shakes the card (as invalid input does in the original).
    const [prevStatus, setPrevStatus] = useState(status);
    if (status !== prevStatus) {
        setPrevStatus(status);
        if (status === "error") setShakeKey((k) => k + 1);
        if (status === "sending") setStage("card");
    }

    useEffect(() => {
        if (isOpen && status === "sending") startedAtRef.current = Date.now();
    }, [isOpen, status]);

    // Only once the server has confirmed: fold, then fly, then show "Submitted".
    useEffect(() => {
        if (!isOpen || status !== "success" || stage !== "card") return;
        const rm = prefersReducedMotion();
        const wait = rm ? 0 : Math.max(0, MIN_CARD_MS - (Date.now() - startedAtRef.current));
        const timers: ReturnType<typeof setTimeout>[] = [];
        timers.push(
            setTimeout(() => {
                const card = cardRef.current;
                // Pin the current size so width/height can transition down to the envelope.
                if (card) setLockedSize({ width: card.offsetWidth, height: card.offsetHeight });
                requestAnimationFrame(() => requestAnimationFrame(() => setStage("fold")));
            }, wait)
        );
        return () => timers.forEach(clearTimeout);
    }, [isOpen, status, stage]);

    useEffect(() => {
        if (stage !== "fold" && stage !== "fly") return;
        const rm = prefersReducedMotion();
        const next: Stage = stage === "fold" ? "fly" : "sent";
        const delay = stage === "fold" ? FLY_AFTER_FOLD_MS : SENT_AFTER_FOLD_MS - FLY_AFTER_FOLD_MS;
        const timer = setTimeout(() => setStage(next), rm ? 0 : delay);
        return () => clearTimeout(timer);
    }, [stage]);

    // Move focus to the next useful control.
    useEffect(() => {
        if (stage === "sent") createNewRef.current?.focus({ preventScroll: true });
    }, [stage]);
    useEffect(() => {
        if (isOpen && status === "error") retryRef.current?.focus({ preventScroll: true });
        // "Try again" unmounts the focused button: keep focus in the dialog.
        if (isOpen && status === "sending" && (!document.activeElement || document.activeElement === document.body)) {
            headingRef.current?.focus({ preventScroll: true });
        }
    }, [isOpen, status]);
    useEffect(() => () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    }, []);

    const handleClose = () => {
        // Nothing can be cancelled while sending or while the envelope animates.
        if (status === "sending") return;
        if (status === "error") onBackToEdit();
        else if (stage === "sent") onCreateNew();
    };

    const handleCopy = async () => {
        if (!result?.requestcode) return;
        try {
            await navigator.clipboard.writeText(result.requestcode);
            setCopied(true);
            toast.success("Copied to clipboard!");
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
            copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
        } catch {
            toast.error("Could not copy. Select the code and copy it manually.");
        }
    };

    const sending = status === "sending";
    const folded = stage !== "card";
    const cardClass = [
        s.cd,
        folded ? s.isFold : "",
        stage === "fly" || stage === "sent" ? s.isFly : "",
    ].join(" ");

    return (
        <Modal
            isOpen={isOpen}
            onClose={handleClose}
            showCloseButton={false}
            ariaLabelledBy={stage === "sent" ? `${uid}-ok` : `${uid}-hd`}
            className={`${s.u428} ${stage === "sent" ? s.isSent : ""}`}
        >
            <div
                key={shakeKey}
                ref={cardRef}
                className={`${cardClass} ${status === "error" && shakeKey > 0 ? s.isBad : ""}`}
                style={lockedSize ? { width: lockedSize.width, height: lockedSize.height } : undefined}
                aria-hidden={stage === "sent" || undefined}
            >
                <div className={s.fm} inert={folded}>
                    <p id={`${uid}-hd`} ref={headingRef} tabIndex={-1} className={s.hd}>
                        {status === "error" ? "Request not submitted" : "Submitting request"}
                    </p>
                    <div className={s.f}>
                        <span className={s.lb}>Promotion name</span>
                        <div className={`${s.in} ${s.inName}`} title={summary.promotionname}>
                            {summary.promotionname}
                        </div>
                    </div>
                    <div className={s.r2}>
                        <div className={s.f}>
                            <span className={s.lb}>Start date</span>
                            <div className={s.in}>{summary.startdate}</div>
                        </div>
                        <div className={s.f}>
                            <span className={s.lb}>End date</span>
                            <div className={s.in}>{summary.enddate}</div>
                        </div>
                    </div>
                    <div className={s.r2}>
                        <div className={s.f}>
                            <span className={s.lb}>Items</span>
                            <div className={s.in}>{summary.itemCount}</div>
                        </div>
                        <div className={s.f}>
                            <span className={s.lb}>Documents</span>
                            <div className={s.in}>{summary.fileCount}</div>
                        </div>
                    </div>

                    {status === "error" ? (
                        <>
                            <button ref={retryRef} type="button" className={s.go} onClick={onRetry}>
                                Try again
                            </button>
                            <p className={s.er} role="alert">
                                {errorMessage || "Something went wrong. Please try again."}
                            </p>
                            <button type="button" className={s.again} onClick={onBackToEdit}>
                                Back to edit
                            </button>
                        </>
                    ) : (
                        <>
                            <button
                                type="button"
                                className={s.go}
                                aria-busy={sending || status === "success" || undefined}
                                aria-label={sending ? statusText || "Sending…" : "Submitted"}
                                aria-disabled="true"
                                tabIndex={-1}
                            >
                                Submit
                            </button>
                            <p className={s.st} role="status">
                                {sending ? statusText : ""}
                            </p>
                        </>
                    )}
                </div>

                <div className={s.env} aria-hidden="true">
                    <svg className={s.bk} viewBox="0 0 132 90" preserveAspectRatio="none">
                        <path d="M0 0 60 48 0 90z" fill="#F7E6C8" />
                        <path d="M132 0 72 48 132 90z" fill="#F7E6C8" />
                        <path d="M0 90 66 42 132 90z" fill="#FBEDD5" />
                        <path d="M0 90 66 42 132 90" fill="none" stroke="#E2C595" strokeWidth="1" />
                    </svg>
                    <div className={s.flap}>
                        <svg viewBox="0 0 132 56" preserveAspectRatio="none">
                            <path d="M0 0 66 54 132 0z" fill="#F1D9AE" />
                            <path d="M0 0 66 54 132 0" fill="none" stroke="#DDBB84" strokeWidth="1" />
                        </svg>
                    </div>
                    <svg className={s.seal} viewBox="0 0 20 20">
                        <circle cx="10" cy="10" r="9" fill="#E5484D" />
                        <path
                            d="M10 14.2c-2.7-1.7-4-3-4-4.5 0-1 .8-1.8 1.8-1.8.9 0 1.7.5 2.2 1.3.5-.8 1.3-1.3 2.2-1.3 1 0 1.8.8 1.8 1.8 0 1.5-1.3 2.8-4 4.5z"
                            fill="#fff"
                        />
                    </svg>
                </div>
            </div>

            {/* Announced once the result is shown (a region filled while hidden is often not read). */}
            <p className={s.live} role="status">
                {stage === "sent" && result ? `Request submitted. Request code ${result.requestcode}.` : ""}
            </p>
            <div className={s.ok} inert={stage !== "sent"}>
                <svg className={s.ck} viewBox="0 0 52 52" aria-hidden="true">
                    <circle cx="26" cy="26" r="24" />
                    <path d="m16.5 26.5 6.5 6.5 12.5-14" />
                </svg>
                <b id={`${uid}-ok`} className={s.okTitle}>
                    Request submitted
                </b>
                {result && (
                    <>
                        {result.requestcode && (
                            <span className={s.code}>
                                {result.requestcode}
                                <button type="button" className={s.copy} onClick={handleCopy} aria-label={`Copy request code ${result.requestcode}`}>
                                    {copied ? "Copied!" : "Copy"}
                                </button>
                            </span>
                        )}
                        <p className={s.note}>
                            {summary.promotionname}
                            {result.attachedCount > 0
                                ? ` · ${result.attachedCount} proposal ${result.attachedCount === 1 ? "document" : "documents"} attached`
                                : ""}
                        </p>
                        {result.alreadyExisted && (
                            <p className={s.note}>This request had already been saved, so no duplicate was created.</p>
                        )}
                        {result.warning && <p className={s.warn}>{result.warning}</p>}
                    </>
                )}
                <div className={s.acts}>
                    <button ref={createNewRef} type="button" className={s.again} onClick={onCreateNew}>
                        Create new
                    </button>
                    <button type="button" className={`${s.again} ${s.primary}`} onClick={onViewHistory}>
                        View my requests
                    </button>
                </div>
            </div>
        </Modal>
    );
}
