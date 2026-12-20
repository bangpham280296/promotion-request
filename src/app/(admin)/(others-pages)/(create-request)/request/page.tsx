"use client";

import RequestInputs, { type RequestFieldErrors } from "@/components/form/form-request/request";
import RequestDetailTable from "@/components/form/form-request/requestdetail";
import SubmitEnvelope, { type SubmitResult, type SubmitStatus, type SubmitSummary } from "@/components/form/form-request/SubmitEnvelope";
import envelopeStyles from "@/components/form/form-request/SubmitEnvelope.module.css";
import { useEffect, useRef, useState } from "react";
import useRequest from "@/hooks/useRequest";
import useProfile from "@/hooks/useProfile";
import Protected from "@/components/auth/ProtectPage";
import { toast } from "sonner";
import Button from "@/components/ui/button/Button";
import { useRouter } from "next/navigation";
import { useModal } from "@/hooks/useModal";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import ConfirmDialog from "@/components/ui/confirm/ConfirmDialog";
import { newClientRequestId } from "@/lib/utils/clientRequestId";

/** Header checks shown next to the fields. Dates are "YYYY-MM-DD" strings. */
type HeaderDraft = { promotionname?: string; startdate?: string; enddate?: string };

function validateHeader(req: HeaderDraft): RequestFieldErrors {
    const errors: RequestFieldErrors = {};
    if (!String(req.promotionname ?? "").trim()) errors.promotionname = "Enter a promotion name.";
    if (!req.startdate) errors.startdate = "Select a start date.";
    if (!req.enddate) errors.enddate = "Select an end date.";
    else if (req.startdate && req.enddate < req.startdate) errors.enddate = "End date must be on or after the start date.";
    return errors;
}

const FIELD_IDS: Record<keyof RequestFieldErrors, string> = {
    promotionname: "promotion-name",
    startdate: "start-date",
    enddate: "end-date",
};

const UPLOAD_TIMEOUT_MS = 90_000;

/** Message for a failed submit. Retrying is always safe: the same draft is never created twice. */
function friendlySubmitError(err: unknown): string {
    const e = err as { code?: string; message?: string; name?: string } | null;
    if (e?.code && e.message) return `The request was not saved: ${e.message}. Please try again.`;
    if (e?.name === "TypeError" || /fetch|network|load failed/i.test(e?.message ?? "")) {
        return "Connection problem — we could not confirm the request was saved. Try again: it will not be created twice.";
    }
    return e?.message
        ? `We could not confirm the request was saved (${e.message.replace(/[.\s]+$/, "")}). Try again: it will not be created twice.`
        : "Could not submit the request. Try again: it will not be created twice.";
}

const emptyReq = {
    promotionname: "",
    requester: "",
    department: "",
    startdate: "",
    enddate: "",
};

