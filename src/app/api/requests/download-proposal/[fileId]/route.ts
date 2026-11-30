import { NextRequest, NextResponse } from "next/server";
import { getProposalFileStream } from "@/lib/google-drive/driveService";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const { fileId } = await context.params;

    if (!fileId) {
      return NextResponse.json(
        { success: false, message: "Missing fileId parameter" },
        { status: 400 }
      );
    }

    const { name, mimeType, stream } = await getProposalFileStream(fileId);

    // Support both Node.js stream and Web ReadableStream
    let webStream: any = stream;
    const anyStream = stream as any;
    if (anyStream && typeof anyStream.on === "function") {
      webStream = new ReadableStream({
        start(controller) {
          anyStream.on("data", (chunk: any) => {
            controller.enqueue(chunk);
          });
          anyStream.on("end", () => {
            controller.close();
          });
          anyStream.on("error", (err: any) => {
            controller.error(err);
          });
        },
      });
    }

    const encodedFileName = encodeURIComponent(name || "proposal.pdf");

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": mimeType || "application/pdf",
        "Content-Disposition": `inline; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error: any) {
    console.error("Proposal download stream error:", error);
    return NextResponse.json(
      {
        success: false,
        message: error.message || "Failed to retrieve proposal file",
      },
      { status: 500 }
    );
  }
}
