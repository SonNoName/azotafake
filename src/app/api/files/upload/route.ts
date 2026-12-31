import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { getStorageProvider, validateUploadFile } from "@/lib/storage";

export async function POST(req: Request) {
  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();
  if (!session && !guestId) {
    return NextResponse.json({ error: "Chưa xác thực." }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Thiếu tệp tải lên." }, { status: 400 });
    }

    const folder = String(formData.get("folder") || "general")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 40) || "general";

    const validation = validateUploadFile(file.name, file.type, file.size);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const bufferCheck = validateUploadFile(file.name, file.type, buffer.byteLength);
    if (!bufferCheck.ok) {
      return NextResponse.json({ error: bufferCheck.error }, { status: 400 });
    }
    const key = `${folder}/${Date.now()}-${crypto.randomUUID()}${validation.ext}`;
    const stored = await getStorageProvider().upload(
      key,
      buffer,
      file.type || "application/octet-stream"
    );

    return NextResponse.json({
      fileName: file.name,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      storageKey: stored.key,
      url: stored.url,
    });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "Lỗi tải tệp lên." }, { status: 500 });
  }
}
