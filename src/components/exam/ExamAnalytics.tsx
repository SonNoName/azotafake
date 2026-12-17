"use client";

import { useMemo, useState } from "react";
import {
  BarChart3,
  Camera,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  PenLine,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import type { ExamAnalyticsSummary } from "@/lib/analytics";

export interface AnalyticsQuestionRow {
  id: string;
  orderIndex: number;
  type: string;
  promptHtml: string;
  points: number;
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
  IN_PROGRESS: { label: "Đang làm", cls: "bg-slate-100 text-slate-700" },
  SUBMITTED: { label: "Chờ chấm tự luận", cls: "bg-amber-100 text-amber-800" },
  GRADED: { label: "Đã chấm", cls: "bg-emerald-100 text-emerald-700" },
};

const TYPE_LABEL: Record<string, string> = {
  MCQ: "Trắc nghiệm",
  TRUE_FALSE: "Đúng/Sai",
  SHORT_ANSWER: "Trả lời ngắn",
  ESSAY: "Tự luận",
};

const LOG_LABEL: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát toàn màn hình",
  TAB_SWITCH: "Chuyển tab",
  WINDOW_BLUR: "Rời cửa sổ",
  COPY_ATTEMPT: "Thử sao chép/dán",
  WEBCAM_SNAPSHOT: "Ảnh Webcam",
};

function renderStudentAnswerSummary(data: unknown): string {
  if (data === null || data === undefined) return "Chưa trả lời";
  if (typeof data === "string") return data || "Chưa trả lời";
  if (typeof data === "object" && !Array.isArray(data)) {
    const rec = data as { text?: string; files?: Array<{ fileName: string; url: string }> };
    if ("text" in rec || "files" in rec) {
      const parts: string[] = [];
      if (rec.text) parts.push(rec.text);
      if (rec.files?.length) parts.push(`[${rec.files.length} tệp đính kèm]`);
      return parts.join(" ") || "Chưa trả lời";
    }
    return JSON.stringify(data);
  }
  return JSON.stringify(data);
}

