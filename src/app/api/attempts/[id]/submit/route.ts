import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  finalizeAttemptTx,
  orderQuestionsForAttemptResult,
} from "@/lib/attempt-finalize";
import { filterAttemptResultForViewer } from "@/lib/exam-visibility";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    select: {
      id: true,
      studentId: true,
      guestToken: true,
    },
  });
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

  const body = (await req.json().catch(() => ({}))) as {
    answers?: Record<string, unknown>;
  };

  const finalized = await finalizeAttemptTx({
    attemptId: id,
    finalAnswers: body.answers,
    now: new Date(),
  });

  if (finalized.notFound || !finalized.attempt) {
    return NextResponse.json({ error: "Không tìm thấy bài làm." }, { status: 404 });
  }

  const fresh = finalized.attempt;
  const exam = fresh.exam;

  const result = filterAttemptResultForViewer(
    {
      id: exam.id,
      title: exam.title,
      mode: exam.mode,
      totalPoints: exam.totalPoints,
      scoringConfig: exam.scoringConfig,
      closeAt: exam.closeAt,
      showScoreMode: exam.showScoreMode as "NEVER" | "AFTER_SUBMIT" | "AFTER_CLOSE",
      showAnswerMode: exam.showAnswerMode as
        | "NEVER"
        | "AFTER_SUBMIT"
        | "AFTER_CLOSE"
        | "MIN_SCORE",
      minScoreToViewAnswer: exam.minScoreToViewAnswer,
      hideWrongAnswers: exam.hideWrongAnswers,
      questions: orderQuestionsForAttemptResult(exam.questions, fresh.optionOrder),
    },
    {
      id: fresh.id,
      examCode: fresh.examCode,
      attemptNumber: fresh.attemptNumber,
      status: fresh.status,
      startedAt: fresh.startedAt,
      expiresAt: fresh.expiresAt,
      submittedAt: fresh.submittedAt,
      questionOrder: fresh.questionOrder,
      optionOrder: fresh.optionOrder,
      flaggedQuestionIds: fresh.flaggedQuestionIds,
      autoScore: fresh.autoScore,
      manualScore: fresh.manualScore,
      totalScore: fresh.totalScore,
      violationCount: fresh.violationCount,
      answers: fresh.answers,
    }
  );

  return NextResponse.json({
    ok: true,
    ...(finalized.alreadySubmitted ? { alreadySubmitted: true } : {}),
    ...(finalized.ignoredLateEdits ? { ignoredLateEdits: true } : {}),
    status: fresh.status,
    result,
  });
}
