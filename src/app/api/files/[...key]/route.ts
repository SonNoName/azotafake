import path from "node:path";
import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { getStorageProvider, sanitizeStorageKey } from "@/lib/storage";

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

const INLINE_PREVIEW_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
  ".mp3",
  ".wav",
  ".m4a",
  ".ogg",
  ".mp4",
  ".webm",
  ".mov",
]);

function toSafeAsciiFilename(rawName: string): string {
  const cleaned = rawName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "download";
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();
  if (!session && !guestId) {
    return NextResponse.json({ error: "Chưa xác thực." }, { status: 401 });
  }

  try {
    const { key } = await context.params;
    const joinedKey = sanitizeStorageKey(key.map(decodeURIComponent).join("/"));
    const buffer = await getStorageProvider().getBuffer(joinedKey);
    const ext = path.extname(joinedKey).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || "application/octet-stream";
    const safeFileName = toSafeAsciiFilename(path.basename(joinedKey));
    const disposition = INLINE_PREVIEW_EXTENSIONS.has(ext)
      ? "inline"
      : `attachment; filename="${safeFileName}"`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (err instanceof URIError || msg.includes("Invalid storage key")) {
      return NextResponse.json({ error: "Đường dẫn không hợp lệ." }, { status: 400 });
    }
    return NextResponse.json({ error: "Không tìm thấy tệp." }, { status: 404 });
  }
}
