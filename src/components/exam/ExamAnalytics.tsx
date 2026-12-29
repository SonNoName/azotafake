"use client";

import { useMemo, useState } from "react";
import "katex/dist/katex.min.css";
import {
  BarChart3,
  Eye,
  FileSpreadsheet,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { AnswerResultDisplay } from "@/components/exam/AnswerResultDisplay";
import type { ExamAnalyticsSummary } from "@/lib/analytics";
import { renderLatexHtml } from "@/lib/latex";

export interface AnalyticsQuestionRow {
  id: string;
  orderIndex: number;
  type: string;
  promptHtml: string;
  points: number;
  options?: unknown;
  correctAnswer?: unknown;
  explanationHtml?: string | null;
}

export interface AnalyticsAnswerRow {
  id: string;
  questionId: string;
  answerData: unknown;
  isCorrect: boolean | null;
  pointsEarned: number | null;
  teacherFeedback: string | null;
}

export interface AnalyticsLogRow {
  id: string;
  eventType: string;
  durationSeconds: number | null;
  details: string | null;
  snapshotKey: string | null;
  snapshotUrl: string | null;
  createdAt: string;
}

export interface AnalyticsAttemptRow {
  id: string;
  examCode: string;
  attemptNumber: number;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  autoScore: number | null;
  manualScore: number | null;
  totalScore: number | null;
  violationCount: number;
  studentName: string;
  studentEmail: string | null;
  className: string | null;
  answers: AnalyticsAnswerRow[];
  logs: AnalyticsLogRow[];
}

export interface ExamAnalyticsData {
  exam: {
    id: string;
    slug: string;
    title: string;
    mode: string;
    totalPoints: number;
    targetScale: number | null;
    enableSupervision: boolean;
    requireWebcam: boolean;
    questions: AnalyticsQuestionRow[];
  };
  analytics: ExamAnalyticsSummary;
  attempts: AnalyticsAttemptRow[];
}

export interface ExamAnalyticsProps {
  initialData: ExamAnalyticsData;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  IN_PROGRESS: { label: "Đang làm", cls: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  SUBMITTED: { label: "Đã nộp", cls: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300" },
  GRADED: { label: "Đã chấm", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" },
};

const TYPE_LABEL: Record<string, string> = {
  MCQ: "Trắc nghiệm",
  TRUE_FALSE: "Đúng/Sai",
  SHORT_ANSWER: "Trả lời ngắn",
};

const LOG_LABEL: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát toàn màn hình",
  TAB_SWITCH: "Chuyển tab",
  WINDOW_BLUR: "Rời cửa sổ",
  COPY_ATTEMPT: "Sao chép / Chụp màn hình",
  SCREENSHOT_ATTEMPT: "Chụp ảnh màn hình / In đề",
  WEBCAM_SNAPSHOT: "Ảnh Webcam",
};

function isAttemptKicked(att: AnalyticsAttemptRow): boolean {
  return att.logs.some(
    (l) => typeof l.details === "string" && l.details.includes("[BỊ KICK]")
  );
}

export default function ExamAnalytics({ initialData }: ExamAnalyticsProps) {
  const data = initialData;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"details" | "supervision">("details");

  const selectedAttempt = useMemo(
    () => data.attempts.find((a) => a.id === selectedAttemptId) ?? null,
    [data.attempts, selectedAttemptId]
  );

  const openDrawer = (att: AnalyticsAttemptRow, tab: "details" | "supervision") => {
    setSelectedAttemptId(att.id);
    setDrawerTab(tab);
  };

  const filteredAttempts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.attempts.filter((att) => {
      if (statusFilter !== "ALL" && att.status !== statusFilter) return false;
      if (!q) return true;
      return (
        att.studentName.toLowerCase().includes(q) ||
        (att.className ?? "").toLowerCase().includes(q) ||
        att.examCode.toLowerCase().includes(q)
      );
    });
  }, [data.attempts, query, statusFilter]);

  const maxBucketCount = Math.max(
    1,
    ...data.analytics.histogram.map((b) => b.count)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Thống kê & Kết quả: {data.exam.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Tổng lượt thi: {data.analytics.totalAttempts} · Đã nộp: {data.analytics.completedAttempts} · Đang làm: {data.analytics.inProgressAttempts}
          </p>
        </div>
        <a
          href={`/api/exams/${data.exam.id}/export`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Xuất Excel
        </a>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Điểm trung bình</div>
          <div className="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">
            {data.analytics.avgScore}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Trung vị</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {data.analytics.medianScore}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Điểm cao nhất</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {data.analytics.maxScore}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Điểm thấp nhất</div>
          <div className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {data.analytics.minScore}
          </div>
        </div>
      </div>

      {/* Phổ điểm Bar Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Phổ điểm (Thang {data.analytics.scaleMax})
          </h2>
        </div>
        <div className="grid grid-cols-5 gap-3 sm:grid-cols-10">
          {data.analytics.histogram.map((b) => {
            const heightPct = Math.round((b.count / maxBucketCount) * 100);
            return (
              <div key={b.index} className="flex flex-col items-center">
                <div className="mb-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {b.count}
                </div>
                <div className="flex h-36 w-full items-end rounded-md bg-slate-100 p-1 dark:bg-slate-800">
                  <div
                    className="w-full rounded bg-blue-600 transition-all"
                    style={{ height: `${b.count > 0 ? Math.max(8, heightPct) : 0}%` }}
                    title={`${b.label}: ${b.count} bài (${b.percentage}%)`}
                  />
                </div>
                <div className="mt-1.5 text-center text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {b.label}
                </div>
                <div className="text-[10px] text-slate-400">{b.percentage}%</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Attempt List */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Danh sách bài làm ({filteredAttempts.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm học sinh, lớp, mã đề..."
                className="rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="GRADED">Đã chấm</option>
              <option value="IN_PROGRESS">Đang làm</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2.5">Học sinh</th>
                <th className="px-3 py-2.5">Lớp</th>
                <th className="px-3 py-2.5">Mã đề</th>
                <th className="px-3 py-2.5">Trạng thái</th>
                <th className="px-3 py-2.5">Điểm</th>
                <th className="px-3 py-2.5">Vi phạm</th>
                <th className="px-3 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAttempts.map((att) => {
                const badge = STATUS_BADGE[att.status] ?? {
                  label: att.status,
                  cls: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
                };
                const kicked = isAttemptKicked(att);
                return (
                  <tr key={att.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {att.studentName}
                      <div className="text-xs font-normal text-slate-500 dark:text-slate-400">
                        Lần #{att.attemptNumber}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{att.className || "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-300">{att.examCode}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {kicked && (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                            Bị kick do vi phạm
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-blue-700 dark:text-sky-300">
                      {att.totalScore !== null
                        ? att.totalScore
                        : att.autoScore !== null
                          ? att.autoScore
                          : "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          att.violationCount > 0 ? "text-amber-700 dark:text-amber-300" : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {att.violationCount > 0 && <ShieldAlert className="h-3.5 w-3.5" />}
                        {att.violationCount}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openDrawer(att, "details")}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-4 w-4" />
                          Chi tiết
                        </button>
                        <button
                          type="button"
                          onClick={() => openDrawer(att, "supervision")}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <ShieldAlert className="h-4 w-4" />
                          Giám sát ({att.logs.length})
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAttempts.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Chưa có bài làm nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Item Accuracy Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-slate-100">
          Thống kê tỉ lệ đúng theo câu hỏi
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-800 dark:text-slate-200">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <tr>
                <th className="px-3 py-2">Câu</th>
                <th className="px-3 py-2">Loại</th>
                <th className="px-3 py-2">Điểm</th>
                <th className="px-3 py-2">Đúng</th>
                <th className="px-3 py-2">Đúng 1 phần</th>
                <th className="px-3 py-2">Sai</th>
                <th className="px-3 py-2">Bỏ trống</th>
                <th className="px-3 py-2">Tỉ lệ đúng</th>
                <th className="px-3 py-2">Điểm TB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.analytics.questionStats.map((qs, idx) => (
                <tr key={qs.questionId} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="px-3 py-2 font-semibold">Câu {idx + 1}</td>
                  <td className="px-3 py-2 text-xs text-slate-600 dark:text-slate-400">
                    {TYPE_LABEL[qs.type] ?? qs.type}
                  </td>
                  <td className="px-3 py-2">{qs.points}</td>
                  <td className="px-3 py-2 text-emerald-700 dark:text-emerald-400">{qs.correctCount}</td>
                  <td className="px-3 py-2 text-amber-700 dark:text-amber-300">{qs.partialCount}</td>
                  <td className="px-3 py-2 text-rose-700 dark:text-rose-400">{qs.wrongCount}</td>
                  <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{qs.unansweredCount}</td>
                  <td className="px-3 py-2 font-semibold text-blue-700 dark:text-sky-300">
                    {qs.accuracyRate}%
                  </td>
                  <td className="px-3 py-2">{qs.avgPointsEarned}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Attempt Grading & Supervision Drawer */}
      {selectedAttempt && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
          <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-700">
              <div>
                <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                  <span>{selectedAttempt.studentName}</span>
                  {isAttemptKicked(selectedAttempt) && (
                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-950/60 dark:text-red-300">
                      Bị kick do vi phạm
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mã đề: {selectedAttempt.examCode} · Tổng điểm:{" "}
                  {selectedAttempt.totalScore ?? "Chưa có"} · Vi phạm:{" "}
                  {selectedAttempt.violationCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAttemptId(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex border-b border-slate-200 px-5 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setDrawerTab("details")}
                className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
                  drawerTab === "details"
                    ? "border-blue-600 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-slate-600 dark:text-slate-400"
                }`}
              >
                Chi tiết bài làm
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab("supervision")}
                className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
                  drawerTab === "supervision"
                    ? "border-blue-600 text-blue-600 dark:text-blue-400"
                    : "border-transparent text-slate-600 dark:text-slate-400"
                }`}
              >
                Nhật ký giám sát ({selectedAttempt.logs.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {drawerTab === "details" ? (
                <div className="space-y-4">
                  {data.exam.questions.map((q, idx) => {
                    const ans = selectedAttempt.answers.find((a) => a.questionId === q.id);

                    return (
                      <div
                        key={q.id}
                        className="rounded-lg border border-slate-200 p-4 dark:border-slate-700"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            Câu {idx + 1} ({TYPE_LABEL[q.type] ?? q.type} · {q.points} đ)
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              ans?.isCorrect === true
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : ans?.isCorrect === false
                                  ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                                  : "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                            }`}
                          >
                            {ans?.pointsEarned !== null && ans?.pointsEarned !== undefined
                              ? `${ans.pointsEarned}/${q.points} đ`
                              : "0 đ"}
                          </span>
                        </div>
                        {q.promptHtml && (
                          <div
                            className="prose prose-sm max-w-none text-slate-800 dark:prose-invert dark:text-slate-200 [&_img]:my-2 [&_img]:max-h-56 [&_img]:rounded"
                            dangerouslySetInnerHTML={{
                              __html: renderLatexHtml(q.promptHtml),
                            }}
                          />
                        )}
                        <AnswerResultDisplay
                          type={q.type}
                          options={q.options}
                          studentAnswer={ans?.answerData ?? null}
                          correctAnswer={q.correctAnswer}
                          showCorrectAnswer={
                            q.correctAnswer !== undefined || q.type === "TRUE_FALSE"
                          }
                          compact
                        />
                        {ans?.teacherFeedback && (
                          <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-200">
                            <span className="font-semibold">Nhận xét giáo viên: </span>
                            {ans.teacherFeedback}
                          </div>
                        )}
                        {q.explanationHtml && (
                          <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                            <div className="mb-1 font-semibold text-slate-800 dark:text-slate-100">
                              Lời giải:
                            </div>
                            <div
                              className="prose prose-sm max-w-none text-slate-700 dark:prose-invert dark:text-slate-200 [&_img]:my-2 [&_img]:max-h-56 [&_img]:rounded"
                              dangerouslySetInnerHTML={{
                                __html: renderLatexHtml(q.explanationHtml),
                              }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Webcam snapshots gallery */}
                  {selectedAttempt.logs.some((l) => l.snapshotUrl) && (
                    <div>
                      <h4 className="mb-2 text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                        Ảnh chụp Webcam
                      </h4>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {selectedAttempt.logs
                          .filter((l) => l.snapshotUrl)
                          .map((l) => (
                            <div
                              key={l.id}
                              className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={l.snapshotUrl!}
                                alt="Webcam snapshot"
                                className="h-28 w-full object-cover"
                              />
                              <div className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                                {new Date(l.createdAt).toLocaleTimeString("vi-VN")}
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Event Timeline */}
                  <div>
                    <h4 className="mb-2 text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
                      Dòng thời gian sự kiện
                    </h4>
                    {selectedAttempt.logs.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        Không ghi nhận vi phạm hay sự kiện giám sát nào.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {selectedAttempt.logs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700"
                          >
                            <div>
                              <div className="font-semibold text-slate-800 dark:text-slate-100">
                                {LOG_LABEL[l.eventType] ?? l.eventType}
                                {typeof l.durationSeconds === "number" && l.durationSeconds > 0
                                  ? ` (${l.durationSeconds}s)`
                                  : ""}
                              </div>
                              {l.details && (
                                <div className="mt-0.5 text-slate-600 dark:text-slate-300">{l.details}</div>
                              )}
                            </div>
                            <span className="shrink-0 text-slate-400">
                              {new Date(l.createdAt).toLocaleString("vi-VN")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
