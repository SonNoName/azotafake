"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const res = await fetch("/api/student/dashboard", { cache: "no-store" });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(data.error ?? "Không tải được bảng điều khiển.");
          return;
        }
        setClasses(data.classes ?? []);
        setHomeworks(data.homeworks ?? []);
        setExams(data.exams ?? []);
      } catch {
        if (active) setError("Lỗi kết nối máy chủ.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan Học sinh</h1>
          <p className="text-sm text-slate-500">
            Theo dõi lớp học, bài tập về nhà và các kỳ thi trực tuyến của bạn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/student/history"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Lịch sử làm bài
          </Link>
          <Link
            href="/student/classes/join"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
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
