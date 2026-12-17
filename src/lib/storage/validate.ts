import path from "node:path";

const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".mp3",
  ".wav",
  ".m4a",
  ".ogg",
  ".mp4",
  ".webm",
  ".mov",
]);

const REJECTED_EXTENSIONS = new Set([
  ".wmv",
  ".exe",
  ".sh",
  ".bat",
  ".js",
  ".mjs",
  ".cjs",
  ".html",
  ".htm",
  ".svg",
]);

const ALLOWED_MIME_PREFIXES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument",
  "application/vnd.ms-excel",
  "audio/",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "application/octet-stream",
];

export function getMaxUploadBytes(): number {
  const mb = Number(process.env.MAX_UPLOAD_MB || "25");
  return (Number.isFinite(mb) && mb > 0 ? mb : 25) * 1024 * 1024;
}

export function validateUploadFile(
  fileName: string,
  mimeType: string,
  sizeBytes: number
): { ok: true; ext: string } | { ok: false; error: string } {
  const ext = path.extname(fileName || "").toLowerCase();
  if (!ext || REJECTED_EXTENSIONS.has(ext) || !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Định dạng tệp "${ext || "không xác định"}" không được hỗ trợ.`,
    };
  }

  const normalizedMime = (mimeType || "").toLowerCase();
  if (
    normalizedMime &&
    !ALLOWED_MIME_PREFIXES.some((prefix) => normalizedMime.startsWith(prefix))
  ) {
    return {
      ok: false,
      error: `Loại MIME "${mimeType}" không hợp lệ.`,
    };
  }

  const maxBytes = getMaxUploadBytes();
  if (sizeBytes <= 0 || sizeBytes > maxBytes) {
    return {
      ok: false,
      error: `Dung lượng tệp vượt quá giới hạn ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  return { ok: true, ext };
}

export function sanitizeStorageKey(rawKey: string): string {
  const cleaned = rawKey.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    !cleaned ||
    cleaned.includes("..") ||
    cleaned.includes("\0") ||
    path.isAbsolute(cleaned)
  ) {
    throw new Error("Invalid storage key");
  }
  return cleaned;
}
