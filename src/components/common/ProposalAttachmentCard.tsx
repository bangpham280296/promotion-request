"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import PdfPreviewModal from "./PdfPreviewModal";

export interface ProposalItem {
  fileId: string;
  fileName: string;
  url?: string | null;
  size?: number;
  uploadedAt?: string;
}

export interface ProposalAttachmentCardProps {
  reqid?: number;
  requestCode?: string;
  deptCode?: string;
  proposals?: ProposalItem[];
  fileId?: string | null;
  fileName?: string | null;
  url?: string | null;
  canEdit?: boolean;
  onUpdate?: (proposals: ProposalItem[]) => void;
  className?: string;
}

export default function ProposalAttachmentCard({
  reqid,
  requestCode,
  deptCode,
  proposals: initialProposals,
  fileId,
  fileName,
  url,
  canEdit = true,
  onUpdate,
  className = "",
}: ProposalAttachmentCardProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [replacingFileId, setReplacingFileId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<ProposalItem | null>(null);
  const [mounted, setMounted] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<ProposalItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Initialize proposals list from either proposals array or legacy single file
  const normalizeProposals = (): ProposalItem[] => {
    if (Array.isArray(initialProposals) && initialProposals.length > 0) {
      return initialProposals;
    }
    if (fileId) {
      return [
        {
          fileId,
          fileName: fileName || "Proposal.pdf",
          url: url || null,
        },
      ];
    }
    return [];
  };

  const fileList = normalizeProposals();
  const fileCount = fileList.length;
  const isMaxReached = fileCount >= 10;

  // Upload one or multiple files
  const handleUploadFiles = async (
    e: React.ChangeEvent<HTMLInputElement>,
    replaceTargetId?: string
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (replaceTargetId) {
      // Single file replacement
      const file = files[0];
      if (!validateFile(file)) return;

      try {
        setReplacingFileId(replaceTargetId);
        await uploadSingleFile(file, replaceTargetId);
      } finally {
        setReplacingFileId(null);
        e.target.value = "";
      }
    } else {
      // Adding new files (check 10 limit)
      const allowedCount = 10 - fileCount;
      if (files.length > allowedCount) {
        toast.warning(
          `You can only add up to ${allowedCount} more document(s). Limit is 10.`
        );
      }

      const filesToUpload = Array.from(files).slice(0, allowedCount);
      for (const f of filesToUpload) {
        if (!validateFile(f)) return;
      }

      try {
        setIsUploading(true);
        let updatedList = [...fileList];
        for (let i = 0; i < filesToUpload.length; i++) {
          const f = filesToUpload[i];
          const result = await uploadSingleFile(f);
          if (result) {
            updatedList = result;
          }
        }
        toast.success(
          `Uploaded ${filesToUpload.length} proposal document(s) successfully!`
        );
      } catch (err: any) {
        console.error("Batch upload error:", err);
      } finally {
        setIsUploading(false);
        e.target.value = "";
      }
    }
  };

  const validateFile = (file: File): boolean => {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error(`"${file.name}" is not a PDF. Only .pdf files are accepted.`);
      return false;
    }
    if (file.size > 25 * 1024 * 1024) {
      toast.error(`"${file.name}" exceeds the 25MB limit.`);
      return false;
    }
    return true;
  };

  const uploadSingleFile = async (
    file: File,
    replaceId?: string
  ): Promise<ProposalItem[] | null> => {
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (reqid) formData.append("reqid", String(reqid));
      if (requestCode) formData.append("requestcode", requestCode);
      if (deptCode) formData.append("deptcode", deptCode);
      if (replaceId) formData.append("replaceFileId", replaceId);

      const res = await fetch("/api/requests/upload-proposal", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to upload file");
      }

      const newProposals: ProposalItem[] = json.data.proposals || [
        {
          fileId: json.data.fileId,
          fileName: json.data.fileName,
          url: json.data.webViewLink,
          size: file.size,
          uploadedAt: new Date().toISOString(),
        },
      ];

      if (onUpdate) {
        onUpdate(newProposals);
      }
      return newProposals;
    } catch (err: any) {
      toast.error(err.message || "Error uploading file");
      return null;
    }
  };

  const executeDeleteFile = async () => {
    if (!fileToDelete || !reqid) return;

    try {
      setIsDeleting(true);
      const res = await fetch(
        `/api/requests/upload-proposal?reqid=${reqid}&fileId=${fileToDelete.fileId}`,
        {
          method: "DELETE",
        }
      );
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to remove proposal file");
      }

      toast.success(`Proposal document "${fileToDelete.fileName}" was removed successfully!`);
      if (onUpdate) {
        onUpdate(json.data.proposals || []);
      }
      setFileToDelete(null);
    } catch (err: any) {
      console.error("Delete error:", err);
      toast.error(err.message || "Error removing proposal document");
    } finally {
      setIsDeleting(false);
    }
  };

  const formatFileSize = (bytes?: number) => {
    if (!bytes) return "";
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <>
      <div
        className={`rounded-2xl border border-gray-100 dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.03] p-4 flex flex-col justify-between ${className}`}
      >
        {/* Header toolbar */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Paperclip className="w-4 h-4 text-brand-500" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-700 dark:text-gray-300">
              Proposal Documents
            </h4>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${
                fileCount > 0
                  ? "bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400 border border-green-200 dark:border-green-800"
                  : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
              }`}
            >
              {fileCount}/10 attached
            </span>
          </div>

          {/* Add file button — ONLY when canEdit is true and slots available */}
          {canEdit && !isMaxReached && (
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/40 border border-brand-200 dark:border-brand-800 rounded-lg cursor-pointer transition-colors shadow-sm">
              <input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                className="hidden"
                onChange={(e) => handleUploadFiles(e)}
                disabled={isUploading}
              />
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{isUploading ? "Uploading..." : "Add Proposal"}</span>
            </label>
          )}
        </div>

        {/* File List */}
        {fileCount > 0 ? (
          <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
            {fileList.map((item, idx) => (
              <div
                key={item.fileId || idx}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-white/[0.06] shadow-sm hover:border-brand-200 dark:hover:border-brand-800 transition-colors"
              >
                {/* File info */}
                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                  <div className="p-2 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 rounded-lg shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="truncate">
                    <p
                      className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate"
                      title={item.fileName}
                    >
                      {item.fileName}
                    </p>
                    {item.size ? (
                      <p className="text-[10px] text-gray-400">
                        {formatFileSize(item.size)}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Preview button */}
                  <button
                    type="button"
                    onClick={() => setPreviewFile(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/40 rounded-lg transition-colors border border-brand-200 dark:border-brand-800"
                    title="Preview document"
                  >
                    <Eye className="w-3 h-3" />
                    <span className="hidden sm:inline">Preview</span>
                  </button>

                  {/* Download */}
                  <a
                    href={`/api/requests/download-proposal/${item.fileId}`}
                    download={item.fileName}
                    className="p-1.5 text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors border border-gray-200 dark:border-gray-700"
                    title="Download file"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>

                  {/* Change file (ONLY in Edit mode) */}
                  {canEdit && (
                    <label
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors border border-gray-200 dark:border-gray-700 cursor-pointer"
                      title="Replace this file"
                    >
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        className="hidden"
                        onChange={(e) => handleUploadFiles(e, item.fileId)}
                        disabled={replacingFileId === item.fileId}
                      />
                      {replacingFileId === item.fileId ? (
                        <Loader2 className="w-3 h-3 animate-spin text-brand-500" />
                      ) : (
                        <Upload className="w-3 h-3" />
                      )}
                      <span className="hidden sm:inline">
                        {replacingFileId === item.fileId ? "..." : "Change"}
                      </span>
                    </label>
                  )}

                  {/* Remove file (ONLY in Edit mode) */}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setFileToDelete(item)}
                      disabled={isDeleting && fileToDelete?.fileId === item.fileId}
                      className="p-1.5 text-gray-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                      title="Remove document (keeps Drive archive)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : canEdit ? (
          /* Empty state when canEdit is true */
          <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-gray-200 dark:border-gray-700 hover:border-brand-500 dark:hover:border-brand-400 rounded-xl cursor-pointer bg-white dark:bg-gray-900/60 transition-all group">
            <input
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => handleUploadFiles(e)}
              disabled={isUploading}
            />
            {isUploading ? (
              <Loader2 className="w-6 h-6 animate-spin text-brand-500 mb-1" />
            ) : (
              <Paperclip className="w-6 h-6 text-gray-400 group-hover:text-brand-500 transition-colors mb-1" />
            )}
            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 group-hover:text-brand-600">
              {isUploading
                ? "Uploading documents..."
                : "Attach Proposal Documents (Up to 10 .pdf files, max 25MB each)"}
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">
              Click to browse or drop PDF files here
            </p>
          </label>
        ) : (
          /* Empty state when canEdit is false (Read-only view) */
          <p className="text-xs text-gray-400 dark:text-gray-500 italic py-2">
            No proposal documents attached to this request.
          </p>
        )}
      </div>

      {/* PDF In-App Preview Modal */}
      {previewFile && (
        <PdfPreviewModal
          isOpen={!!previewFile}
          onClose={() => setPreviewFile(null)}
          fileId={previewFile.fileId}
          fileName={previewFile.fileName}
        />
      )}

      {/* Enterprise Confirmation Dialog for File Deletion */}
      {fileToDelete && mounted && createPortal(
        <div className="fixed inset-0 z-[100001] flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => {
              if (!isDeleting) setFileToDelete(null);
            }}
          />

          {/* Dialog Card */}
          <div className="relative bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 dark:border-white/[0.08] z-10 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400 rounded-2xl shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Remove Proposal Document
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Are you sure you want to remove this proposal document from this request?
                </p>

                {/* Target File Preview */}
                <div className="mt-3 p-3 bg-gray-50 dark:bg-white/[0.04] rounded-xl border border-gray-100 dark:border-white/[0.06] flex items-center gap-2.5">
                  <div className="p-1.5 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 rounded-lg shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate"
                      title={fileToDelete.fileName}
                    >
                      {fileToDelete.fileName}
                    </p>
                    {fileToDelete.size ? (
                      <p className="text-[10px] text-gray-400">
                        {formatFileSize(fileToDelete.size)}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Compliance Audit Trail Note */}
                <div className="mt-3 flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-2.5 rounded-lg border border-amber-200/60 dark:border-amber-800/40">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    <strong>Compliance Note:</strong> The file will remain safely archived on Google Drive for enterprise audit purposes.
                  </span>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setFileToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeDeleteFile}
                disabled={isDeleting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 active:bg-red-800 rounded-xl transition-colors shadow-sm disabled:opacity-50"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Removing...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Document</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
