import { google } from "googleapis";
import fs from "fs";
import path from "path";

export interface UploadProposalResult {
  fileId: string;
  fileName: string;
  webViewLink?: string;
  webContentLink?: string;
}

/**
 * Uploads a proposal file to Google Drive via the deployed Webhook
 */
export async function uploadProposalFile(
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string = "application/pdf",
  deptCode?: string
): Promise<UploadProposalResult> {
  const webhookUrl = process.env.GOOGLE_DRIVE_WEBHOOK_URL;

  if (!webhookUrl) {
    throw new Error("GOOGLE_DRIVE_WEBHOOK_URL is not configured in .env.local");
  }

  const base64 = fileBuffer.toString("base64");
  const currentYear = new Date().getFullYear();

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      base64,
      fileName,
      mimeType,
      year: currentYear,
      deptCode: deptCode ? deptCode.toUpperCase().trim() : "GENERAL",
    }),
    redirect: "follow",
  });

  if (!response.ok) {
    throw new Error(`Google Drive Webhook HTTP error: ${response.status} ${response.statusText}`);
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(result.message || "Failed to upload file to Google Drive via Webhook");
  }

  return {
    fileId: result.fileId,
    fileName: result.fileName || fileName,
    webViewLink: result.webViewLink,
    webContentLink: `https://drive.google.com/uc?export=download&id=${result.fileId}`,
  };
}

/**
 * Streams a proposal file from Google Drive for secure inline preview/download
 */
export async function getProposalFileStream(fileId: string) {
  // Method 1: Try Service Account if key file is available
  try {
    const keyPath = process.env.GOOGLE_DRIVE_KEY_PATH || "./google-drive-key.json";
    const resolvedPath = path.isAbsolute(keyPath)
      ? keyPath
      : path.join(process.cwd(), keyPath);

    if (fs.existsSync(resolvedPath)) {
      const auth = new google.auth.GoogleAuth({
        keyFile: resolvedPath,
        scopes: ["https://www.googleapis.com/auth/drive.readonly"],
      });
      const drive = google.drive({ version: "v3", auth });

      const [metadata, fileStream] = await Promise.all([
        drive.files.get({ fileId, fields: "id, name, mimeType, size" }),
        drive.files.get({ fileId, alt: "media" }, { responseType: "stream" }),
      ]);

      return {
        name: metadata.data.name || "proposal.pdf",
        mimeType: metadata.data.mimeType || "application/pdf",
        stream: fileStream.data,
      };
    }
  } catch (saErr) {
    console.warn("Service Account streaming fallback to direct download URL:", saErr);
  }

  // Method 2: Fallback to direct export URL stream
  const downloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
  const res = await fetch(downloadUrl, { redirect: "follow" });

  if (!res.ok) {
    throw new Error(`Failed to fetch file stream from Google Drive (Status: ${res.status})`);
  }

  return {
    name: "proposal.pdf",
    mimeType: "application/pdf",
    stream: res.body,
  };
}

/**
 * Deletes (trashes) a file from Google Drive via Webhook (primary) or Service Account (fallback)
 */
export async function deleteProposalFile(fileId: string) {
  if (!fileId) {
    return { success: false, message: "Missing fileId" };
  }

  const webhookUrl = process.env.GOOGLE_DRIVE_WEBHOOK_URL;

  // Method 1: Primary — Google Apps Script Webhook (Personal Drive)
  if (webhookUrl) {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "delete",
        fileId,
      }),
      redirect: "follow",
    });

    if (!response.ok) {
      throw new Error(
        `Google Drive Webhook delete HTTP error: ${response.status} ${response.statusText}`
      );
    }

    const result = await response.json();
    if (!result.success) {
      throw new Error(
        result.message || "Failed to delete file on Google Drive via Webhook"
      );
    }

    return {
      success: true,
      message: result.message || "File trashed on Google Drive",
    };
  }

  // Method 2: Fallback — Service Account if key file is available
  const keyPath = process.env.GOOGLE_DRIVE_KEY_PATH || "./google-drive-key.json";
  const resolvedPath = path.isAbsolute(keyPath)
    ? keyPath
    : path.join(process.cwd(), keyPath);

  if (fs.existsSync(resolvedPath)) {
    const auth = new google.auth.GoogleAuth({
      keyFile: resolvedPath,
      scopes: ["https://www.googleapis.com/auth/drive"],
    });
    const drive = google.drive({ version: "v3", auth });
    await drive.files.delete({ fileId });
  }

  return { success: true };
}
