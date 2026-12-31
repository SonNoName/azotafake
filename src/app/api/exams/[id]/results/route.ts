import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { prisma } from "@/lib/db";
import {
  computeExamAnalytics,
  deduplicateLatestGuestAttempts,
  resolveStudentDisplayName,
} from "@/lib/analytics";
import { resolveExamMaxPoints } from "@/lib/exam-visibility";
import type { ExamScoringConfig } from "@/lib/types/exam";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session || session.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  const { id } = await context.params;
  const summaryOnly = new URL(req.url).searchParams.get("summary") === "1";

  await finalizeExpiredAttempts({ examId: id });

  const exam = await prisma.exam.findFirst({
    where: { id, teacherId: session.userId },
    select: {
      id: true,
      slug: true,
      title: true,
      mode: true,
      totalPoints: true,
      scoringConfig: true,
      enableSupervision: true,
      requireWebcam: true,
      questions: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          orderIndex: true,
          type: true,
          promptHtml: true,
          points: true,
          options: true,
          correctAnswer: true,
          explanationHtml: true,
        },
      },
      attempts: {
        orderBy: [{ submittedAt: "desc" }, { startedAt: "desc" }],
        select: {
          id: true,
          examCode: true,
          attemptNumber: true,
          status: true,
          startedAt: true,
          expiresAt: true,
          submittedAt: true,
          autoScore: true,
          manualScore: true,
          totalScore: true,
          violationCount: true,
          studentId: true,
          rosterEntryId: true,
          guestName: true,
          guestToken: true,
          student: { select: { id: true, fullName: true, email: true } },
          rosterEntry: {
            select: {
              id: true,
              fullName: true,
              orderIndex: true,
              classroom: { select: { id: true, name: true } },
            },
          },
          answers: {
            select: {
              id: true,
              questionId: true,
              answerData: true,
              isCorrect: true,
              pointsEarned: true,
              teacherFeedback: true,
            },
          },
          logs: {
            orderBy: { createdAt: "desc" },
            take: 50,
            select: {
              id: true,
              eventType: true,
              durationSeconds: true,
              details: true,
              snapshotKey: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });

  if (!exam) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  const scoringConfig = (exam.scoringConfig as ExamScoringConfig | null) ?? null;
  const resolvedMax = resolveExamMaxPoints(exam, 0);
  const maxScale = resolvedMax > 0 ? resolvedMax : undefined;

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
    answers: summaryOnly ? [] : att.answers,
    logs: summaryOnly
      ? []
      : att.logs.map((l) => ({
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
