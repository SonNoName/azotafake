"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import type { ClassExamReportData } from "@/lib/class-exam-report";

type CompletionFilter = "all" | "has_completed" | "missing" | "none";

export default function ClassExamReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [report, setReport] = useState<ClassExamReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState<CompletionFilter>("all");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/classes/${id}/exam-report`, {
        cache: "no-store",
      });
      const raw = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = {};
      }
      if (!res.ok) {
        setError(
          typeof data.error === "string"
            ? data.error
            : `Không tải được báo cáo (HTTP ${res.status}).`
        );
        return;
      }
      setReport(data as unknown as ClassExamReportData);
    } catch {
      setError("Không thể kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredStudents = useMemo(() => {
    if (!report) return [];
    const q = query.trim().toLowerCase();

    return report.students.filter((student) => {
      if (q && !student.fullName.toLowerCase().includes(q)) {
        return false;
      }

      if (selectedExamId !== "ALL") {
        const didSelected = student.completedExams.some(
          (e) => e.examId === selectedExamId
        );
        if (statusFilter === "has_completed") return didSelected;
        if (statusFilter === "missing" || statusFilter === "none") return !didSelected;
        return true;
      }

      if (statusFilter === "has_completed") return student.completedCount > 0;
      if (statusFilter === "missing") return student.missingExams.length > 0;
      if (statusFilter === "none") return student.completedCount === 0;
      return true;
    });
  }, [report, query, selectedExamId, statusFilter]);

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl p-6 text-sm text-slate-600 dark:text-slate-300">
        Đang tải báo cáo học sinh làm đề...
      </main>
    );
  }

  if (error || !report) {
    return (
      <main className="mx-auto max-w-6xl space-y-3 p-6">
        <Link
          href={`/teacher/classes/${id}`}
          className="inline-flex min-h-11 items-center text-sm font-medium text-blue-600 hover:underline dark:text-sky-400"
        >
          &larr; Quay lại lớp
        </Link>
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300"
        >
          <span>{error || "Không có dữ liệu báo cáo."}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-11 items-center rounded-lg border border-red-300 bg-white px-3.5 py-1.5 font-semibold text-red-700 hover:bg-red-100 dark:border-red-400/30 dark:bg-slate-900/70 dark:text-red-200 dark:hover:bg-slate-800"
          >
            Thử lại
          </button>
        </div>
      </main>
    );
  }

  const printDate = new Date().toLocaleDateString("vi-VN");

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-6 print:max-w-none print:p-0">
      {/* Top action bar (hidden when printing) */}
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div>
          <Link
            href={`/teacher/classes/${id}`}
            className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
          >
            &larr; Quay lại lớp {report.classroom.name}
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Danh sách học sinh đã làm đề — {report.classroom.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-300">
            Mã lớp: <span className="font-mono font-semibold">{report.classroom.classCode}</span> ·
            Sĩ số: {report.students.length} HS · Số đề của lớp: {report.exams.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 dark:bg-sky-600 dark:hover:bg-sky-500"
          >
            In danh sách (Print / PDF)
          </button>
          <a
            href={`/api/classes/${id}/exam-report?format=xlsx`}
            className="inline-flex min-h-11 items-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
          >
            Xuất Excel (.xlsx)
          </a>
        </div>
      </div>

      {/* Filters (hidden when printing) */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 dark:border-white/12 dark:bg-slate-900/70 print:hidden">
        <input
          type="search"
          aria-label="Tìm theo tên học sinh"
          placeholder="Tìm theo tên học sinh..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400"
        />
        <select
          aria-label="Lọc theo đề thi"
          value={selectedExamId}
          onChange={(e) => setSelectedExamId(e.target.value)}
          className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
        >
          <option value="ALL">Tất cả đề thi ({report.exams.length})</option>
          {report.exams.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Lọc theo trạng thái hoàn thành"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as CompletionFilter)}
          className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
        >
          <option value="all">Tất cả học sinh ({report.students.length})</option>
          <option value="has_completed">Đã làm bài</option>
          <option value="missing">Còn thiếu đề</option>
          <option value="none">Chưa làm đề nào</option>
        </select>
      </div>

      {/* Print-only header */}
      <div className="hidden border-b border-slate-400 pb-3 print:block">
        <h1 className="text-center text-lg font-bold uppercase text-black">
          BÁO CÁO DANH SÁCH HỌC SINH ĐÃ LÀM ĐỀ THI
        </h1>
        <p className="mt-1 text-center text-sm text-black">
          Lớp: <strong>{report.classroom.name}</strong> · Mã lớp:{" "}
          <strong>{report.classroom.classCode}</strong>
          {report.classroom.academicYear ? ` · Năm học: ${report.classroom.academicYear}` : ""} ·
          Ngày in: {printDate}
        </p>
      </div>

      {/* Printable Report Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-white/12 dark:bg-slate-900/70 print:overflow-visible print:rounded-none print:border-slate-400 print:bg-white">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600 dark:border-white/10 dark:bg-slate-950/50 dark:text-slate-300 print:border-slate-400 print:bg-slate-100 print:text-black">
              <th className="p-3 text-center">STT</th>
              <th className="p-3">Họ và tên</th>
              <th className="p-3 text-center">Số đề đã làm</th>
              <th className="p-3">Danh sách đề đã làm (Tên đề, điểm, ngày nộp)</th>
              <th className="p-3">Đề chưa làm</th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.map((student, idx) => {
              const visibleCompleted =
                selectedExamId === "ALL"
                  ? student.completedExams
                  : student.completedExams.filter((e) => e.examId === selectedExamId);

              const visibleMissing =
                selectedExamId === "ALL"
                  ? student.missingExams
                  : student.missingExams.filter((m) => m.examId === selectedExamId);

              return (
                <tr
                  key={student.rosterEntryId}
                  className="border-b border-slate-100 align-top last:border-none dark:border-white/8 print:border-slate-300"
                >
                  <td className="p-3 text-center text-slate-500 dark:text-slate-400 print:text-black">
                    {student.orderIndex || idx + 1}
                  </td>
                  <td className="p-3 font-medium text-slate-900 dark:text-slate-100 print:text-black">
                    <div>{student.fullName}</div>
                    {!student.isBound && (
                      <span className="text-xs font-normal text-slate-400 dark:text-slate-400 print:hidden">
                        Chưa liên kết TK
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-center font-semibold text-slate-800 dark:text-slate-100 print:text-black">
                    {student.completedCount}/{report.exams.length}
                  </td>
                  <td className="p-3">
                    {visibleCompleted.length === 0 ? (
                      <span className="text-xs italic text-slate-400 dark:text-slate-400 print:text-slate-600">
                        Chưa làm đề nào
                      </span>
                    ) : (
                      <ul className="space-y-1.5">
                        {visibleCompleted.map((item) => (
                          <li
                            key={item.attemptId}
                            className="flex flex-wrap items-center gap-1.5 text-xs"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-200 print:text-black">
                              {item.examTitle}:
                            </span>
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 print:border print:border-slate-400 print:bg-transparent print:text-black">
                              {item.score !== null ? `${item.score}/${item.maxPoints}` : "Đã nộp"}
                            </span>
                            {item.submittedAt && (
                              <span className="text-slate-500 dark:text-slate-400 print:text-black">
                                ({new Date(item.submittedAt).toLocaleString("vi-VN")})
                              </span>
                            )}
                            {item.wasKicked && (
                              <span className="rounded bg-red-50 px-1.5 py-0.5 font-semibold text-red-700 dark:bg-red-500/15 dark:text-rose-300 print:border print:border-red-600 print:bg-transparent print:text-black">
                                Bị kick
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="p-3 text-xs text-slate-600 dark:text-slate-300 print:text-black">
                    {report.exams.length === 0 ? (
                      "—"
                    ) : visibleMissing.length === 0 ? (
                      <span className="font-medium text-emerald-700 dark:text-emerald-300 print:text-black">
                        Đã làm đủ
                      </span>
                    ) : (
                      visibleMissing.map((m) => m.title).join(", ")
                    )}
                  </td>
                </tr>
              );
            })}

            {filteredStudents.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-500 dark:text-slate-400">
                  Không có học sinh nào khớp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Print-only signature footer */}
      <div className="hidden justify-between pt-8 text-sm text-black print:flex">
        <div>
          <p className="font-semibold">Tổng số hiển thị: {filteredStudents.length} học sinh</p>
        </div>
        <div className="text-center">
          <p className="italic">Ngày ..... tháng ..... năm ..........</p>
          <p className="mt-1 font-semibold">Giáo viên bộ môn</p>
          <p className="mt-12 text-xs text-slate-600">(Ký và ghi rõ họ tên)</p>
        </div>
      </div>
    </main>
  );
}
