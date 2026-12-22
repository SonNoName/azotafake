import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { gradeAttemptAnswers } from "@/lib/grading";
import { filterAttemptResultForViewer } from "@/lib/exam-visibility";
import type { ExamScoringConfig, QuestionType, TrueFalseScoringMode } from "@/lib/types/exam";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    include: {
      exam: { include: { questions: { orderBy: { orderIndex: "asc" } } } },
      answers: true,
    },
  });
  if (!attempt) return NextResponse.json({ error: "Không tìm thấy bài làm." }, { status: 404 });

  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();
  const owns =
    (session && attempt.studentId === session.userId) ||
    (guestId && attempt.guestToken === guestId);
  if (!owns) return NextResponse.json({ error: "Không có quyền." }, { status: 403 });

  const exam = attempt.exam;
  const orderQuestionsForResult = (
    questions: typeof exam.questions,
    optionOrder: unknown
  ) => {
    const optOrderRecord =
      optionOrder && typeof optionOrder === "object" && !Array.isArray(optionOrder)
        ? (optionOrder as Record<string, unknown>)
        : null;
    if (!optOrderRecord) return questions;

    return questions.map((q) => {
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
  };

  const buildResult = (a: typeof attempt) =>
    filterAttemptResultForViewer(
      {
        id: exam.id,
        title: exam.title,
        mode: exam.mode,
        totalPoints: exam.totalPoints,
        closeAt: exam.closeAt,
        showScoreMode: exam.showScoreMode,
        showAnswerMode: exam.showAnswerMode,
        minScoreToViewAnswer: exam.minScoreToViewAnswer,
        hideWrongAnswers: exam.hideWrongAnswers,
        questions: orderQuestionsForResult(a.exam.questions, a.optionOrder),
      },
      {
        id: a.id,
        examCode: a.examCode,
        attemptNumber: a.attemptNumber,
        status: a.status,
        startedAt: a.startedAt,
        expiresAt: a.expiresAt,
        submittedAt: a.submittedAt,
        questionOrder: a.questionOrder,
        optionOrder: a.optionOrder,
        flaggedQuestionIds: a.flaggedQuestionIds,
        autoScore: a.autoScore,
        manualScore: a.manualScore,
        totalScore: a.totalScore,
        violationCount: a.violationCount,
        answers: a.answers,
      }
    );

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ ok: true, alreadySubmitted: true, status: attempt.status, result: buildResult(attempt) });
  }

  // Accept a final answers payload together with submit
  const body = (await req.json().catch(() => ({}))) as { answers?: Record<string, unknown> };
  const answerMap = new Map<string, unknown>(attempt.answers.map((a) => [a.questionId, a.answerData]));
  const updatedQuestionIds = new Set<string>();
  if (body.answers && typeof body.answers === "object") {
    const qIds = new Set(exam.questions.map((q) => q.id));
    for (const [qid, data] of Object.entries(body.answers)) {
      if (!qIds.has(qid)) continue;
      answerMap.set(qid, data);
      updatedQuestionIds.add(qid);
    }
  }

  const scoringConfig = (exam.scoringConfig as ExamScoringConfig | null) ?? null;
  const graded = gradeAttemptAnswers(
    exam.questions.map((q) => ({
      id: q.id,
      type: q.type as QuestionType,
      points: q.points,
      options: q.options,
      correctAnswer: q.correctAnswer,
    })),
    answerMap,
    { trueFalseMode: exam.trueFalseScoringMode as TrueFalseScoringMode, scoringConfig }
  );

  let autoScore = graded.autoScore;
  const scale = scoringConfig?.targetScale;
  const factor = scale && graded.maxAutoScore > 0 && !graded.hasPendingEssay ? scale / graded.maxAutoScore : 1;
  if (factor !== 1) autoScore = Math.round(autoScore * factor * 100) / 100;

  const submittedAt = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      // Atomic status transition: only the first concurrent request wins the IN_PROGRESS lock
      await tx.examAttempt.update({
        where: { id, status: "IN_PROGRESS" },
        data: {
          status: graded.hasPendingEssay ? "SUBMITTED" : "GRADED",
          submittedAt,
          autoScore,
          manualScore: graded.hasPendingEssay ? null : 0,
          totalScore: graded.hasPendingEssay ? null : autoScore,
        },
      });

      await Promise.all(
        graded.questionResults.map((r) => {
          const answerData = (answerMap.get(r.questionId) ?? null) as never;
          return tx.examAnswer.upsert({
            where: { attemptId_questionId: { attemptId: id, questionId: r.questionId } },
            create: {
              attemptId: id,
              questionId: r.questionId,
              answerData,
              isCorrect: r.isCorrect,
              pointsEarned: r.pointsEarned,
            },
            update: {
              ...(updatedQuestionIds.has(r.questionId) ? { answerData } : {}),
              isCorrect: r.isCorrect,
              pointsEarned: r.pointsEarned,
            },
          });
        })
      );
    });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === "P2025") {
      const existing = await prisma.examAttempt.findUnique({
        where: { id },
        include: {
          exam: { include: { questions: { orderBy: { orderIndex: "asc" } } } },
          answers: true,
        },
      });
      if (existing && existing.status !== "IN_PROGRESS") {
        return NextResponse.json({
          ok: true,
          alreadySubmitted: true,
          status: existing.status,
          result: buildResult(existing),
        });
      }
    }
    throw err;
  }

  const fresh = await prisma.examAttempt.findUniqueOrThrow({
    where: { id },
    include: {
      exam: { include: { questions: { orderBy: { orderIndex: "asc" } } } },
      answers: true,
    },
  });
  return NextResponse.json({ ok: true, status: fresh.status, result: buildResult(fresh) });
}
