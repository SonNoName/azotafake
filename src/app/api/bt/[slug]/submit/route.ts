import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  GUEST_COOKIE_NAME,
  getGuestIdFromCookies,
  getSessionUser,
  signGuestToken,
} from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canSubmitHomework } from "@/lib/homework-grading";
import { sanitizeStorageKey, validateUploadFile } from "@/lib/storage";

type SubmissionSourceType = "UPLOAD" | "CAMERA" | "CANVAS";

const VALID_SOURCES = new Set<SubmissionSourceType>([
  "UPLOAD",
  "CAMERA",
  "CANVAS",
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const homework = await prisma.homework.findUnique({
    where: { slug },
    include: {
      classes: { select: { classId: true } },
    },
  });

  if (!homework) {
    return NextResponse.json(
      { error: "Không tìm thấy bài tập." },
      { status: 404 }
    );
  }

  const session = await getSessionUser();
  if (homework.requireLogin && !session) {
    return NextResponse.json(
      { error: "Bài tập này yêu cầu đăng nhập để nộp bài." },
      { status: 401 }
    );
  }

  let guestId = await getGuestIdFromCookies();
  let shouldIssueGuestCookie = false;
  if (!session && !guestId) {
    guestId = crypto.randomUUID();
    shouldIssueGuestCookie = true;
  }

  try {
    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json(
          { error: "Dữ liệu nộp bài không hợp lệ." },
          { status: 400 }
        );
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu nộp bài không hợp lệ." },
        { status: 400 }
      );
    }

    const rawFiles = Array.isArray(body.files) ? body.files : [];
    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng đính kèm ít nhất một tệp hoặc ảnh bài làm." },
        { status: 400 }
      );
    }
    if (rawFiles.length > 20) {
      return NextResponse.json(
        { error: "Mỗi lần nộp chỉ được đính kèm tối đa 20 tệp." },
        { status: 400 }
      );
    }

    const cleanFiles: Array<{
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      storageKey: string;
      sourceType: SubmissionSourceType;
      orderIndex: number;
    }> = [];

    for (let i = 0; i < rawFiles.length; i++) {
      const f = rawFiles[i] as Record<string, unknown> | null;
      if (!f || typeof f !== "object") {
        return NextResponse.json(
          { error: "Thông tin tệp bài làm không hợp lệ." },
          { status: 400 }
        );
      }
      const sizeBytes = Number(f.sizeBytes);
      if (!Number.isFinite(sizeBytes) || !Number.isInteger(sizeBytes) || sizeBytes <= 0) {
        return NextResponse.json(
          { error: "Dung lượng tệp bài làm không hợp lệ." },
          { status: 400 }
        );
      }
      const check = validateUploadFile(
        String(f.fileName || ""),
        String(f.mimeType || ""),
        sizeBytes
      );
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      const rawSource = String(f.sourceType || "UPLOAD").toUpperCase() as SubmissionSourceType;
      const sourceType = VALID_SOURCES.has(rawSource) ? rawSource : "UPLOAD";

      cleanFiles.push({
        fileName: String(f.fileName),
        mimeType: String(f.mimeType || "application/octet-stream"),
        sizeBytes,
        storageKey: sanitizeStorageKey(String(f.storageKey || "")),
        sourceType,
        orderIndex: i,
      });
    }

    if (cleanFiles.length === 0) {
      return NextResponse.json(
        { error: "Danh sách tệp bài làm không hợp lệ." },
        { status: 400 }
      );
    }

    const assignedClassIds = homework.classes.map((c) => c.classId);
    let rosterEntryId: string | null =
      typeof body.rosterEntryId === "string" && body.rosterEntryId.trim()
        ? body.rosterEntryId.trim()
        : null;
    let guestName: string | null =
      typeof body.guestName === "string" && body.guestName.trim()
        ? body.guestName.trim().slice(0, 120)
        : null;

    if (rosterEntryId) {
      const entry = await prisma.classRosterEntry.findUnique({
        where: { id: rosterEntryId },
      });
      if (!entry || !assignedClassIds.includes(entry.classId)) {
        return NextResponse.json(
          { error: "Học sinh được chọn không thuộc danh sách lớp của bài tập." },
          { status: 400 }
        );
      }

      if (session) {
        if (entry.studentId && entry.studentId !== session.userId) {
          return NextResponse.json(
            { error: "Tên học sinh này đã được liên kết với tài khoản khác." },
            { status: 409 }
          );
        }
        if (!entry.studentId) {
          const alreadyBoundInClass = await prisma.classRosterEntry.findFirst({
            where: { classId: entry.classId, studentId: session.userId },
          });
          if (alreadyBoundInClass && alreadyBoundInClass.id !== entry.id) {
            return NextResponse.json(
              { error: "Tài khoản của bạn đã xác thực với một tên khác trong lớp này." },
              { status: 409 }
            );
          }
          if (!alreadyBoundInClass) {
            const claimed = await prisma.classRosterEntry.updateMany({
              where: { id: entry.id, classId: entry.classId, studentId: null },
              data: {
                studentId: session.userId,
                boundAt: new Date(),
                reverifyRequestedAt: null,
              },
            });
            if (claimed.count === 0) {
              return NextResponse.json(
                { error: "Tên học sinh này vừa được tài khoản khác xác nhận." },
                { status: 409 }
              );
            }
          }
        }
      } else {
        if (!guestName) {
          guestName = entry.fullName;
        }
        const conflictingSub = await prisma.homeworkSubmission.findFirst({
          where: { homeworkId: homework.id, rosterEntryId: entry.id },
        });
        if (
          conflictingSub &&
          (conflictingSub.studentId ||
            (conflictingSub.guestToken && conflictingSub.guestToken !== guestId))
        ) {
          return NextResponse.json(
            { error: "Học sinh này đã nộp bài từ thiết bị hoặc tài khoản khác." },
            { status: 409 }
          );
        }
      }
    } else if (session && assignedClassIds.length > 0) {
      const boundEntry = await prisma.classRosterEntry.findFirst({
        where: {
          classId: { in: assignedClassIds },
          studentId: session.userId,
        },
      });
      if (boundEntry) {
        rosterEntryId = boundEntry.id;
      }
    }

    if (!session && !guestName && !rosterEntryId) {
      return NextResponse.json(
        { error: "Vui lòng chọn tên trong danh sách lớp hoặc nhập họ và tên." },
        { status: 400 }
      );
    }

    const existing = await prisma.homeworkSubmission.findFirst({
      where: session
        ? {
            homeworkId: homework.id,
            studentId: session.userId,
          }
        : {
            homeworkId: homework.id,
            guestToken: guestId!,
          },
      orderBy: { submittedAt: "desc" },
    });

    const now = new Date();
    const check = canSubmitHomework(homework, existing, now);
    if (!check.allowed) {
      return NextResponse.json(
        {
          error:
            existing?.status === "GRADED"
              ? "Bài làm đã được giáo viên chấm điểm, không thể nộp lại khi chưa có yêu cầu."
              : "Đã hết hạn nộp bài tập này.",
        },
        { status: 403 }
      );
    }

    const nextStatus = check.isLate ? "LATE" : "SUBMITTED";
    let submission;
    let statusCode = 201;

    if (existing) {
      statusCode = 200;
      submission = await prisma.$transaction(async (tx) => {
        await tx.submissionFile.deleteMany({
          where: { submissionId: existing.id },
        });
        return tx.homeworkSubmission.update({
          where: { id: existing.id },
          data: {
            rosterEntryId: rosterEntryId ?? existing.rosterEntryId,
            guestName: session ? null : guestName ?? existing.guestName,
            status: nextStatus,
            submittedAt: now,
            isLate: check.isLate,
            resubmitRequested: false,
            score: null,
            gradedAt: null,
            gradedById: null,
            feedbackFileKey: null,
            teacherComment: null,
            files: {
              create: cleanFiles,
            },
          },
          include: {
            files: { orderBy: { orderIndex: "asc" } },
          },
        });
      });
    } else {
      submission = await prisma.homeworkSubmission.create({
        data: {
          homeworkId: homework.id,
          rosterEntryId,
          studentId: session ? session.userId : null,
          guestName: session ? null : guestName,
          guestToken: session ? null : guestId,
          status: nextStatus,
          submittedAt: now,
          isLate: check.isLate,
          resubmitRequested: false,
          files: {
            create: cleanFiles,
          },
        },
        include: {
          files: { orderBy: { orderIndex: "asc" } },
        },
      });
    }

    const response = NextResponse.json({ submission }, { status: statusCode });
    if (shouldIssueGuestCookie && guestId) {
      const token = await signGuestToken(guestId);
      response.cookies.set(GUEST_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return response;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("Invalid storage key")) {
      return NextResponse.json(
        { error: "Đường dẫn tệp không hợp lệ." },
        { status: 400 }
      );
    }
    console.error("Homework submit error:", err);
    return NextResponse.json(
      { error: "Không thể nộp bài tập." },
      { status: 500 }
    );
  }
}
