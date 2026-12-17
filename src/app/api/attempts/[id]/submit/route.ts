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
        questions: exam.questions,
      },
      {
        id: a.id,
        examCode: a.examCode,
        attemptNumber: a.attemptNumber,
        status: a.status,
        submittedAt: a.submittedAt,
        autoScore: a.autoScore,
        manualScore: a.manualScore,
        totalScore: a.totalScore,
        violationCount: a.violationCount,
        answers: a.answers,
      } as never
    );

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ ok: true, alreadySubmitted: true, status: attempt.status, result: buildResult(attempt) });
  }

  // Accept a final answers payload together with submit
  const body = (await req.json().catch(() => ({}))) as { answers?: Record<string, unknown> };
  const answerMap = new Map<string, unknown>(attempt.answers.map((a) => [a.questionId, a.answerData]));
  if (body.answers) {
    const qIds = new Set(exam.questions.map((q) => q.id));
    for (const [qid, data] of Object.entries(body.answers)) {
      if (!qIds.has(qid)) continue;
      answerMap.set(qid, data);
      await prisma.examAnswer.upsert({
        where: { attemptId_questionId: { attemptId: id, questionId: qid } },
        create: { attemptId: id, questionId: qid, answerData: data as never },
        update: { answerData: data as never },
      });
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

  await prisma.$transaction([
    ...graded.questionResults.map((r) =>
      prisma.examAnswer.upsert({
        where: { attemptId_questionId: { attemptId: id, questionId: r.questionId } },
        create: {
          attemptId: id,
          questionId: r.questionId,
          answerData: (answerMap.get(r.questionId) ?? null) as never,
          isCorrect: r.isCorrect,
          pointsEarned: r.pointsEarned,
        },
        update: { isCorrect: r.isCorrect, pointsEarned: r.pointsEarned },
      })
    ),
    prisma.examAttempt.update({
      where: { id },
      data: {
        status: graded.hasPendingEssay ? "SUBMITTED" : "GRADED",
        submittedAt: new Date(),
        autoScore,
        manualScore: graded.hasPendingEssay ? null : 0,
        totalScore: graded.hasPendingEssay ? null : autoScore,
      },
    }),
  ]);

  const fresh = await prisma.examAttempt.findUniqueOrThrow({
    where: { id },
    include: {
      exam: { include: { questions: { orderBy: { orderIndex: "asc" } } } },
      answers: true,
    },
  });
  return NextResponse.json({ ok: true, status: fresh.status, result: buildResult(fresh) });
}