export default function ExamAnalytics({ initialData }: ExamAnalyticsProps) {
  const [data, setData] = useState<ExamAnalyticsData>(initialData);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"grade" | "supervision">("grade");

  const [essayInputs, setEssayInputs] = useState<
    Record<string, { pointsEarned: string; teacherFeedback: string }>
  >({});
  const [savingGrade, setSavingGrade] = useState(false);
  const [gradeMessage, setGradeMessage] = useState<string | null>(null);

  const selectedAttempt = useMemo(
    () => data.attempts.find((a) => a.id === selectedAttemptId) ?? null,
    [data.attempts, selectedAttemptId]
  );

  const openDrawer = (att: AnalyticsAttemptRow, tab: "grade" | "supervision") => {
    setSelectedAttemptId(att.id);
    setDrawerTab(tab);
    setGradeMessage(null);
    const nextInputs: Record<string, { pointsEarned: string; teacherFeedback: string }> = {};
    for (const q of data.exam.questions) {
      if (q.type !== "ESSAY") continue;
      const ans = att.answers.find((a) => a.questionId === q.id);
      nextInputs[q.id] = {
        pointsEarned:
          typeof ans?.pointsEarned === "number" ? String(ans.pointsEarned) : "0",
        teacherFeedback: ans?.teacherFeedback ?? "",
      };
    }
    setEssayInputs(nextInputs);
  };

  const refreshResults = async () => {
    const res = await fetch(`/api/exams/${data.exam.id}/results`);
    if (res.ok) {
      const next = (await res.json()) as ExamAnalyticsData;
      setData(next);
    }
  };

  const handleSaveManualGrades = async () => {
    if (!selectedAttempt) return;
    setSavingGrade(true);
    setGradeMessage(null);
    try {
      const grades = Object.entries(essayInputs).map(([questionId, val]) => ({
        questionId,
        pointsEarned: Number(val.pointsEarned || 0),
        teacherFeedback: val.teacherFeedback || null,
      }));
      const res = await fetch(`/api/attempts/${selectedAttempt.id}/grade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grades }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setGradeMessage(payload.error || "Không thể lưu điểm.");
        return;
      }
      await refreshResults();
      setGradeMessage("Đã lưu điểm tự luận thành công.");
    } catch {
      setGradeMessage("Lỗi kết nối khi lưu điểm.");
    } finally {
      setSavingGrade(false);
    }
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
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Thống kê & Kết quả: {data.exam.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tổng lượt thi: {data.analytics.totalAttempts} · Đã nộp: {data.analytics.completedAttempts} · Đang làm: {data.analytics.inProgressAttempts}
          </p>
        </div>
        <a
          href={`/api/exams/${data.exam.id}/export`}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Xuất Excel
        </a>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Điểm trung bình</div>
          <div className="mt-1 text-2xl font-bold text-blue-600">
            {data.analytics.avgScore}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Trung vị</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {data.analytics.medianScore}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Điểm cao nhất</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">
            {data.analytics.maxScore}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Điểm thấp nhất</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">
            {data.analytics.minScore}
          </div>
        </div>
      </div>

      {/* Phổ điểm Bar Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-blue-600" />
          <h2 className="text-base font-bold text-slate-900">
            Phổ điểm (Thang {data.analytics.scaleMax})
          </h2>
        </div>
        <div className="grid grid-cols-5 gap-3 sm:grid-cols-10">
          {data.analytics.histogram.map((b) => {
            const heightPct = Math.round((b.count / maxBucketCount) * 100);
            return (
              <div key={b.index} className="flex flex-col items-center">
                <div className="mb-1 text-xs font-semibold text-slate-700">
                  {b.count}
                </div>
                <div className="flex h-36 w-full items-end rounded-md bg-slate-100 p-1">
                  <div
                    className="w-full rounded bg-blue-600 transition-all"
                    style={{ height: `${b.count > 0 ? Math.max(8, heightPct) : 0}%` }}
                    title={`${b.label}: ${b.count} bài (${b.percentage}%)`}
                  />
                </div>
                <div className="mt-1.5 text-center text-[11px] font-medium text-slate-600">
                  {b.label}
                </div>
                <div className="text-[10px] text-slate-400">{b.percentage}%</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Attempt List */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">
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
                className="rounded-lg border border-slate-300 py-1.5 pr-3 pl-9 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="SUBMITTED">Chờ chấm tự luận</option>
              <option value="GRADED">Đã chấm</option>
              <option value="IN_PROGRESS">Đang làm</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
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
            <tbody className="divide-y divide-slate-100">
              {filteredAttempts.map((att) => {
                const badge = STATUS_BADGE[att.status] ?? {
                  label: att.status,
                  cls: "bg-slate-100 text-slate-700",
                };
                const hasEssay = data.exam.questions.some((q) => q.type === "ESSAY");
                return (
                  <tr key={att.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {att.studentName}
                      <div className="text-xs font-normal text-slate-500">
                        Lần #{att.attemptNumber}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{att.className || "—"}</td>
                    <td className="px-3 py-2.5 font-mono text-xs">{att.examCode}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-blue-700">
                      {att.totalScore !== null
                        ? att.totalScore
                        : att.autoScore !== null
                          ? `${att.autoScore} (TN)`
                          : "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          att.violationCount > 0 ? "text-amber-700" : "text-slate-500"
                        }`}
                      >
                        {att.violationCount > 0 && <ShieldAlert className="h-3.5 w-3.5" />}
                        {att.violationCount}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDrawer(att, "grade")}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {hasEssay ? (
                            <PenLine className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          {hasEssay ? "Chấm / Xem" : "Chi tiết"}
                        </button>
                        <button
                          type="button"
                          onClick={() => openDrawer(att, "supervision")}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          Giám sát ({att.logs.length})
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredAttempts.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500">
                    Chưa có bài làm nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Item Accuracy Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-base font-bold text-slate-900">
          Thống kê tỉ lệ đúng theo câu hỏi
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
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
            <tbody className="divide-y divide-slate-100">
              {data.analytics.questionStats.map((qs, idx) => (
                <tr key={qs.questionId} className="hover:bg-slate-50">
                  <td className="px-3 py-2 font-semibold">Câu {idx + 1}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">
                    {TYPE_LABEL[qs.type] ?? qs.type}
                  </td>
                  <td className="px-3 py-2">{qs.points}</td>
                  <td className="px-3 py-2 text-emerald-700">{qs.correctCount}</td>
                  <td className="px-3 py-2 text-amber-700">{qs.partialCount}</td>
                  <td className="px-3 py-2 text-rose-700">{qs.wrongCount}</td>
                  <td className="px-3 py-2 text-slate-500">{qs.unansweredCount}</td>
                  <td className="px-3 py-2 font-semibold text-blue-700">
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
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedAttempt.studentName}
                </h3>
                <p className="text-xs text-slate-500">
                  Mã đề: {selectedAttempt.examCode} · Tổng điểm:{" "}
                  {selectedAttempt.totalScore ?? "Chưa có"} · Vi phạm:{" "}
                  {selectedAttempt.violationCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAttemptId(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex border-b border-slate-200 px-5">
              <button
                type="button"
                onClick={() => setDrawerTab("grade")}
                className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
                  drawerTab === "grade"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-600"
                }`}
              >
                Chi tiết & Chấm tự luận
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab("supervision")}
                className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
                  drawerTab === "supervision"
                    ? "border-blue-600 text-blue-600"
                    : "border-transparent text-slate-600"
                }`}
              >
                Nhật ký giám sát & Webcam ({selectedAttempt.logs.length})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {drawerTab === "grade" ? (
                <div className="space-y-4">
                  {data.exam.questions.map((q, idx) => {
                    const ans = selectedAttempt.answers.find((a) => a.questionId === q.id);
                    const isEssay = q.type === "ESSAY";
                    const essayObj =
                      isEssay &&
                      ans?.answerData &&
                      typeof ans.answerData === "object" &&
                      !Array.isArray(ans.answerData)
                        ? (ans.answerData as {
                            text?: string;
                            files?: Array<{ fileName: string; url: string }>;
                          })
                        : null;

                    return (
                      <div
                        key={q.id}
                        className="rounded-lg border border-slate-200 p-4"
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900">
                            Câu {idx + 1} ({TYPE_LABEL[q.type] ?? q.type} · {q.points} đ)
                          </span>
                          <span className="text-xs font-semibold text-blue-700">
                            {ans?.pointsEarned !== null && ans?.pointsEarned !== undefined
                              ? `${ans.pointsEarned}/${q.points} đ`
                              : "Chưa chấm"}
                          </span>
                        </div>
                        <div className="rounded bg-slate-50 p-2.5 text-xs text-slate-700">
                          <span className="font-semibold">Bài làm: </span>
                          {renderStudentAnswerSummary(ans?.answerData)}
                        </div>
                        {essayObj?.files && essayObj.files.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {essayObj.files.map((f, fIdx) => (
                              <a
                                key={fIdx}
                                href={f.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:underline"
                              >
                                <Download className="h-3 w-3" />
                                {f.fileName}
                              </a>
                            ))}
                          </div>
                        )}
                        {isEssay && (
                          <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-600">
                                Điểm (tối đa {q.points})
                              </label>
                              <input
                                type="number"
                                step="0.25"
                                min={0}
                                max={q.points}
                                value={essayInputs[q.id]?.pointsEarned ?? "0"}
                                onChange={(e) =>
                                  setEssayInputs((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      pointsEarned: e.target.value,
                                      teacherFeedback: prev[q.id]?.teacherFeedback ?? "",
                                    },
                                  }))
                                }
                                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-medium text-slate-600">
                                Nhận xét giáo viên
                              </label>
                              <input
                                type="text"
                                value={essayInputs[q.id]?.teacherFeedback ?? ""}
                                onChange={(e) =>
                                  setEssayInputs((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      pointsEarned: prev[q.id]?.pointsEarned ?? "0",
                                      teacherFeedback: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="Nhận xét bài tự luận..."
                                className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm"
                              />
                            </div>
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
                      <h4 className="mb-2 text-xs font-bold uppercase text-slate-600">
                        Ảnh chụp Webcam
                      </h4>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {selectedAttempt.logs
                          .filter((l) => l.snapshotUrl)
                          .map((l) => (
                            <div
                              key={l.id}
                              className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={l.snapshotUrl!}
                                alt="Webcam snapshot"
                                className="h-28 w-full object-cover"
                              />
                              <div className="px-2 py-1 text-[11px] text-slate-600">
                                {new Date(l.createdAt).toLocaleTimeString("vi-VN")}
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Event Timeline */}
                  <div>
                    <h4 className="mb-2 text-xs font-bold uppercase text-slate-600">
                      Dòng thời gian sự kiện
                    </h4>
                    {selectedAttempt.logs.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        Không ghi nhận vi phạm hay sự kiện giám sát nào.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {selectedAttempt.logs.map((l) => (
                          <div
                            key={l.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                          >
                            <div>
                              <div className="font-semibold text-slate-800">
                                {LOG_LABEL[l.eventType] ?? l.eventType}
                                {typeof l.durationSeconds === "number" && l.durationSeconds > 0
                                  ? ` (${l.durationSeconds}s)`
                                  : ""}
                              </div>
                              {l.details && (
                                <div className="mt-0.5 text-slate-600">{l.details}</div>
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

            {drawerTab === "grade" &&
              data.exam.questions.some((q) => q.type === "ESSAY") && (
                <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
                  <div className="text-xs text-emerald-700">
                    {gradeMessage && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {gradeMessage}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={savingGrade}
                    onClick={() => void handleSaveManualGrades()}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {savingGrade ? "Đang lưu..." : "Lưu điểm tự luận"}
                  </button>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
