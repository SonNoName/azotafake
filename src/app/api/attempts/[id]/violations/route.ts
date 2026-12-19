import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getStorageProvider, validateUploadFile } from "@/lib/storage";

const ALLOWED_EVENTS = new Set([
  "FULLSCREEN_EXIT",
  "TAB_SWITCH",
  "WINDOW_BLUR",
  "COPY_ATTEMPT",
  "SCREENSHOT_ATTEMPT",
  "WEBCAM_SNAPSHOT",
]);

const DEFAULT_EVENT_DETAILS: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát chế độ toàn màn hình khi làm bài",
  TAB_SWITCH: "Chuyển tab hoặc rời trang làm bài",
  WINDOW_BLUR: "Rời khỏi cửa sổ làm bài",
  COPY_ATTEMPT: "Thực hiện thao tác sao chép / lưu trang bị chặn",
  SCREENSHOT_ATTEMPT: "Phát hiện thao tác chụp ảnh màn hình / in đề",
};

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const attempt = await prisma.examAttempt.findUnique({ where: { id } });
  if (!attempt) {
    return NextResponse.json({ error: "Không tìm thấy bài làm." }, { status: 404 });
  }

  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();
  const owns =
    (session && attempt.studentId === session.userId) ||
    (guestId && attempt.guestToken === guestId);
  if (!owns) {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json(
      { ok: false, ignored: true, reason: "Bài làm đã kết thúc." },
      { status: 200 }
    );
  }

  const contentType = req.headers.get("content-type") || "";
  let eventType = "";
  let durationSeconds: number | null = null;
  let details: string | null = null;
  let snapshotKey: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    eventType = String(formData.get("eventType") || "WEBCAM_SNAPSHOT");
    const rawDuration = formData.get("durationSeconds");
    if (rawDuration !== null && rawDuration !== "") {
      const n = Number(rawDuration);
      if (Number.isFinite(n) && n >= 0) durationSeconds = Math.round(n);
    }
    const rawDetails = formData.get("details");
    if (typeof rawDetails === "string" && rawDetails.trim()) {
      details = rawDetails.trim().slice(0, 500);
    }

    const file = formData.get("snapshot") ?? formData.get("file");
    if (file instanceof File) {
      const validation = validateUploadFile(file.name || "snapshot.jpg", file.type || "image/jpeg", file.size);
      if (!validation.ok) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const key = `supervision/${id}/${Date.now()}-${crypto.randomUUID()}${validation.ext}`;
      const stored = await getStorageProvider().upload(
        key,
        buffer,
        file.type || "image/jpeg"
      );
      snapshotKey = stored.key;
    }
  } else {
    const body = (await req.json().catch(() => ({}))) as {
      eventType?: string;
      durationSeconds?: number | null;
      details?: string | null;
      snapshotBase64?: string | null;
    };
    eventType = String(body.eventType || "");
    if (typeof body.durationSeconds === "number" && Number.isFinite(body.durationSeconds)) {
      durationSeconds = Math.max(0, Math.round(body.durationSeconds));
    }
    if (typeof body.details === "string" && body.details.trim()) {
      details = body.details.trim().slice(0, 500);
    }
    if (typeof body.snapshotBase64 === "string" && body.snapshotBase64.startsWith("data:image/")) {
      const match = body.snapshotBase64.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/);
      if (match) {
        const mimeType = match[1] === "image/jpg" ? "image/jpeg" : match[1];
        const ext = mimeType === "image/png" ? ".png" : mimeType === "image/webp" ? ".webp" : ".jpg";
        const buffer = Buffer.from(match[2], "base64");
        if (buffer.length > 0 && buffer.length <= 5 * 1024 * 1024) {
          const key = `supervision/${id}/${Date.now()}-${crypto.randomUUID()}${ext}`;
          const stored = await getStorageProvider().upload(key, buffer, mimeType);
          snapshotKey = stored.key;
        }
      }
    }
  }

  if (!ALLOWED_EVENTS.has(eventType)) {
    return NextResponse.json({ error: "Loại sự kiện giám sát không hợp lệ." }, { status: 400 });
  }

  const isSnapshot = eventType === "WEBCAM_SNAPSHOT";
  const persistedEventType =
    eventType === "SCREENSHOT_ATTEMPT" ? "COPY_ATTEMPT" : eventType;
  const resolvedDetails = details || DEFAULT_EVENT_DETAILS[eventType] || null;
  const persistedDetails =
    eventType === "SCREENSHOT_ATTEMPT"
      ? `[CHỤP MÀN HÌNH] ${resolvedDetails}`.slice(0, 500)
      : resolvedDetails;

  const [log, updated] = await prisma.$transaction([
    prisma.supervisionLog.create({
      data: {
        attemptId: id,
        eventType: persistedEventType as
          | "FULLSCREEN_EXIT"
          | "TAB_SWITCH"
          | "WINDOW_BLUR"
          | "COPY_ATTEMPT"
          | "WEBCAM_SNAPSHOT",
        durationSeconds,
        details: persistedDetails,
        snapshotKey,
      },
    }),
    ...(isSnapshot
      ? [prisma.examAttempt.findUniqueOrThrow({ where: { id }, select: { violationCount: true } })]
      : [
          prisma.examAttempt.update({
            where: { id },
            data: { violationCount: { increment: 1 } },
            select: { violationCount: true },
          }),
        ]),
  ]);

  return NextResponse.json({
    ok: true,
    log,
    violationCount: updated.violationCount,
  });
}
