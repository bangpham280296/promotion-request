import { NextRequest, NextResponse } from "next/server";
import {
  deleteProposalFile,
  uploadProposalFile,
} from "@/lib/google-drive/driveService";
import { supabaseAdmin } from "@/lib/supabase/supabaseAdmin";

export interface StoredProposal {
  fileId: string;
  fileName: string;
  url?: string | null;
  size?: number;
  uploadedAt: string;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const files = formData
      .getAll("file")
      .filter((entry): entry is File => entry instanceof File);
    const reqid = formData.get("reqid") as string | null;
    const requestcode = formData.get("requestcode") as string | null;
    const replaceFileId = formData.get("replaceFileId") as string | null;
    let deptcode = (formData.get("deptcode") as string | null)?.trim() || "";

    // Fallback: extract deptcode from requestcode pattern REQ-YYMM-DEPT-XXXX if not provided
    if (!deptcode && requestcode) {
      const parts = requestcode.split("-");
      if (parts.length >= 3 && parts[2]) {
        deptcode = parts[2].trim().toUpperCase();
      }
    }

    if (files.length === 0) {
      return NextResponse.json(
        { success: false, message: "No file provided" },
        { status: 400 }
      );
    }

    // Validate all PDF files & sizes up front
    const MAX_SIZE = 25 * 1024 * 1024;
    for (const file of files) {
      const isPdf =
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf");

      if (!isPdf) {
        return NextResponse.json(
          { success: false, message: `"${file.name}": Only .pdf files are accepted as proposals` },
          { status: 400 }
        );
      }

      if (file.size > MAX_SIZE) {
        return NextResponse.json(
          { success: false, message: `"${file.name}": File size exceeds the 25MB limit` },
          { status: 400 }
        );
      }
    }

    // Fetch current proposals before uploading if reqid is provided (prevents exceeding 10-file limit)
    let currentList: StoredProposal[] = [];
    if (reqid) {
      const { data: currentReq } = await supabaseAdmin
        .from("requests")
        .select("proposals, proposal_file_id, proposal_file_name, proposal_url")
        .eq("reqid", Number(reqid))
        .single();

      if (Array.isArray(currentReq?.proposals) && currentReq.proposals.length > 0) {
        currentList = currentReq.proposals;
      } else if (currentReq?.proposal_file_id) {
        currentList = [
          {
            fileId: currentReq.proposal_file_id,
            fileName: currentReq.proposal_file_name || "Proposal.pdf",
            url: currentReq.proposal_url,
            uploadedAt: new Date().toISOString(),
          },
        ];
      }

      if (!replaceFileId && currentList.length + files.length > 10) {
        return NextResponse.json(
          { success: false, message: "Maximum limit of 10 proposal documents exceeded." },
          { status: 400 }
        );
      }
    }

