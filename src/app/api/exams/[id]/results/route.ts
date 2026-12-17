import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  computeExamAnalytics,
  deduplicateLatestGuestAttempts,
  resolveStudentDisplayName,
} from "@/lib/analytics";
import type { ExamScoringConfig } from "@/lib/types/exam";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session || session.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  const { id } = await context.params;
  const exam = await prisma.exam.findFirst({
    where: { id, teacherId: session.userId },
    include: {
      questions: { orderBy: { orderIndex: "asc" } },
      attempts: {
        orderBy: [{ submittedAt: "desc" }, { startedAt: "desc" }],
        include: {
          student: { select: { id: true, fullName: true, email: true } },
          rosterEntry: {
            select: {
              id: true,
              fullName: true,
              orderIndex: true,
              classroom: { select: { id: true, name: true } },
            },
          },
          answers: true,
          logs: { orderBy: { createdAt: "desc" } },
        },
      },
    },
  });

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const scoringConfig = (exam.scoringConfig as ExamScoringConfig | null) ?? null;
  const maxScale =
    scoringConfig?.targetScale && scoringConfig.targetScale > 0
      ? scoringConfig.targetScale
      : exam.totalPoints || undefined;

  const dedupedAttempts = deduplicateLatestGuestAttempts(exam.attempts);
  const analytics = computeExamAnalytics(dedupedAttempts, exam.questions, { maxScale });

  const attempts = dedupedAttempts.map((att) => ({
    id: att.id,
    examCode: att.examCode,
    attemptNumber: att.attemptNumber,
    status: att.status,
    startedAt: att.startedAt,
    expiresAt: att.expiresAt,
    submittedAt: att.submittedAt,
    autoScore: att.autoScore,
    manualScore: att.manualScore,
    totalScore: att.totalScore,
    violationCount: att.violationCount,
    studentName: resolveStudentDisplayName(att),
    studentEmail: att.student?.email ?? null,
    className: att.rosterEntry?.classroom?.name ?? null,
    answers: att.answers,
    logs: att.logs.map((l) => ({
      ...l,
      snapshotUrl: l.snapshotKey
        ? `/api/files/${l.snapshotKey.split("/").map(encodeURIComponent).join("/")}`
        : null,
    })),
  }));

  return NextResponse.json({
    exam: {
      id: exam.id,
      slug: exam.slug,
      title: exam.title,
      mode: exam.mode,
      totalPoints: exam.totalPoints,
      targetScale: scoringConfig?.targetScale ?? null,
      enableSupervision: exam.enableSupervision,
      requireWebcam: exam.requireWebcam,
      questions: exam.questions,
    },
    analytics,
    attempts,
  });
}
