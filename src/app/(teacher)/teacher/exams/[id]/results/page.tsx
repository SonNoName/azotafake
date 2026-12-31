import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { prisma } from "@/lib/db";
import {
  computeExamAnalytics,
  deduplicateLatestGuestAttempts,
  resolveStudentDisplayName,
} from "@/lib/analytics";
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
  const ownedExam = await prisma.exam.findFirst({
    where: { id, teacherId: session.userId },
    select: { id: true },
  });
  if (!ownedExam) {
    notFound();
  }

  await finalizeExpiredAttempts({ examId: id });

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
          logs: { orderBy: { createdAt: "desc" }, take: 50 },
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

  const dedupedAttempts = deduplicateLatestGuestAttempts(exam.attempts);
  const analytics = computeExamAnalytics(dedupedAttempts, exam.questions, { maxScale });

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
    attempts: dedupedAttempts.map((att) => ({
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
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách đề thi
        </Link>
      </div>
      <ExamAnalytics initialData={initialData} />

      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            Tổng hợp vi phạm giám sát (Báo về nhà trường)
          </h2>
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            {initialData.attempts.filter((a) => a.violationCount > 0).length} thí sinh có vi phạm
          </span>
        </div>

        {initialData.attempts.filter((a) => a.violationCount > 0).length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Không ghi nhận thí sinh nào vi phạm quy chế giám sát trong kỳ thi này.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">Học sinh</th>
                  <th className="px-3 py-2">Lớp</th>
                  <th className="px-3 py-2">Mã đề</th>
                  <th className="px-3 py-2">Số lần vi phạm</th>
                  <th className="px-3 py-2">Chi tiết ghi nhận báo nhà trường</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {initialData.attempts
                  .filter((a) => a.violationCount > 0)
                  .map((att) => (
                    <tr key={att.id}>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                        {att.studentName}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                        {att.className || "—"}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300">{att.examCode}</td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          {att.violationCount} lần
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                        {att.logs.length > 0
                          ? att.logs
                              .slice(0, 5)
                              .map((l) => l.details || l.eventType)
                              .join(" • ")
                          : "Đã ghi nhận vi phạm giám sát"}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
