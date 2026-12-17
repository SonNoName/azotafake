import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { computeExamAnalytics, resolveStudentDisplayName } from "@/lib/analytics";
import ExamAnalytics, { type ExamAnalyticsData } from "@/components/exam/ExamAnalytics";
import type { ExamScoringConfig } from "@/lib/types/exam";

export default async function TeacherExamResultsPage(props: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSessionUser();
  if (!session || session.role !== "TEACHER") {
    redirect("/login");
  }

  const { id } = await props.params;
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
    notFound();
  }

  const scoringConfig = (exam.scoringConfig as ExamScoringConfig | null) ?? null;
  const maxScale =
    scoringConfig?.targetScale && scoringConfig.targetScale > 0
      ? scoringConfig.targetScale
      : exam.totalPoints || undefined;

  const analytics = computeExamAnalytics(exam.attempts, exam.questions, { maxScale });

  const initialData: ExamAnalyticsData = {
    exam: {
      id: exam.id,
      slug: exam.slug,
      title: exam.title,
      mode: exam.mode,
      totalPoints: exam.totalPoints,
      targetScale: scoringConfig?.targetScale ?? null,
      enableSupervision: exam.enableSupervision,
      requireWebcam: exam.requireWebcam,
      questions: exam.questions.map((q) => ({
        id: q.id,
        orderIndex: q.orderIndex,
        type: q.type,
        promptHtml: q.promptHtml,
        points: q.points,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanationHtml: q.explanationHtml,
      })),
    },
    analytics,
    attempts: exam.attempts.map((att) => ({
      id: att.id,
      examCode: att.examCode,
      attemptNumber: att.attemptNumber,
      status: att.status,
      startedAt: att.startedAt.toISOString(),
      submittedAt: att.submittedAt ? att.submittedAt.toISOString() : null,
      autoScore: att.autoScore,
      manualScore: att.manualScore,
      totalScore: att.totalScore,
      violationCount: att.violationCount,
      studentName: resolveStudentDisplayName(att),
      studentEmail: att.student?.email ?? null,
      className: att.rosterEntry?.classroom?.name ?? null,
      answers: att.answers.map((a) => ({
        id: a.id,
        questionId: a.questionId,
        answerData: a.answerData,
        isCorrect: a.isCorrect,
        pointsEarned: a.pointsEarned,
        teacherFeedback: a.teacherFeedback,
      })),
      logs: att.logs.map((l) => ({
        id: l.id,
        eventType: l.eventType,
        durationSeconds: l.durationSeconds,
        details: l.details,
        snapshotKey: l.snapshotKey,
        snapshotUrl: l.snapshotKey
          ? `/api/files/${l.snapshotKey.split("/").map(encodeURIComponent).join("/")}`
          : null,
        createdAt: l.createdAt.toISOString(),
      })),
    })),
  };

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-4">
        <Link
          href="/teacher/exams"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách đề thi
        </Link>
      </div>
      <ExamAnalytics initialData={initialData} />
    </main>
  );
}
