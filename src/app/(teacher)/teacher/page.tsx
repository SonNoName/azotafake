import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function TeacherDashboardPage() {
  const user = await getSessionUser();
  if (!user || user.role !== "TEACHER") {
    redirect(user ? "/student" : "/login");
  }

  const [
    classCount,
    homeworkCount,
    examCount,
    pendingHomeworkSubmissions,
    pendingExamAttempts,
    recentClasses,
    recentHomeworks,
    recentExams,
  ] = await Promise.all([
    prisma.classroom.count({ where: { teacherId: user.userId } }),
    prisma.homework.count({ where: { teacherId: user.userId } }),
    prisma.exam.count({ where: { teacherId: user.userId } }),
    prisma.homeworkSubmission.count({
      where: {
        homework: { teacherId: user.userId },
        status: { in: ["SUBMITTED", "LATE"] },
      },
    }),
    prisma.examAttempt.count({
      where: {
        exam: { teacherId: user.userId },
        status: "SUBMITTED",
      },
    }),
    prisma.classroom.findMany({
      where: { teacherId: user.userId },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { _count: { select: { rosterEntries: true } } },
    }),
    prisma.homework.findMany({
      where: { teacherId: user.userId },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { _count: { select: { submissions: true } } },
    }),
    prisma.exam.findMany({
      where: { teacherId: user.userId },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { _count: { select: { questions: true, attempts: true } } },
    }),
  ]);

  const pendingGradingCount = pendingHomeworkSubmissions + pendingExamAttempts;

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan Giáo viên</h1>
          <p className="text-sm text-slate-500">
            Quản lý lớp học, giao bài tập và tổ chức kiểm tra trực tuyến.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/teacher/homework/new"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            + Giao bài tập
          </Link>
          <Link
            href="/teacher/exams/new"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            + Tạo đề thi
          </Link>
          <Link
            href="/teacher/classes"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            + Tạo lớp học
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/teacher/classes"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-blue-300"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Số lớp</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{classCount}</p>
        </Link>
        <Link
          href="/teacher/homework"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-blue-300"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Bài tập</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{homeworkCount}</p>
        </Link>
        <Link
          href="/teacher/exams"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-blue-300"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Đề thi</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{examCount}</p>
        </Link>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-amber-800">Bài chờ chấm</p>
          <p className="mt-2 text-3xl font-bold text-amber-900">{pendingGradingCount}</p>
          <p className="mt-1 text-xs text-amber-700">
            {pendingHomeworkSubmissions} bài tập · {pendingExamAttempts} bài thi tự luận
          </p>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Lớp học gần đây</h2>
            <Link href="/teacher/classes" className="text-xs font-medium text-blue-600 hover:underline">
              Xem tất cả
            </Link>
          </div>
          {recentClasses.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có lớp học nào.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {recentClasses.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5">
                  <Link href={`/teacher/classes/${c.id}`} className="font-medium text-slate-800 hover:text-blue-600">
                    {c.name}
                  </Link>
                  <span className="text-xs text-slate-500">
                    {c.classCode} · {c._count.rosterEntries} HS
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Bài tập gần đây</h2>
            <Link href="/teacher/homework" className="text-xs font-medium text-blue-600 hover:underline">
              Xem tất cả
            </Link>
          </div>
          {recentHomeworks.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có bài tập nào.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {recentHomeworks.map((hw) => (
                <li key={hw.id} className="flex items-center justify-between gap-2 py-2.5">
                  <Link
                    href={`/teacher/homework/${hw.id}`}
                    className="truncate font-medium text-slate-800 hover:text-blue-600"
                  >
                    {hw.title}
                  </Link>
                  <span className="shrink-0 text-xs text-slate-500">
                    {hw._count.submissions} bài nộp
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Đề thi gần đây</h2>
            <Link href="/teacher/exams" className="text-xs font-medium text-blue-600 hover:underline">
              Xem tất cả
            </Link>
          </div>
          {recentExams.length === 0 ? (
            <p className="text-sm text-slate-500">Chưa có đề thi nào.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {recentExams.map((ex) => (
                <li key={ex.id} className="flex items-center justify-between gap-2 py-2.5">
                  <Link
                    href={`/teacher/exams/${ex.id}`}
                    className="truncate font-medium text-slate-800 hover:text-blue-600"
                  >
                    {ex.title}
                  </Link>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    <span className="text-slate-500">{ex._count.attempts} lượt</span>
                    <Link
                      href={`/teacher/exams/${ex.id}/results`}
                      className="text-blue-600 hover:underline"
                    >
                      Kết quả
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
