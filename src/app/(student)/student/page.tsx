"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AccountSettingsModal } from "@/components/ui/AccountSettingsModal";

interface JoinedClass {
  id: string;
  name: string;
  grade: string | null;
  academicYear: string | null;
  classCode: string;
  teacherName: string;
  rosterName: string;
}

interface StudentHomework {
  id: string;
  slug: string;
  title: string;
  deadline: string | null;
  maxScore: number;
  classNames: string[];
  statusLabel: string;
  submissionStatus: string | null;
  score: number | null;
}

interface StudentExam {
  id: string;
  slug: string;
  title: string;
  durationMinutes: number;
  totalPoints: number;
  openAt: string | null;
  closeAt: string | null;
  classNames: string[];
  statusLabel: string;
  attemptStatus: string | null;
  totalScore: number | null;
}

function homeworkBadgeClass(label: string) {
  if (label === "Đã chấm") return "bg-emerald-50 text-emerald-700";
  if (label === "Yêu cầu nộp lại") return "bg-red-50 text-red-700";
  if (label === "Đã nộp" || label === "Nộp muộn") return "bg-blue-50 text-blue-700";
  return "bg-slate-100 text-slate-600";
}

function examBadgeClass(label: string) {
  if (label === "Đã chấm") return "bg-emerald-50 text-emerald-700";
  if (label === "Đang làm dở") return "bg-amber-50 text-amber-700";
  if (label === "Đã nộp") return "bg-blue-50 text-blue-700";
  return "bg-slate-100 text-slate-600";
}

export default function StudentDashboardPage() {
  const [classes, setClasses] = useState<JoinedClass[]>([]);
  const [homeworks, setHomeworks] = useState<StudentHomework[]>([]);
  const [exams, setExams] = useState<StudentExam[]>([]);
  const [accountFullName, setAccountFullName] = useState<string | null>(null);
  const [dismissNamePrompt, setDismissNamePrompt] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [dashRes, meRes] = await Promise.all([
        fetch("/api/student/dashboard", { cache: "no-store" }),
        fetch("/api/auth/me", { cache: "no-store" }),
      ]);
      const data = await dashRes.json().catch(() => ({}));
      const meData = await meRes.json().catch(() => ({}));
      if (meRes.ok && meData?.user?.fullName) {
        setAccountFullName(String(meData.user.fullName));
      }
      if (!dashRes.ok) {
        setError(data.error ?? "Không tải được bảng điều khiển.");
        return;
      }
      setClasses(data.classes ?? []);
      setHomeworks(data.homeworks ?? []);
      setExams(data.exams ?? []);
    } catch {
      setError("Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hasPlaceholderName = Boolean(
    accountFullName && /^Học sinh\s+\d+/i.test(accountFullName.trim())
  );

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      {hasPlaceholderName && !dismissNamePrompt && accountFullName && (
        <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300/80 bg-amber-50/75 p-4 dark:border-amber-400/30 dark:bg-amber-950/40">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
              Hãy cập nhật Họ và tên thật của bạn
            </p>
            <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
              Tài khoản của bạn đang dùng tên mặc định (<strong>{accountFullName}</strong>). Vui lòng đổi sang{" "}
              <strong>Họ và tên</strong> thật trước khi làm bài thi để giáo viên chấm điểm chính xác.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <AccountSettingsModal
              initialFullName={accountFullName}
              triggerLabel="Cập nhật Họ và tên"
              triggerClassName="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
              onUpdated={(updated) => {
                setAccountFullName(updated.fullName);
                void load();
              }}
            />
            <button
              type="button"
              onClick={() => setDismissNamePrompt(true)}
              className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-white/80 px-3.5 py-2 text-sm font-medium text-amber-900 hover:bg-white dark:border-amber-400/30 dark:bg-slate-900/60 dark:text-amber-200 dark:hover:bg-slate-800"
            >
              Để sau
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Tổng quan Học sinh</h1>
          <p className="text-sm text-slate-500 dark:text-slate-300">
            Theo dõi lớp học, bài tập về nhà và các kỳ thi trực tuyến của bạn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/student/history"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            Lịch sử làm bài
          </Link>
          <Link
            href="/student/classes/join"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            + Tham gia lớp mới
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải dữ liệu học tập...
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Lớp học đã tham gia ({classes.length})
            </h2>
            {classes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
                Bạn chưa tham gia lớp học nào.{" "}
                <Link href="/student/classes/join" className="font-medium text-blue-600 hover:underline">
                  Nhập mã lớp để xác nhận tên của bạn ngay
                </Link>
                .
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {classes.map((c) => (
                  <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900">{c.name}</h3>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                        {c.classCode}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Giáo viên: {c.teacherName}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Học sinh trong danh sách: <strong>{c.rosterName}</strong>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900">
                Bài tập được giao ({homeworks.length})
              </h2>
              {homeworks.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                  Chưa có bài tập nào được giao.
                </div>
              ) : (
                <div className="space-y-3">
                  {homeworks.map((hw) => (
                    <article
                      key={hw.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/bt/${hw.slug}`}
                            className="font-semibold text-slate-900 hover:text-blue-600"
                          >
                            {hw.title}
                          </Link>
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-medium ${homeworkBadgeClass(
                              hw.statusLabel
                            )}`}
                          >
                            {hw.statusLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Lớp: {hw.classNames.join(", ")}
                          {hw.deadline
                            ? ` · Hạn: ${new Date(hw.deadline).toLocaleString("vi-VN")}`
                            : ""}
                          {hw.score !== null ? ` · Điểm: ${hw.score}/${hw.maxScore}` : ""}
                        </p>
                      </div>
                      <Link
                        href={`/bt/${hw.slug}`}
                        className="inline-flex min-h-[42px] shrink-0 items-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {hw.statusLabel === "Chưa nộp" || hw.statusLabel === "Yêu cầu nộp lại"
                          ? "Làm bài"
                          : "Xem bài"}
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-lg font-semibold text-slate-900">
                Đề thi được giao ({exams.length})
              </h2>
              {exams.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                  Chưa có đề thi nào đang mở.
                </div>
              ) : (
                <div className="space-y-3">
                  {exams.map((ex) => (
                    <article
                      key={ex.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/thi/${ex.slug}`}
                            className="font-semibold text-slate-900 hover:text-blue-600"
                          >
                            {ex.title}
                          </Link>
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-medium ${examBadgeClass(
                              ex.statusLabel
                            )}`}
                          >
                            {ex.statusLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Lớp: {ex.classNames.join(", ")} · {ex.durationMinutes} phút
                          {ex.totalScore !== null
                            ? ` · Điểm: ${ex.totalScore}/${ex.totalPoints}`
                            : ""}
                        </p>
                      </div>
                      <Link
                        href={`/thi/${ex.slug}`}
                        className="inline-flex min-h-[42px] shrink-0 items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                      >
                        {ex.statusLabel === "Đang làm dở"
                          ? "Làm tiếp"
                          : ex.statusLabel === "Chưa làm"
                            ? "Vào thi"
                            : "Chi tiết"}
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
