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

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Tổng quan Giáo viên
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            Quản lý lớp học, giao bài tập và tổ chức kiểm tra trực tuyến.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/teacher/homework/new"
            className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            + Giao bài tập
          </Link>
          <Link
            href="/teacher/exams/new"
            className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400"
          >
            + Tạo đề thi
          </Link>
          <Link
            href="/teacher/classes"
            className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            + Tạo lớp học
          </Link>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/teacher/classes"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-blue-300 dark:border-white/12 dark:bg-slate-900/70 dark:hover:border-sky-400/50"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Số lớp
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">{classCount}</p>
        </Link>
        <Link
          href="/teacher/homework"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-blue-300 dark:border-white/12 dark:bg-slate-900/70 dark:hover:border-sky-400/50"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Bài tập
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
            {homeworkCount}
          </p>
        </Link>
        <Link
          href="/teacher/exams"
          className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-blue-300 dark:border-white/12 dark:bg-slate-900/70 dark:hover:border-sky-400/50"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Đề thi
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">{examCount}</p>
        </Link>
        <Link
          href="/teacher/homework"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5 transition hover:border-amber-300 dark:border-amber-500/30 dark:bg-amber-950/40 dark:hover:border-amber-400/50"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-amber-800 dark:text-amber-300">
            Bài tập chờ chấm
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-900 dark:text-amber-100">
            {pendingHomeworkSubmissions}
          </p>
          <p className="mt-1 text-xs text-amber-700 dark:text-amber-200">
            {pendingHomeworkSubmissions} bài nộp cần chấm điểm
          </p>
        </Link>
      </section>

      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/12 dark:bg-slate-900/70">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 dark:text-white">Lớp học gần đây</h2>
            <Link
              href="/teacher/classes"
              className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
            >
              Xem tất cả
            </Link>
          </div>
          {recentClasses.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Chưa có lớp học nào.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm dark:divide-white/10">
              {recentClasses.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5">
                  <Link
                    href={`/teacher/classes/${c.id}`}
                    className="font-medium text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-sky-400"
                  >
                    {c.name}
                  </Link>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {c.classCode} · {c._count.rosterEntries} HS
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/12 dark:bg-slate-900/70">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 dark:text-white">Bài tập gần đây</h2>
            <Link
              href="/teacher/homework"
              className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
            >
              Xem tất cả
            </Link>
          </div>
          {recentHomeworks.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Chưa có bài tập nào.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm dark:divide-white/10">
              {recentHomeworks.map((hw) => (
                <li key={hw.id} className="flex items-center justify-between gap-2 py-2.5">
                  <Link
                    href={`/teacher/homework/${hw.id}`}
                    className="truncate font-medium text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-sky-400"
                  >
                    {hw.title}
                  </Link>
                  <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                    {hw._count.submissions} bài nộp
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/12 dark:bg-slate-900/70">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900 dark:text-white">Đề thi gần đây</h2>
            <Link
              href="/teacher/exams"
              className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
            >
              Xem tất cả
            </Link>
          </div>
          {recentExams.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Chưa có đề thi nào.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm dark:divide-white/10">
              {recentExams.map((ex) => (
                <li key={ex.id} className="flex items-center justify-between gap-2 py-2.5">
                  <Link
                    href={`/teacher/exams/${ex.id}`}
                    className="truncate font-medium text-slate-800 hover:text-blue-600 dark:text-slate-100 dark:hover:text-sky-400"
                  >
                    {ex.title}
                  </Link>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {ex._count.attempts} lượt
                    </span>
                    <Link
                      href={`/teacher/exams/${ex.id}/results`}
                      className="text-blue-600 hover:underline dark:text-sky-400"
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
