"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/ui/modal";
import { Download, ExternalLink, FileText, Loader2, Maximize2, Minimize2, X } from "lucide-react";

interface PdfPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  fileId?: string | null;
  fileName?: string | null;
}

export default function PdfPreviewModal({
  isOpen,
  onClose,
  fileId,
  fileName,
}: PdfPreviewModalProps) {
  const [loading, setLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
    }
  }, [isOpen, fileId]);

  if (!isOpen || !fileId || !mounted) return null;

  const pdfUrl = `/api/requests/download-proposal/${fileId}`;
  const displayName = fileName || "Proposal_Document.pdf";

  // Use Portal so the preview modal renders at root document.body level,
  // preventing any stacking context or layout breakage from parent modals
  return createPortal(
    <div className="relative z-[100000]">
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        isFullscreen={isFullscreen}
        showCloseButton={false}
        className={`${
          isFullscreen
            ? "w-full h-full rounded-none"
            : "max-w-5xl max-h-[90vh] w-full"
        } flex flex-col p-0 overflow-hidden shadow-2xl transition-all duration-200`}
      >
        {/* Header matching template's design language */}
        <div className="flex-shrink-0 px-6 lg:px-8 pt-5 pb-4 border-b border-gray-100 dark:border-white/[0.07] bg-white dark:bg-gray-900">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 overflow-hidden pr-2">
              <div className="p-2.5 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 rounded-xl shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="truncate">
                <span className="text-[11px] font-semibold uppercase tracking-widest text-brand-500 dark:text-brand-400">
                  PROPOSAL DOCUMENT
                </span>
                <h3
                  className="text-base font-medium text-gray-800 dark:text-white/90 truncate mt-0.5"
                  title={displayName}
                >
                  {displayName}
                </h3>
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Open in new tab */}
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:text-brand-600 dark:hover:text-brand-400 bg-gray-50 dark:bg-white/[0.04] hover:bg-gray-100 dark:hover:bg-white/[0.08] border border-gray-200 dark:border-white/[0.1] rounded-lg transition-colors"
                title="Open full view in a new browser tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New tab</span>
              </a>

              {/* Direct download */}
              <a
                href={pdfUrl}
                download={displayName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-brand-500 hover:bg-brand-600 rounded-lg transition-colors shadow-sm"
                title="Download file to computer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </a>

              {/* Fullscreen toggle */}
              <button
                type="button"
                onClick={() => setIsFullscreen((prev) => !prev)}
                className="p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors"
                title={isFullscreen ? "Restore window" : "Maximize view"}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>

              {/* Close Button */}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-gray-400 hover:text-gray-700 dark:text-gray-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/[0.06] rounded-lg transition-colors ml-1"
                title="Close preview (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Body: Embedded PDF Stream with guaranteed absolute stretch */}
        <div className="relative flex-1 bg-gray-100 dark:bg-gray-950 w-full min-h-[60vh] sm:min-h-[70vh] overflow-hidden">
          {loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm z-10">
              <Loader2 className="w-8 h-8 text-brand-500 animate-spin" />
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                Loading PDF document from Drive Shield...
              </p>
            </div>
          )}

          <iframe
            src={`${pdfUrl}#toolbar=1&navpanes=0`}
            className="absolute inset-0 w-full h-full border-none"
            title={`Preview of ${displayName}`}
            onLoad={() => setLoading(false)}
          />
        </div>
      </Modal>
    </div>,
    document.body
  );
}
