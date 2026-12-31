import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { finalizeAttemptTx, NETWORK_GRACE_MS } from "@/lib/attempt-finalize";
import { prisma } from "@/lib/db";
import {
  filterAttemptResultForViewer,
  resolveExamMaxPoints,
} from "@/lib/exam-visibility";
import type { ExamScoringConfig } from "@/lib/types/exam";

function applyAttemptOrdering<
  T extends { id: string; orderIndex: number; type: string; options: unknown },
>(questions: T[], questionOrder: unknown, optionOrder: unknown): T[] {
  const qById = new Map(questions.map((q) => [q.id, q]));
  let ordered: T[] = [];

  if (Array.isArray(questionOrder) && questionOrder.length > 0) {
    const seen = new Set<string>();
    for (const rawId of questionOrder) {
      const qId = String(rawId);
      const found = qById.get(qId);
      if (found && !seen.has(qId)) {
        ordered.push(found);
        seen.add(qId);
      }
    }
    for (const q of questions) {
      if (!seen.has(q.id)) {
        ordered.push(q);
      }
    }
  } else {
    ordered = [...questions].sort((a, b) => a.orderIndex - b.orderIndex);
  }

  const optOrderRecord =
    optionOrder && typeof optionOrder === "object" && !Array.isArray(optionOrder)
      ? (optionOrder as Record<string, unknown>)
      : null;

  if (!optOrderRecord) return ordered;

  return ordered.map((q) => {
    if (q.type !== "MCQ" || !Array.isArray(q.options)) return q;
    const keys = optOrderRecord[q.id];
    if (!Array.isArray(keys) || keys.length === 0) return q;

    const byKey = new Map<string, unknown>();
    for (const item of q.options) {
      if (item && typeof item === "object" && "key" in item) {
        byKey.set(String((item as { key: unknown }).key), item);
      }
    }

    const reorderedOpts: unknown[] = [];
    const seenKeys = new Set<string>();
    for (const rawKey of keys) {
      const k = String(rawKey);
      const opt = byKey.get(k);
      if (opt && !seenKeys.has(k)) {
        reorderedOpts.push(opt);
        seenKeys.add(k);
      }
    }
    for (const item of q.options) {
      const k =
        item && typeof item === "object" && "key" in item
          ? String((item as { key: unknown }).key)
          : "";
      if (!k || !seenKeys.has(k)) {
        reorderedOpts.push(item);
      }
    }

    return { ...q, options: reorderedOpts };
  });
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();

  if (!session && !guestId) {
    return NextResponse.json({ error: "Vui lòng đăng nhập hoặc dùng đúng trình duyệt đã làm bài." }, { status: 401 });
  }

  const { id } = await context.params;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    include: {
      exam: {
        include: {
          questions: { orderBy: { orderIndex: "asc" } },
        },
      },
      answers: true,
    },
  });

  if (!attempt) {
    return NextResponse.json({ error: "Không tìm thấy bài làm." }, { status: 404 });
  }

  const owns =
    (session && attempt.studentId === session.userId) ||
    (guestId && attempt.guestToken === guestId);

  if (!owns) {
    return NextResponse.json({ error: "Không có quyền xem bài làm này." }, { status: 403 });
  }

  const now = new Date();
  let effectiveAttempt = attempt;
  if (effectiveAttempt.status === "IN_PROGRESS") {
    if (effectiveAttempt.expiresAt > now) {
      return NextResponse.json(
        { error: "Bài làm đang diễn ra, chưa thể xem kết quả trước khi nộp." },
        { status: 403 }
      );
    }
    if (
      effectiveAttempt.expiresAt.getTime() + NETWORK_GRACE_MS <= now.getTime() &&
      typeof prisma.$transaction === "function"
    ) {
      const finalized = await finalizeAttemptTx({ attemptId: id, now });
      if (finalized.attempt) {
        effectiveAttempt = {
          ...effectiveAttempt,
          status: finalized.attempt.status as typeof effectiveAttempt.status,
          submittedAt: finalized.attempt.submittedAt,
          autoScore: finalized.attempt.autoScore,
          manualScore: finalized.attempt.manualScore,
          totalScore: finalized.attempt.totalScore,
          violationCount: finalized.attempt.violationCount,
          answers: finalized.attempt.answers as typeof effectiveAttempt.answers,
        };
      }
    }
  }

  const exam = effectiveAttempt.exam;
  const orderedQuestions = applyAttemptOrdering(
    exam.questions,
    effectiveAttempt.questionOrder,
    effectiveAttempt.optionOrder
  );

  const result = filterAttemptResultForViewer(
    {
      id: exam.id,
      title: exam.title,
      mode: exam.mode,
      totalPoints: exam.totalPoints,
      scoringConfig: exam.scoringConfig,
      closeAt: exam.closeAt,
      showScoreMode: exam.showScoreMode,
      showAnswerMode: exam.showAnswerMode,
      minScoreToViewAnswer: exam.minScoreToViewAnswer,
      hideWrongAnswers: exam.hideWrongAnswers,
      questions: orderedQuestions,
    },
    {
      id: effectiveAttempt.id,
      examCode: effectiveAttempt.examCode,
      attemptNumber: effectiveAttempt.attemptNumber,
      status: effectiveAttempt.status,
      startedAt: effectiveAttempt.startedAt,
      expiresAt: effectiveAttempt.expiresAt,
      submittedAt: effectiveAttempt.submittedAt,
      questionOrder: effectiveAttempt.questionOrder,
      optionOrder: effectiveAttempt.optionOrder,
      flaggedQuestionIds: effectiveAttempt.flaggedQuestionIds,
      autoScore: effectiveAttempt.autoScore,
      manualScore: effectiveAttempt.manualScore,
      totalScore: effectiveAttempt.totalScore,
      violationCount: effectiveAttempt.violationCount,
      answers: effectiveAttempt.answers,
    },
    now
  );

  const scoringConfig = (exam.scoringConfig as ExamScoringConfig | null) ?? null;

  return NextResponse.json({
    exam: {
      id: exam.id,
      slug: exam.slug,
      title: exam.title,
      mode: exam.mode,
      totalPoints: resolveExamMaxPoints(exam),
      targetScale: scoringConfig?.targetScale ?? null,
    },
    result,
  });
}
