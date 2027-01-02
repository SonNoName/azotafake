import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { prisma } from "@/lib/db";
import { gradeAttemptAnswers } from "@/lib/grading";
import type {
  ExamScoringConfig,
  QuestionType,
  TrueFalseScoringMode,
} from "@/lib/types/exam";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const REGRADE_BATCH_SIZE = 25;

export async function POST(_req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền chấm lại bài thi." },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const ownedCheck = await prisma.exam.findUnique({
      where: { id },
      select: { id: true, teacherId: true },
    });
    if (!ownedCheck) {
      return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
    }
    if (ownedCheck.teacherId !== user.userId) {
      return NextResponse.json(
        { error: "Bạn không sở hữu đề thi này." },
        { status: 403 }
      );
    }

    await finalizeExpiredAttempts({ examId: id });

    const exam = await prisma.exam.findUnique({
      where: { id },
      select: {
        id: true,
        trueFalseScoringMode: true,
        scoringConfig: true,
        questions: {
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            type: true,
            points: true,
            options: true,
            correctAnswer: true,
          },
        },
      },
    });
    if (!exam) {
      return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
    }

    const attempts = await prisma.examAttempt.findMany({
      where: {
        examId: id,
        status: { in: ["SUBMITTED", "GRADED"] },
      },
      include: { answers: true },
    });

    const scoringConfig = (exam.scoringConfig as ExamScoringConfig | null) ?? null;
    const scale = scoringConfig?.targetScale;
    const questionsInput = exam.questions.map((q) => ({
      id: q.id,
      type: q.type as QuestionType,
      points: q.points,
      options: q.options,
      correctAnswer: q.correctAnswer,
    }));

    let changedScoreCount = 0;

    const prepared = attempts.map((att) => {
      const answerMap = new Map<string, unknown>(
        (att.answers ?? []).map((a) => [a.questionId, a.answerData])
      );

      const graded = gradeAttemptAnswers(questionsInput, answerMap, {
        trueFalseMode: exam.trueFalseScoringMode as TrueFalseScoringMode,
        scoringConfig,
      });

      let autoScore = graded.autoScore;
      const factor =
        scale && graded.maxAutoScore > 0 && !graded.hasPendingEssay
          ? scale / graded.maxAutoScore
          : 1;
      if (factor !== 1) {
        autoScore = Math.round(autoScore * factor * 100) / 100;
      }

      const nextStatus: "SUBMITTED" | "GRADED" = graded.hasPendingEssay
        ? "SUBMITTED"
        : "GRADED";
      const nextTotal = graded.hasPendingEssay
        ? null
        : Math.round((autoScore + (att.manualScore ?? 0)) * 100) / 100;

      const prevTotal = att.totalScore ?? null;
      const prevAuto = att.autoScore ?? null;
      if (prevTotal !== nextTotal || prevAuto !== autoScore) {
        changedScoreCount += 1;
      }

      return {
        attemptId: att.id,
        nextStatus,
        autoScore,
        nextTotal,
        answerMap,
        questionResults: graded.questionResults,
      };
    });

    const persistBatch = async (
      tx: typeof prisma,
      batch: typeof prepared
    ) => {
      for (const item of batch) {
        await tx.examAttempt.update({
          where: { id: item.attemptId },
          data: {
            status: item.nextStatus,
            autoScore: item.autoScore,
            totalScore: item.nextTotal,
          },
        });

        await Promise.all(
          item.questionResults.map((r) => {
            const answerData = (item.answerMap.get(r.questionId) ?? null) as never;
            return tx.examAnswer.upsert({
              where: {
                attemptId_questionId: {
                  attemptId: item.attemptId,
                  questionId: r.questionId,
                },
              },
              create: {
                attemptId: item.attemptId,
                questionId: r.questionId,
                answerData,
                isCorrect: r.isCorrect,
                pointsEarned: r.pointsEarned,
              },
              update: {
                isCorrect: r.isCorrect,
                pointsEarned: r.pointsEarned,
              },
            });
          })
        );
      }
    };

    for (let i = 0; i < prepared.length; i += REGRADE_BATCH_SIZE) {
      const batch = prepared.slice(i, i + REGRADE_BATCH_SIZE);
      if (typeof prisma.$transaction === "function") {
        await prisma.$transaction((tx) => persistBatch(tx as typeof prisma, batch));
      } else {
        await persistBatch(prisma, batch);
      }
    }

    return NextResponse.json({
      regradedCount: prepared.length,
      changedScoreCount,
    });
  } catch (err) {
    console.error("POST /api/exams/[id]/regrade error:", err);
    return NextResponse.json(
      { error: "Lỗi chấm lại bài thi." },
      { status: 500 }
    );
  }
}
