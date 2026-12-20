"use client";
import React, { useRef, useEffect } from "react";
import { useModalTransition } from "./useModalTransition";

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
  showCloseButton?: boolean; // New prop to control close button visibility
  isFullscreen?: boolean; // Default to false for backwards compatibility
  /** Dialog role; use "alertdialog" for confirmations. */
  role?: "dialog" | "alertdialog";
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  /** Called after the close animation has finished and the dialog is gone. */
  onExited?: () => void;
  /** Element to focus when the dialog opens (default: the dialog itself). */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
}

// Open modals, oldest first. Only the top one reacts to Escape and traps Tab,
// so a modal opened over another (e.g. Edit item over a request) closes alone.
const openModals: symbol[] = [];

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]",
]
  .map((selector) => `${selector}:not([tabindex="-1"])`)
  .join(", ");

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  children,
  className,
  showCloseButton = true, // Default to true for backwards compatibility
  isFullscreen = false,
  role = "dialog",
  ariaLabelledBy,
  ariaDescribedBy,
  onExited,
  initialFocusRef,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  // Stays mounted while the close animation plays.
  const { rendered, closing, overlayClass, backdropClass, panelClass } = useModalTransition(isOpen, onExited);
  const initialFocusRefRef = useRef(initialFocusRef);
  useEffect(() => {
    initialFocusRefRef.current = initialFocusRef;
  }, [initialFocusRef]);
  // Latest onClose without re-running the open/close effect on every parent render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const id = Symbol("modal");
    openModals.push(id);
    const isTop = () => openModals[openModals.length - 1] === id;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";

    // Move focus into the dialog unless something inside already has it.
    const frame = requestAnimationFrame(() => {
      const root = modalRef.current;
      if (!root || root.contains(document.activeElement)) return;
      const preferred = initialFocusRefRef.current?.current;
      (preferred && root.contains(preferred) ? preferred : root).focus({ preventScroll: true });
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTop()) return;
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      // Keep keyboard focus inside the dialog.
      const root = modalRef.current;
      if (!root) return;
      const focusables = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0
      );
      const active = document.activeElement;
      const focusOnNothing = !active || active === document.body;
      // Focus sits in another overlay (a custom dialog or a portaled confirm): leave Tab alone.
      if (!focusOnNothing && !root.contains(active)) return;
      if (focusables.length === 0) {
        event.preventDefault();
        root.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (focusOnNothing) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === root)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      const index = openModals.indexOf(id);
      if (index !== -1) openModals.splice(index, 1);
      if (openModals.length === 0) document.body.style.overflow = "unset";
      // Give focus back to the control that opened the dialog, once this render has settled.
      // Skip it if it was removed or sits in a dialog that is closing too; then use the
      // dialog underneath, if any.
      requestAnimationFrame(() => {
        if (previouslyFocused && previouslyFocused.isConnected && !previouslyFocused.closest("[inert]")) {
          previouslyFocused.focus({ preventScroll: true });
          return;
        }
        const dialogs = Array.from(
          document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]')
        ).filter((el) => !el.closest("[inert]"));
        dialogs[dialogs.length - 1]?.focus({ preventScroll: true });
      });
    };
  }, [isOpen]);

  if (!rendered) return null;

  const contentClasses = isFullscreen
    ? "w-full h-full"
    : "relative w-full rounded-3xl bg-white  dark:bg-gray-900";

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center overflow-y-auto modal z-99999 ${overlayClass}`}
      inert={closing}
    >
      {!isFullscreen && (
        <div
          className={`fixed inset-0 h-full w-full bg-gray-400/50 backdrop-blur-[32px] ${backdropClass}`}
          onClick={onClose}
        ></div>
      )}
      <div
        ref={modalRef}
        role={role}
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        tabIndex={-1}
        className={`${contentClasses}  ${className} ${isFullscreen ? backdropClass : panelClass} focus:outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        {showCloseButton && (
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute right-3 top-3 z-999 flex h-9.5 w-9.5 items-center justify-center rounded-full bg-gray-100 text-gray-400 transition-colors hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white sm:right-6 sm:top-6 sm:h-11 sm:w-11"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M6.04289 16.5413C5.65237 16.9318 5.65237 17.565 6.04289 17.9555C6.43342 18.346 7.06658 18.346 7.45711 17.9555L11.9987 13.4139L16.5408 17.956C16.9313 18.3466 17.5645 18.3466 17.955 17.956C18.3455 17.5655 18.3455 16.9323 17.955 16.5418L13.4129 11.9997L17.955 7.4576C18.3455 7.06707 18.3455 6.43391 17.955 6.04338C17.5645 5.65286 16.9313 5.65286 16.5408 6.04338L11.9987 10.5855L7.45711 6.0439C7.06658 5.65338 6.43342 5.65338 6.04289 6.0439C5.65237 6.43442 5.65237 7.06759 6.04289 7.45811L10.5845 11.9997L6.04289 16.5413Z"
                fill="currentColor"
              />
            </svg>
          </button>
        )}
        <div className="flex flex-col flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
};
