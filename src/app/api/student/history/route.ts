import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { filterAttemptResultForViewer } from "@/lib/exam-visibility";
import type { ExamScoringConfig } from "@/lib/types/exam";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Chỉ học sinh mới truy cập được lịch sử làm bài." },
        { status: 403 }
      );
    }

    const now = new Date();
    await finalizeExpiredAttempts({ studentId: user.userId }, now);

    const [rawAttempts, rawSubmissions] = await Promise.all([
      prisma.examAttempt.findMany({
        where: {
          studentId: user.userId,
          OR: [
            { status: { not: "IN_PROGRESS" } },
            { expiresAt: { lte: now } },
          ],
        },
        include: {
          exam: {
            select: {
              id: true,
              slug: true,
              title: true,
              mode: true,
              totalPoints: true,
              closeAt: true,
              showScoreMode: true,
              showAnswerMode: true,
              minScoreToViewAnswer: true,
              hideWrongAnswers: true,
              scoringConfig: true,
              classes: {
                include: {
                  classroom: { select: { id: true, name: true } },
                },
              },
            },
          },
          rosterEntry: {
            select: {
              id: true,
              classroom: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.homeworkSubmission.findMany({
        where: { studentId: user.userId },
        orderBy: { submittedAt: "desc" },
        include: {
          homework: {
            select: {
              id: true,
              slug: true,
              title: true,
              deadline: true,
              maxScore: true,
              classes: {
                include: {
                  classroom: { select: { id: true, name: true } },
                },
              },
            },
          },
          rosterEntry: {
            select: {
              id: true,
              classroom: { select: { id: true, name: true } },
            },
          },
          _count: { select: { files: true } },
        },
      }),
    ]);

    const sortedAttempts = [...rawAttempts].sort((a, b) => {
      const tA = (a.submittedAt ?? a.startedAt).getTime();
      const tB = (b.submittedAt ?? b.startedAt).getTime();
      if (tB !== tA) return tB - tA;
      return b.attemptNumber - a.attemptNumber;
    });

    const examAttempts = sortedAttempts.map((att) => {
      const ex = att.exam;
      const vis = filterAttemptResultForViewer(
        {
          id: ex.id,
          title: ex.title,
          mode: ex.mode,
          totalPoints: ex.totalPoints,
          scoringConfig: ex.scoringConfig,
          closeAt: ex.closeAt,
          showScoreMode: ex.showScoreMode,
          showAnswerMode: ex.showAnswerMode,
          minScoreToViewAnswer: ex.minScoreToViewAnswer,
          hideWrongAnswers: ex.hideWrongAnswers,
          questions: [],
        },
        {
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
          answers: [],
        },
        now
      );

      const scoringConfig = (ex.scoringConfig as ExamScoringConfig | null) ?? null;
      const classNames = ex.classes.map((c) => c.classroom.name);
      const className =
        att.rosterEntry?.classroom?.name ??
        (classNames.length > 0 ? classNames.join(", ") : null);

      return {
        id: att.id,
        examId: ex.id,
        examSlug: ex.slug,
        examTitle: ex.title,
        examMode: ex.mode,
        attemptNumber: att.attemptNumber,
        examCode: att.examCode,
        status: att.status,
        startedAt: att.startedAt,
        submittedAt: att.submittedAt,
        canViewScore: vis.canViewScore,
        canViewAnswers: vis.canViewAnswers,
        totalScore: vis.totalScore,
        maxPoints: vis.maxPoints,
        targetScale: scoringConfig?.targetScale ?? null,
        scoreHiddenReason: vis.scoreHiddenReason,
        className,
        classNames,
      };
    });

    const homeworkSubmissions = rawSubmissions.map((sub) => {
      const classNames = sub.homework.classes.map((c) => c.classroom.name);
      const className =
        sub.rosterEntry?.classroom?.name ??
        (classNames.length > 0 ? classNames.join(", ") : null);

      return {
        id: sub.id,
        homeworkId: sub.homework.id,
        homeworkSlug: sub.homework.slug,
        homeworkTitle: sub.homework.title,
        status: sub.status,
        isLate: sub.isLate,
        resubmitRequested: sub.resubmitRequested,
        submittedAt: sub.submittedAt,
        gradedAt: sub.gradedAt,
        score: sub.status === "GRADED" ? sub.score : null,
        maxScore: sub.homework.maxScore,
        teacherComment: sub.teacherComment,
        fileCount: sub._count.files,
        className,
        classNames,
      };
    });

    return NextResponse.json({ examAttempts, homeworkSubmissions });
  } catch (err) {
    console.error("GET /api/student/history error:", err);
    return NextResponse.json(
      { error: "Không tải được lịch sử làm bài." },
      { status: 500 }
    );
  }
}
