import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { computeScaledScore } from "@/lib/grading";
import type { ExamScoringConfig } from "@/lib/types/exam";

interface GradeEntryInput {
  questionId: string;
  pointsEarned: number;
  teacherFeedback?: string | null;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session || session.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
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

  if (!attempt || attempt.exam.teacherId !== session.userId) {
    return NextResponse.json({ error: "Không tìm thấy bài làm." }, { status: 404 });
  }

  if (attempt.status === "IN_PROGRESS") {
    return NextResponse.json(
      { error: "Học sinh chưa nộp bài." },
      { status: 400 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    grades?: GradeEntryInput[];
    questionId?: string;
    pointsEarned?: number;
    teacherFeedback?: string | null;
  };

  const entries: GradeEntryInput[] = Array.isArray(body.grades)
    ? body.grades
    : body.questionId
      ? [
          {
            questionId: body.questionId,
            pointsEarned: Number(body.pointsEarned),
            teacherFeedback: body.teacherFeedback,
          },
        ]
      : [];

  if (entries.length === 0) {
    return NextResponse.json(
      { error: "Thiếu dữ liệu chấm điểm." },
      { status: 400 }
    );
  }

  const questionById = new Map(attempt.exam.questions.map((q) => [q.id, q]));
  const normalizedUpdates: Array<{
    questionId: string;
    pointsEarned: number;
    isCorrect: boolean;
    teacherFeedback: string | null;
  }> = [];

  for (const item of entries) {
    const q = questionById.get(item.questionId);
    if (!q) {
      return NextResponse.json(
        { error: `Không tìm thấy câu hỏi ${item.questionId}.` },
        { status: 400 }
      );
    }
    if (q.type !== "ESSAY") {
      return NextResponse.json(
        { error: "Chỉ được chấm tay câu hỏi Tự luận; không thể sửa điểm câu chấm tự động." },
        { status: 400 }
      );
    }
    const pts = Number(item.pointsEarned);
    if (!Number.isFinite(pts) || pts < 0 || pts > q.points + 1e-6) {
      return NextResponse.json(
        {
          error: `Điểm câu hỏi phải nằm trong khoảng 0 đến ${q.points}.`,
        },
        { status: 400 }
      );
    }
    const rounded = Math.round(pts * 10000) / 10000;
    const isCorrect = q.points > 0 ? rounded >= q.points - 1e-6 : rounded > 0;
    normalizedUpdates.push({
      questionId: q.id,
      pointsEarned: rounded,
      isCorrect,
      teacherFeedback:
        typeof item.teacherFeedback === "string"
          ? item.teacherFeedback.trim() || null
          : null,
    });
  }

  const scoringConfig = (attempt.exam.scoringConfig as ExamScoringConfig | null) ?? null;
  const totalRawMax = attempt.exam.questions.reduce((s, q) => s + q.points, 0);
  const scale = scoringConfig?.targetScale ?? null;
  const autoQuestions = attempt.exam.questions.filter((q) => q.type !== "ESSAY");
  const essayQuestions = attempt.exam.questions.filter((q) => q.type === "ESSAY");

  const updatedAttempt = await prisma.$transaction(async (tx) => {
    for (const u of normalizedUpdates) {
      await tx.examAnswer.upsert({
        where: { attemptId_questionId: { attemptId: id, questionId: u.questionId } },
        create: {
          attemptId: id,
          questionId: u.questionId,
          answerData: null as never,
          pointsEarned: u.pointsEarned,
          isCorrect: u.isCorrect,
          teacherFeedback: u.teacherFeedback,
        },
        update: {
          pointsEarned: u.pointsEarned,
          isCorrect: u.isCorrect,
          teacherFeedback: u.teacherFeedback,
        },
      });
    }

    const freshAnswers = await tx.examAnswer.findMany({
      where: { attemptId: id },
    });
    const answerByQ = new Map(freshAnswers.map((a) => [a.questionId, a]));

    let rawAutoScore = 0;
    for (const aq of autoQuestions) {
      const ans = answerByQ.get(aq.id);
      if (ans && typeof ans.pointsEarned === "number" && Number.isFinite(ans.pointsEarned)) {
        rawAutoScore += ans.pointsEarned;
      }
    }

    let rawManualScore = 0;
    let allEssaysGraded = true;
    for (const eq of essayQuestions) {
      const ans = answerByQ.get(eq.id);
      if (!ans || typeof ans.pointsEarned !== "number" || !Number.isFinite(ans.pointsEarned)) {
        allEssaysGraded = false;
      } else {
        rawManualScore += ans.pointsEarned;
      }
    }

    const autoScore = Math.round(rawAutoScore * 100) / 100;
    const manualScore = Math.round(rawManualScore * 100) / 100;
    const totalScore = allEssaysGraded
      ? computeScaledScore(rawAutoScore + rawManualScore, totalRawMax, scale)
      : null;

    return tx.examAttempt.update({
      where: { id },
      data: {
        autoScore,
        manualScore,
        totalScore,
        status: allEssaysGraded ? "GRADED" : "SUBMITTED",
      },
      include: {
        answers: true,
      },
    });
  });

  return NextResponse.json({
    ok: true,
    attempt: {
      id: updatedAttempt.id,
      status: updatedAttempt.status,
      autoScore: updatedAttempt.autoScore,
      manualScore: updatedAttempt.manualScore,
      totalScore: updatedAttempt.totalScore,
      answers: updatedAttempt.answers,
    },
  });
}
