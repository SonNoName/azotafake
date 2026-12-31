import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  normalizeAnnotations,
  normalizeRotationDeg,
} from "@/lib/homework-grading";
import { sanitizeStorageKey } from "@/lib/storage";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền chấm bài." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const submission = await prisma.homeworkSubmission.findUnique({
    where: { id },
    include: {
      homework: {
        select: { id: true, teacherId: true, maxScore: true },
      },
      files: {
        select: { id: true, submissionId: true },
      },
    },
  });

  if (!submission) {
    return NextResponse.json(
      { error: "Không tìm thấy bài nộp." },
      { status: 404 }
    );
  }
  if (submission.homework.teacherId !== session.userId) {
    return NextResponse.json(
      { error: "Bạn không có quyền chấm bài nộp này." },
      { status: 403 }
    );
  }

  try {
    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json(
          { error: "Dữ liệu chấm bài không hợp lệ." },
          { status: 400 }
        );
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu chấm bài không hợp lệ." },
        { status: 400 }
      );
    }

    let score: number | null = null;
    if (body.score !== undefined && body.score !== null) {
      const isBlankString =
        typeof body.score === "string" && body.score.trim() === "";
      if (!isBlankString) {
        if (
          typeof body.score === "boolean" ||
          (typeof body.score !== "number" && typeof body.score !== "string")
        ) {
          return NextResponse.json(
            {
              error: `Điểm số phải nằm trong khoảng 0 đến ${submission.homework.maxScore}.`,
            },
            { status: 400 }
          );
        }
        const parsedScore = Number(body.score);
        if (
          !Number.isFinite(parsedScore) ||
          parsedScore < 0 ||
          parsedScore > submission.homework.maxScore
        ) {
          return NextResponse.json(
            {
              error: `Điểm số phải nằm trong khoảng 0 đến ${submission.homework.maxScore}.`,
            },
            { status: 400 }
          );
        }
        score = Math.round(parsedScore * 100) / 100;
      }
    }

    const teacherComment =
      typeof body.teacherComment === "string" && body.teacherComment.trim()
        ? body.teacherComment.trim()
        : null;

    let feedbackFileKey: string | null = null;
    if (
      typeof body.feedbackFileKey === "string" &&
      body.feedbackFileKey.trim()
    ) {
      feedbackFileKey = sanitizeStorageKey(body.feedbackFileKey.trim());
    }

    const validFileIds = new Set(submission.files.map((f) => f.id));
    const rawFiles = Array.isArray(body.files) ? body.files : [];

    const updated = await prisma.$transaction(async (tx) => {
      for (const fileUpdate of rawFiles) {
        if (!fileUpdate || typeof fileUpdate !== "object") continue;
        const fileId = String(fileUpdate.id || "");
        if (!validFileIds.has(fileId)) continue;

        const updatePayload: {
          rotationDeg?: number;
          annotations?: Prisma.InputJsonValue;
        } = {};

        if (fileUpdate.rotationDeg !== undefined) {
          updatePayload.rotationDeg = normalizeRotationDeg(
            fileUpdate.rotationDeg
          );
        }
        if (fileUpdate.annotations !== undefined) {
          updatePayload.annotations = normalizeAnnotations(
            fileUpdate.annotations
          ) as unknown as Prisma.InputJsonValue;
        }

        if (Object.keys(updatePayload).length > 0) {
          await tx.submissionFile.update({
            where: { id: fileId },
            data: updatePayload,
          });
        }
      }

      return tx.homeworkSubmission.update({
        where: { id },
        data: {
          score,
          teacherComment,
          feedbackFileKey,
          status: "GRADED",
          resubmitRequested: false,
          gradedAt: new Date(),
          gradedById: session.userId,
        },
        include: {
          files: { orderBy: { orderIndex: "asc" } },
          student: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
          rosterEntry: {
            select: { id: true, fullName: true, orderIndex: true },
          },
        },
      });
    });

    return NextResponse.json({ submission: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("Invalid storage key")) {
      return NextResponse.json(
        { error: "Đường dẫn tệp nhận xét không hợp lệ." },
        { status: 400 }
      );
    }
    console.error("Grade submission error:", err);
    return NextResponse.json(
      { error: "Không thể lưu kết quả chấm bài." },
      { status: 500 }
    );
  }
}

export const PATCH = POST;
