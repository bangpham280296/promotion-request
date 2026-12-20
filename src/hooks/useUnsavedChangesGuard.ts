"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * While `active` is true, asks before the user leaves the page:
 * - reload, closing the tab or typing a new address (browser's own prompt);
 * - clicking an in-app link such as the sidebar: the click is held and `pendingHref` is set,
 *   so the page can show its own confirmation; `confirmLeave` replays the link's click,
 *   `cancelLeave` drops it.
 * Programmatic navigation (router.push) is not intercepted.
 */
export function useUnsavedChangesGuard(active: boolean) {
    const router = useRouter();
    const activeRef = useRef(active);
    const activeFlagRef = useRef(active); // latest value of `active`, independent of the temporary bypass
    const [pendingHref, setPendingHref] = useState<string | null>(null);
    // The link that was held, so leaving can replay its own click (Link options, sidebar close, ...).
    const pendingAnchorRef = useRef<HTMLAnchorElement | null>(null);

    useEffect(() => {
        activeRef.current = active;
        activeFlagRef.current = active;
    }, [active]);

    useEffect(() => {
        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            if (!activeRef.current) return;
            event.preventDefault();
            // Required by some browsers to show the prompt.
            event.returnValue = "";
        };

        // Capture phase on document runs before Next.js Link's own click handler.
        const handleClick = (event: MouseEvent) => {
            if (!activeRef.current || event.defaultPrevented || event.button !== 0) return;
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // new tab/window
            const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
            const url = new URL(anchor.href, window.location.href);
            if (url.origin !== window.location.origin) return;
            if (url.pathname === window.location.pathname && url.search === window.location.search) return;
            // Hold the navigation and let the page ask.
            event.preventDefault();
            event.stopPropagation();
            pendingAnchorRef.current = anchor;
            setPendingHref(url.pathname + url.search + url.hash);
        };

        window.addEventListener("beforeunload", handleBeforeUnload);
        document.addEventListener("click", handleClick, true);
        return () => {
            window.removeEventListener("beforeunload", handleBeforeUnload);
            document.removeEventListener("click", handleClick, true);
        };
    }, []);

    const confirmLeave = useCallback(() => {
        if (!pendingHref) return;
        const anchor = pendingAnchorRef.current;
        pendingAnchorRef.current = null;
        setPendingHref(null);
        activeRef.current = false; // let this navigation through
        if (anchor && anchor.isConnected) anchor.click();
        else router.push(pendingHref);
        // If the page is still here afterwards, keep guarding.
        setTimeout(() => {
            activeRef.current = activeFlagRef.current;
        }, 0);
    }, [pendingHref, router]);

    const cancelLeave = useCallback(() => {
        pendingAnchorRef.current = null;
        setPendingHref(null);
    }, []);

    return { pendingHref, confirmLeave, cancelLeave };
}