export default function RequestForm() {
    const { profile } = useProfile();
    const { addRequest } = useRequest();
    const router = useRouter();
    const { isOpen: isSubmitOpen, openModal: openSubmit, closeModal: closeSubmit } = useModal();

    const [loading, setLoading] = useState(false);
    const [submitStatus, setSubmitStatus] = useState("");
    const [sendStatus, setSendStatus] = useState<SubmitStatus>("sending");
    const [sendError, setSendError] = useState("");
    const [submitResult, setSubmitResult] = useState<SubmitResult | null>(null);
    // What the overlay shows: taken when Submit is pressed, so it stays put while the form resets.
    const [submitSummary, setSubmitSummary] = useState<SubmitSummary>({
        promotionname: "", startdate: "", enddate: "", itemCount: 0, fileCount: 0,
    });
    // Synchronous lock: a second click (double click, lag, Enter + click) can't start another submit,
    // even before React re-renders the disabled button. Stays locked after success until the form resets.
    const submitLockRef = useRef(false);
    // One idempotency key per draft: every attempt of this draft creates at most one request in the DB.
    const clientRequestIdRef = useRef<string | null>(null);
    const headerRef = useRef<HTMLDivElement>(null);
    const detailsRef = useRef<HTMLDivElement>(null);
    const [req, setReq] = useState<any>({ ...emptyReq });
    const [details, setDetails] = useState<any[]>([]);
    const [codeRefreshKey, setCodeRefreshKey] = useState(0);
    // Field errors appear after the first submit attempt, then update as the user types.
    const [showErrors, setShowErrors] = useState(false);
    const fieldErrors = showErrors ? validateHeader(req) : {};

    const hasDraft =
        details.length > 0 ||
        !!String(req.promotionname ?? "").trim() ||
        !!req.startdate ||
        !!req.enddate ||
        (req.proposalFiles?.length ?? 0) > 0;
    // Keep focused controls clear of the sticky Submit bar when the browser scrolls them into view.
    useEffect(() => {
        const root = document.documentElement;
        const previous = root.style.scrollPaddingBottom;
        root.style.scrollPaddingBottom = "96px";
        return () => {
            root.style.scrollPaddingBottom = previous;
        };
    }, []);

    // Guard the draft until it is confirmed saved (also while sending and on the error card).
    const leaveGuard = useUnsavedChangesGuard(hasDraft && !(isSubmitOpen && sendStatus === "success"));

    const resetForm = () => {
        setReq({ ...emptyReq });
        setDetails([]);
        setShowErrors(false);
        setCodeRefreshKey((k) => k + 1);
        // New draft: new idempotency key, submit unlocked.
        clientRequestIdRef.current = null;
        submitLockRef.current = false;
    };

    /** Restart the shake animation on a section (Prompt #428: invalid input shakes). */
    const shake = (el: HTMLElement | null) => {
        if (!el) return;
        el.classList.remove(envelopeStyles.shake);
        void el.offsetWidth;
        el.classList.add(envelopeStyles.shake);
    };

    const filesToUpload = (): File[] => req.proposalFiles || (req.proposalFile ? [req.proposalFile] : []);

    const handleSubmit = async () => {
        if (submitLockRef.current) return;

        const headerErrors = validateHeader(req);
        const firstInvalid = (Object.keys(FIELD_IDS) as (keyof RequestFieldErrors)[]).find(
            (key) => headerErrors[key]
        );
        if (firstInvalid) {
            setShowErrors(true);
            shake(headerRef.current);
            const field = document.getElementById(FIELD_IDS[firstInvalid]);
            field?.scrollIntoView({
                behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                block: "center",
            });
            field?.focus({ preventScroll: true });
            toast.error("Please fix the highlighted fields.");
            return;
        }
        if (details.length === 0) {
            shake(detailsRef.current);
            toast.error("Please add at least one item");
            return;
        }

        // Lock before anything async.
        submitLockRef.current = true;
        if (!clientRequestIdRef.current) clientRequestIdRef.current = newClientRequestId();
        let succeeded = false;

        setLoading(true);
        setSendError("");
        setSubmitResult(null);
        setSubmitSummary({
            promotionname: req.promotionname,
            startdate: req.startdate,
            enddate: req.enddate,
            itemCount: details.length,
            fileCount: filesToUpload().length,
        });
        setSendStatus("sending");
        setSubmitStatus("Saving request…");
        openSubmit();

        try {
            // Array order = order shown in the table (user may have reordered it).
            const mappedDetails = details.map((d, index) => ({
                sortorder: index + 1,
                itemcode: d.itemcode,
                itemname: d.itemname,
                description: d.description,
                discount: d.discount ?? null,
                price: d.price ?? null,
                startdate: d.startdate || null,
                enddate: d.enddate || null,
                servicetype: d.servicetype || null,
                notes: d.notes || null,
                itemtype: d.itemtype || null,
                metadata: d.itemtype === "discount" && d.metadata ? d.metadata : undefined,
            }));

            const mappedReq = {
                promotionname: req.promotionname,
                startdate: req.startdate,
                enddate: req.enddate,
                createdate: new Date().toLocaleString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).replace(" ", "T") + "+07:00",
                department: profile.department.id,
                requester: profile.user_id,
                stt: 1,
                // Same key for every attempt of this draft → the database never creates it twice.
                client_request_id: clientRequestIdRef.current,
            };

            const result = await addRequest(mappedReq, mappedDetails);
            if (!result || !result.requestcode) throw new Error("The server did not return the new request code.");

            // A repeat call (an earlier attempt was saved but its answer was lost) returns what was saved.
            // If the form was changed since, say so: those changes were not applied.
            let staleWarning: string | undefined;
            if (result.duplicate) {
                const savedName = result.promotionname ?? req.promotionname;
                const changed =
                    savedName !== req.promotionname ||
                    (result.startdate ?? req.startdate) !== req.startdate ||
                    (result.enddate ?? req.enddate) !== req.enddate ||
                    (typeof result.item_count === "number" && result.item_count !== details.length);
                if (changed) {
                    staleWarning =
                        "Your earlier attempt had already been saved with its original details. Changes made after it were not applied — edit the request in My Requests.";
                    setSubmitSummary((prev) => ({
                        ...prev,
                        promotionname: savedName,
                        startdate: result.startdate ?? prev.startdate,
                        enddate: result.enddate ?? prev.enddate,
                        itemCount: typeof result.item_count === "number" ? result.item_count : prev.itemCount,
                    }));
                }
            }

            // Upload proposals in a single parallel batch (Fail-safe, zero DB race condition)
            const files = filesToUpload();
            let attachedCount = 0;
            let warning: string | undefined;
            if (files.length > 0) {
                setSubmitStatus(`Uploading ${files.length} proposal ${files.length === 1 ? "document" : "documents"}…`);
                try {
                    const uploadData = new FormData();
                    for (const f of files) {
                        uploadData.append("file", f);
                    }
                    uploadData.append("reqid", String(result.reqid));
                    uploadData.append("requestcode", result.requestcode ?? "");
                    if (profile?.department?.deptcode) {
                        uploadData.append("deptcode", profile.department.deptcode);
                    }

                    // Don't keep the user waiting forever: the request already exists.
                    const upRes = await fetch("/api/requests/upload-proposal", {
                        method: "POST",
                        body: uploadData,
                        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
                    });
                    const upJson = await upRes.json();
                    if (upRes.ok && upJson.success) {
                        attachedCount = upJson.data?.uploadedCount ?? files.length;
                    } else {
                        warning = "The proposal documents were not uploaded. You can attach them in My Requests.";
                    }
                } catch (uploadErr) {
                    console.error("Upload proposal error:", uploadErr);
                    warning = "We could not confirm the proposal documents were uploaded. Check them in My Requests and attach them again if needed.";
                }
            }

            // Notify for a repeat result too: the earlier attempt never got this far, so no email went out.
            {
                // Fire-and-forget notification email (non-blocking so user sees success immediately)
                fetch("/api/requests/send-notification", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ reqid: result.reqid }),
                })
                    .then(async (mailRes) => {
                        const mailData = await mailRes.json().catch(() => null);
                        if (!mailRes.ok || !mailData?.success) {
                            toast.warning("Request created, but notification email failed to send.");
                        }
                    })
                    .catch(() => {
                        toast.warning("Request created, but could not connect to email service.");
                    });
            }

            setSubmitResult({
                requestcode: result.requestcode,
                attachedCount,
                alreadyExisted: !!result.duplicate,
                warning: [staleWarning, warning].filter(Boolean).join(" ") || undefined,
            });
            setSendStatus("success");
            succeeded = true;
        } catch (err: unknown) {
            // Nothing was created (the database rolled back) or the answer was lost.
            // Either way the next attempt reuses the same key, so it can't make a second request.
            setSendError(friendlySubmitError(err));
            setSendStatus("error");
        } finally {
            setLoading(false);
            setSubmitStatus("");
            // Locked after success until the form resets; unlocked after any failure (retry is safe).
            if (!succeeded) submitLockRef.current = false;
        }
    };

    const handleCreateNew = () => {
        closeSubmit();
        resetForm();
    };

    const handleViewHistory = () => {
        closeSubmit();
        resetForm(); // submitted already: nothing left to guard
        router.push("/history-request");
    };

    // Failed attempt: back to the form, keeping everything (and the same idempotency key).
    const handleBackToEdit = () => closeSubmit();

    return (
        <Protected>
            <div className="space-y-6">
                <div ref={headerRef}>
                    <RequestInputs value={req} onChange={setReq} refreshTrigger={codeRefreshKey} errors={fieldErrors} />
                </div>
                <div ref={detailsRef}>
                    <RequestDetailTable value={details} onChange={setDetails} />
                </div>

                {/* Submit bar stays at the bottom of the screen while the form scrolls */}
                <div className="sticky bottom-0 z-20 -mx-4 -mb-4 md:-mx-6 md:-mb-6 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur-sm md:px-6 dark:border-gray-800 dark:bg-gray-900/95">
                    <div className="flex items-center justify-end gap-4">
                        <p className="min-w-0 truncate text-sm text-gray-500 dark:text-gray-400">
                            <span aria-live="polite">{details.length} item{details.length !== 1 ? "s" : ""}</span>
                            {req.promotionname ? ` · ${req.promotionname}` : ""}
                        </p>
                        <Button onClick={handleSubmit} disabled={loading || isSubmitOpen} className="shrink-0">
                            {loading ? (submitStatus || "Submitting…") : "Submit request"}
                        </Button>
                    </div>
                </div>
            </div>

            <SubmitEnvelope
                isOpen={isSubmitOpen}
                status={sendStatus}
                statusText={submitStatus}
                errorMessage={sendError}
                summary={submitSummary}
                result={submitResult}
                onRetry={handleSubmit}
                onBackToEdit={handleBackToEdit}
                onCreateNew={handleCreateNew}
                onViewHistory={handleViewHistory}
            />

            <ConfirmDialog
                isOpen={leaveGuard.pendingHref !== null}
                animate={false}
                title="Leave this page?"
                description="The request you are creating has not been submitted and will be lost."
                confirmLabel="Leave"
                cancelLabel="Stay"
                onConfirm={leaveGuard.confirmLeave}
                onCancel={leaveGuard.cancelLeave}
            />
        </Protected>
    );
}