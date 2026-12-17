import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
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
    const pts = Number(item.pointsEarned);
    if (!Number.isFinite(pts) || pts < 0 || pts > q.points + 1e-6) {
      return NextResponse.json(
        {
          error: `Điểm câu hỏi phải nằm trong khoảng 0 đến ${q.points}.`,
        },
        { status: 400 }
      );
    }
    const rounded = Math.round(pts * 100) / 100;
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

  await prisma.$transaction(
    normalizedUpdates.map((u) =>
      prisma.examAnswer.upsert({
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
      })
    )
  );

  const freshAnswers = await prisma.examAnswer.findMany({
    where: { attemptId: id },
  });
  const answerByQ = new Map(freshAnswers.map((a) => [a.questionId, a]));

  const essayQuestions = attempt.exam.questions.filter((q) => q.type === "ESSAY");
  let manualScore = 0;
  let allEssaysGraded = true;

  for (const eq of essayQuestions) {
    const ans = answerByQ.get(eq.id);
    if (!ans || typeof ans.pointsEarned !== "number") {
      allEssaysGraded = false;
    } else {
      manualScore += ans.pointsEarned;
    }
  }
  manualScore = Math.round(manualScore * 100) / 100;

  const autoScore = attempt.autoScore ?? 0;
  const scoringConfig = (attempt.exam.scoringConfig as ExamScoringConfig | null) ?? null;
  const totalRawMax = attempt.exam.questions.reduce((s, q) => s + q.points, 0);
  const scale = scoringConfig?.targetScale;

  let totalScore: number | null = null;
  if (allEssaysGraded) {
    const rawTotal = autoScore + manualScore;
    if (scale && scale > 0 && totalRawMax > 0) {
      totalScore = Math.round((rawTotal * (scale / totalRawMax)) * 100) / 100;
    } else {
      totalScore = Math.round(rawTotal * 100) / 100;
    }
  }

  const updatedAttempt = await prisma.examAttempt.update({
    where: { id },
    data: {
      manualScore,
      totalScore,
      status: allEssaysGraded ? "GRADED" : "SUBMITTED",
    },
    include: {
      answers: true,
    },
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