    // Upload all files to Google Drive in parallel
    const prefix = requestcode ? `[${requestcode}]_` : "";
    const batchTimestamp = Date.now();
    const uploadedEntries = await Promise.all(
      files.map(async (file, idx) => {
        const buffer = Buffer.from(await file.arrayBuffer());
        const cleanFileName = `${prefix}${batchTimestamp}_${idx + 1}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        const uploadResult = await uploadProposalFile(
          buffer,
          cleanFileName,
          "application/pdf",
          deptcode
        );
        const proposalItem: StoredProposal = {
          fileId: uploadResult.fileId,
          fileName: file.name,
          url: uploadResult.webViewLink || null,
          size: file.size,
          uploadedAt: new Date().toISOString(),
        };
        return { file, uploadResult, proposalItem };
      })
    );

    const newProposalItems = uploadedEntries.map((e) => e.proposalItem);
    const primaryEntry = uploadedEntries[0];
    let updatedProposals: StoredProposal[] = newProposalItems;

    // Single atomic Supabase update (eliminates race condition on multi-file upload)
    if (reqid) {
      if (replaceFileId && newProposalItems.length === 1) {
        const replaceIdx = currentList.findIndex((p) => p.fileId === replaceFileId);
        if (replaceIdx >= 0) {
          currentList[replaceIdx] = newProposalItems[0];
        } else {
          currentList.push(newProposalItems[0]);
        }
      } else {
        currentList.push(...newProposalItems);
      }

      updatedProposals = currentList;

      const updateData: any = {
        proposals: updatedProposals,
        proposal_url: updatedProposals[0]?.url || null,
        proposal_file_name: updatedProposals[0]?.fileName || null,
        proposal_file_id: updatedProposals[0]?.fileId || null,
      };

      const { error: dbError } = await supabaseAdmin
        .from("requests")
        .update(updateData)
        .eq("reqid", Number(reqid));

      if (dbError) {
        console.warn("Failed to update proposals jsonb, falling back to legacy columns:", dbError.message);
        await supabaseAdmin
          .from("requests")
          .update({
            proposal_url: primaryEntry.uploadResult.webViewLink || null,
            proposal_file_name: primaryEntry.file.name,
            proposal_file_id: primaryEntry.uploadResult.fileId,
          })
          .eq("reqid", Number(reqid));
      }
    }

    // Best-effort cleanup of replaced file on Google Drive (DB-first, non-blocking)
    if (replaceFileId && replaceFileId !== primaryEntry.uploadResult.fileId) {
      try {
        await deleteProposalFile(replaceFileId);
      } catch (driveErr) {
        console.warn(
          `Best-effort Drive trash failed for replaced fileId=${replaceFileId}:`,
          driveErr
        );
      }
    }

    return NextResponse.json({
      success: true,
      message:
        newProposalItems.length > 1
          ? `${newProposalItems.length} proposals uploaded successfully`
          : "Proposal uploaded successfully",
      data: {
        fileId: primaryEntry.uploadResult.fileId,
        fileName: primaryEntry.file.name,
        driveFileName: primaryEntry.uploadResult.fileName,
        webViewLink: primaryEntry.uploadResult.webViewLink,
        uploadedCount: newProposalItems.length,
        proposals: updatedProposals,
      },
    });
  } catch (error: any) {
    console.error("Proposal upload error:", error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to upload proposal to Google Drive",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const reqid = searchParams.get("reqid");
    const fileId = searchParams.get("fileId");

    if (!reqid) {
      return NextResponse.json(
        { success: false, message: "Missing reqid parameter" },
        { status: 400 }
      );
    }

    // 1. Fetch current record
    const { data: currentReq } = await supabaseAdmin
      .from("requests")
      .select("proposals, proposal_file_id, proposal_file_name, proposal_url")
      .eq("reqid", Number(reqid))
      .single();

    let currentList: StoredProposal[] = [];
    if (Array.isArray(currentReq?.proposals) && currentReq.proposals.length > 0) {
      currentList = currentReq.proposals;
    } else if (currentReq?.proposal_file_id) {
      currentList = [
        {
          fileId: currentReq.proposal_file_id,
          fileName: currentReq.proposal_file_name || "Proposal.pdf",
          url: currentReq.proposal_url,
          uploadedAt: new Date().toISOString(),
        },
      ];
    }

    // 2. Collect fileIds to trash on Google Drive, then filter out deleted file(s)
    let fileIdsToTrash: string[] = [];
    let updatedProposals: StoredProposal[] = [];
    if (fileId && fileId !== "all") {
      fileIdsToTrash = [fileId];
      updatedProposals = currentList.filter((p) => p.fileId !== fileId);
    } else {
      fileIdsToTrash = currentList.map((p) => p.fileId).filter(Boolean);
      updatedProposals = [];
    }

    // 3. Update requests record in Supabase first (DB is Source of Truth)
    const updateData: any = {
      proposals: updatedProposals,
      proposal_url: updatedProposals[0]?.url || null,
      proposal_file_name: updatedProposals[0]?.fileName || null,
      proposal_file_id: updatedProposals[0]?.fileId || null,
    };

    const { error: dbError } = await supabaseAdmin
      .from("requests")
      .update(updateData)
      .eq("reqid", Number(reqid));

    if (dbError) {
      console.warn("Failed to update proposals array, fallback to nullifying legacy columns:", dbError.message);
      await supabaseAdmin
        .from("requests")
        .update({
          proposal_url: null,
          proposal_file_name: null,
          proposal_file_id: null,
        })
        .eq("reqid", Number(reqid));
    }

    // 4. Best-effort trash on Google Drive (non-blocking so UI never gets stuck)
    if (fileIdsToTrash.length > 0) {
      const results = await Promise.allSettled(
        fileIdsToTrash.map((id) => deleteProposalFile(id))
      );
      results.forEach((res, idx) => {
        if (res.status === "rejected") {
          console.warn(
            `Best-effort Drive trash failed for fileId=${fileIdsToTrash[idx]}:`,
            res.reason
          );
        }
      });
    }

    return NextResponse.json({
      success: true,
      message: "Proposal document removed successfully",
      data: {
        proposals: updatedProposals,
      },
    });
  } catch (error: any) {
    console.error("Proposal delete error:", error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to delete proposal",
      },
      { status: 500 }
    );
  }
}
