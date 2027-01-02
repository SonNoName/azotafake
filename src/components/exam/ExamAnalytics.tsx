"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import "katex/dist/katex.min.css";
import {
  BarChart3,
  Clock,
  Eye,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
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

export interface McqOptionDistribution {
  key: string;
  count: number;
  percent: number;
  isCorrect: boolean;
}

export interface TrueFalseStatementStat {
  key: string;
  correctCount: number;
  totalAnswered: number;
  accuracyRate: number;
}

export interface QuestionBreakdownItem {
  questionId: string;
  questionNumber: number;
  orderIndex: number;
  type: string;
  points: number;
  promptHtml: string;
  totalSubmitted: number;
  correctCount: number;
  partialCount: number;
  wrongCount: number;
  unansweredCount: number;
  correctRate: number;
  wrongRate: number;
  unansweredRate: number;
  mcqOptions?: McqOptionDistribution[];
  trueFalseStatements?: TrueFalseStatementStat[];
}

function extractMcqSelectionKey(raw: unknown): string {
  if (typeof raw === "string") return raw.trim().toUpperCase();
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const candidate = rec.selected ?? rec.key ?? rec.answer ?? "";
    return typeof candidate === "string" || typeof candidate === "number"
      ? String(candidate).trim().toUpperCase()
      : "";
  }
  return "";
}

function extractBooleanMap(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const target =
    obj.answers && typeof obj.answers === "object" && !Array.isArray(obj.answers)
      ? (obj.answers as Record<string, unknown>)
      : obj;
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(target)) {
    if (typeof v === "boolean") out[k.trim().toLowerCase()] = v;
  }
  return out;
}

function isNonEmptyResponse(answerData: unknown): boolean {
  if (answerData === null || answerData === undefined) return false;
  if (typeof answerData === "string") return answerData.trim().length > 0;
  if (typeof answerData === "number" || typeof answerData === "boolean") return true;
  if (Array.isArray(answerData)) return answerData.length > 0;
  if (typeof answerData === "object") {
    const rec = answerData as Record<string, unknown>;
    if ("text" in rec || "files" in rec) {
      const hasText = typeof rec.text === "string" && rec.text.trim().length > 0;
      const hasFiles = Array.isArray(rec.files) && rec.files.length > 0;
      return hasText || hasFiles;
    }
    return Object.keys(rec).length > 0;
  }
  return false;
}

export function computeQuestionBreakdown(
  questions: AnalyticsQuestionRow[],
  attempts: AnalyticsAttemptRow[]
): QuestionBreakdownItem[] {
  const orderedQuestions = [...questions].sort((a, b) => a.orderIndex - b.orderIndex);
  const submittedAttempts = attempts.filter((a) => a.status !== "IN_PROGRESS");
  const totalSubmitted = submittedAttempts.length;

  const answerLookupByAttempt = submittedAttempts.map((att) => {
    const map = new Map<string, AnalyticsAnswerRow>();
    for (const a of att.answers) {
      map.set(a.questionId, a);
    }
    return map;
  });

  return orderedQuestions.map((q, idx) => {
    let correctCount = 0;
    let partialCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;

    let mcqKeys: string[] = [];
    const mcqCounts = new Map<string, number>();
    let expectedMcqKey = "";

    let tfKeys: string[] = [];
    const tfExpectedMap = new Map<string, boolean>();
    const tfCorrectCounts = new Map<string, number>();
    const tfAnsweredCounts = new Map<string, number>();

    if (q.type === "MCQ") {
      expectedMcqKey =
        typeof q.correctAnswer === "string"
          ? q.correctAnswer.trim().toUpperCase()
          : "";
      if (Array.isArray(q.options) && q.options.length > 0) {
        mcqKeys = q.options
          .map((o) =>
            o && typeof o === "object" && typeof (o as { key?: unknown }).key === "string"
              ? (o as { key: string }).key.trim().toUpperCase()
              : ""
          )
          .filter(Boolean);
      }
      if (mcqKeys.length === 0) {
        mcqKeys = ["A", "B", "C", "D"];
      }
      for (const k of mcqKeys) mcqCounts.set(k, 0);
    } else if (q.type === "TRUE_FALSE") {
      const expectedFromAnswer = extractBooleanMap(q.correctAnswer);
      if (Array.isArray(q.options)) {
        for (const item of q.options) {
          if (!item || typeof item !== "object") continue;
          const rec = item as { key?: unknown; isTrue?: unknown };
          if (typeof rec.key !== "string") continue;
          const k = rec.key.trim().toLowerCase();
          if (!k) continue;
          tfKeys.push(k);
          if (typeof expectedFromAnswer[k] === "boolean") {
            tfExpectedMap.set(k, expectedFromAnswer[k]);
          } else if (typeof rec.isTrue === "boolean") {
            tfExpectedMap.set(k, rec.isTrue);
          }
        }
      }
      if (tfKeys.length === 0) {
        tfKeys = Object.keys(expectedFromAnswer);
        for (const k of tfKeys) tfExpectedMap.set(k, expectedFromAnswer[k]);
      }
      if (tfKeys.length === 0) {
        tfKeys = ["a", "b", "c", "d"];
      }
      for (const k of tfKeys) {
        tfCorrectCounts.set(k, 0);
        tfAnsweredCounts.set(k, 0);
      }
    }

    for (const ansMap of answerLookupByAttempt) {
      const ans = ansMap.get(q.id);
      if (q.type === "MCQ") {
        const chosen = extractMcqSelectionKey(ans?.answerData);
        if (!chosen) {
          unansweredCount++;
          continue;
        }
        mcqCounts.set(chosen, (mcqCounts.get(chosen) ?? 0) + 1);
        if (!mcqKeys.includes(chosen)) mcqKeys.push(chosen);
        const isRight =
          ans?.isCorrect === true ||
          (ans?.isCorrect == null && Boolean(expectedMcqKey) && chosen === expectedMcqKey);
        if (isRight) {
          correctCount++;
        } else {
          wrongCount++;
        }
      } else if (q.type === "TRUE_FALSE") {
        const studentMap = extractBooleanMap(ans?.answerData);
        const answeredAny = tfKeys.some((k) => typeof studentMap[k] === "boolean");
        if (!answeredAny) {
          unansweredCount++;
          continue;
        }

        let matchedStatements = 0;
        for (const k of tfKeys) {
          if (typeof studentMap[k] === "boolean") {
            tfAnsweredCounts.set(k, (tfAnsweredCounts.get(k) ?? 0) + 1);
            if (tfExpectedMap.has(k) && studentMap[k] === tfExpectedMap.get(k)) {
              matchedStatements++;
              tfCorrectCounts.set(k, (tfCorrectCounts.get(k) ?? 0) + 1);
            }
          }
        }

        if (ans?.isCorrect === true || (tfExpectedMap.size > 0 && matchedStatements === tfKeys.length)) {
          correctCount++;
        } else if (
          (typeof ans?.pointsEarned === "number" && ans.pointsEarned > 0) ||
          matchedStatements > 0
        ) {
          partialCount++;
        } else {
          wrongCount++;
        }
      } else {
        if (!isNonEmptyResponse(ans?.answerData)) {
          unansweredCount++;
          continue;
        }
        if (ans?.isCorrect === true) {
          correctCount++;
        } else if (
          typeof ans?.pointsEarned === "number" &&
          ans.pointsEarned > 0 &&
          q.points > 0 &&
          ans.pointsEarned < q.points - 1e-6
        ) {
          partialCount++;
        } else {
          wrongCount++;
        }
      }
    }

    const correctRate =
      totalSubmitted > 0 ? Math.round((correctCount / totalSubmitted) * 100) : 0;
    const wrongRate =
      totalSubmitted > 0 ? Math.round((wrongCount / totalSubmitted) * 100) : 0;
    const unansweredRate =
      totalSubmitted > 0 ? Math.round((unansweredCount / totalSubmitted) * 100) : 0;

    return {
      questionId: q.id,
      questionNumber: idx + 1,
      orderIndex: q.orderIndex,
      type: q.type,
      points: q.points,
      promptHtml: q.promptHtml,
      totalSubmitted,
      correctCount,
      partialCount,
      wrongCount,
      unansweredCount,
      correctRate,
      wrongRate,
      unansweredRate,
      mcqOptions:
        q.type === "MCQ"
          ? mcqKeys.map((key) => {
              const count = mcqCounts.get(key) ?? 0;
              return {
                key,
                count,
                percent: totalSubmitted > 0 ? Math.round((count / totalSubmitted) * 100) : 0,
                isCorrect: Boolean(expectedMcqKey && key === expectedMcqKey),
              };
            })
          : undefined,
      trueFalseStatements:
        q.type === "TRUE_FALSE"
          ? tfKeys.map((key) => {
              const stmtCorrect = tfCorrectCounts.get(key) ?? 0;
              const stmtAnswered = tfAnsweredCounts.get(key) ?? 0;
              return {
                key,
                correctCount: stmtCorrect,
                totalAnswered: stmtAnswered,
                accuracyRate:
                  totalSubmitted > 0
                    ? Math.round((stmtCorrect / totalSubmitted) * 100)
                    : 0,
              };
            })
          : undefined,
    };
  });
}

export default function ExamAnalytics({ initialData }: ExamAnalyticsProps) {
  const router = useRouter();
  const [data, setData] = useState<ExamAnalyticsData>(initialData);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [breakdownSort, setBreakdownSort] = useState<"order" | "most_wrong">("order");
  const [breakdownOpen, setBreakdownOpen] = useState(true);
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"details" | "supervision">("details");
  const [regrading, setRegrading] = useState(false);
  const [rescueBusyAttemptId, setRescueBusyAttemptId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  async function refreshResults() {
    const res = await fetch(`/api/exams/${data.exam.id}/results`, {
      cache: "no-store",
    });
    if (!res.ok) return false;
    const fresh = (await res.json()) as ExamAnalyticsData;
    setData(fresh);
    return true;
  }

  async function handleRegradeExam() {
    if (
      !window.confirm(
        "Hệ thống sẽ chấm lại toàn bộ bài đã nộp theo đáp án đã lưu hiện tại. Tiếp tục?"
      )
    ) {
      return;
    }

    setActionNotice(null);
    setActionError(null);
    setRegrading(true);
    try {
      const res = await fetch(`/api/exams/${data.exam.id}/regrade`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => ({}))) as {
        regradedCount?: number;
        changedScoreCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error ?? "Không thể chấm lại đề.");
        return;
      }
      await refreshResults();
      router.refresh();
      setActionNotice(
        `Đã chấm lại ${json.regradedCount ?? 0} bài nộp (${json.changedScoreCount ?? 0} bài thay đổi điểm).`
      );
    } catch {
      setActionError("Lỗi kết nối khi chấm lại đề.");
    } finally {
      setRegrading(false);
    }
  }

  async function handleRescueAttempt(
    att: AnalyticsAttemptRow,
    options: { addMinutes: number; reopen?: boolean }
  ) {
    if (
      options.reopen &&
      !window.confirm(
        `Mở lại bài làm của ${att.studentName} và cộng thêm ${options.addMinutes} phút để làm tiếp?`
      )
    ) {
      return;
    }

    setActionNotice(null);
    setActionError(null);
    setRescueBusyAttemptId(att.id);
    try {
      const res = await fetch(
        `/api/exams/${data.exam.id}/attempts/${att.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            addMinutes: options.addMinutes,
            ...(options.reopen ? { reopen: true } : {}),
          }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setActionError(json.error ?? "Không thể cập nhật lượt làm bài.");
        return;
      }
      await refreshResults();
      router.refresh();
      setActionNotice(
        options.reopen
          ? `Đã mở lại bài làm của ${att.studentName} và cộng thêm ${options.addMinutes} phút.`
          : `Đã cộng thêm ${options.addMinutes} phút cho ${att.studentName}.`
      );
    } catch {
      setActionError("Lỗi kết nối khi cập nhật lượt làm bài.");
    } finally {
      setRescueBusyAttemptId(null);
    }
  }

  async function handleDeleteAttempt(att: AnalyticsAttemptRow) {
    if (
      !window.confirm(
        `Xóa lượt làm bài này của ${att.studentName} để học sinh có thể thi lại từ đầu?`
      )
    ) {
      return;
    }

    setActionNotice(null);
    setActionError(null);
    setRescueBusyAttemptId(att.id);
    try {
      const res = await fetch(
        `/api/exams/${data.exam.id}/attempts/${att.id}`,
        { method: "DELETE" }
      );
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setActionError(json.error ?? "Không thể xóa lượt làm bài.");
        return;
      }
      if (selectedAttemptId === att.id) {
        setSelectedAttemptId(null);
      }
      await refreshResults();
      router.refresh();
      setActionNotice(`Đã xóa lượt làm bài của ${att.studentName}.`);
    } catch {
      setActionError("Lỗi kết nối khi xóa lượt làm bài.");
    } finally {
      setRescueBusyAttemptId(null);
    }
  }

  const questionBreakdown = useMemo(
    () => computeQuestionBreakdown(data.exam.questions, data.attempts),
    [data.exam.questions, data.attempts]
  );

  const sortedBreakdown = useMemo(() => {
    if (breakdownSort === "order") return questionBreakdown;
    return [...questionBreakdown].sort((a, b) => {
      if (a.correctRate !== b.correctRate) return a.correctRate - b.correctRate;
      const aMiss = a.wrongCount + a.unansweredCount;
      const bMiss = b.wrongCount + b.unansweredCount;
      if (bMiss !== aMiss) return bMiss - aMiss;
      return a.questionNumber - b.questionNumber;
    });
  }, [questionBreakdown, breakdownSort]);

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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRegradeExam}
            disabled={regrading || rescueBusyAttemptId !== null}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
          >
            <RefreshCw className={`h-4 w-4 ${regrading ? "animate-spin" : ""}`} />
            {regrading ? "Đang chấm lại..." : "Chấm lại đề"}
          </button>
          <a
            href={`/api/exams/${data.exam.id}/export`}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Xuất Excel
          </a>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <span>{actionError}</span>
          <button
            type="button"
            aria-label="Đóng thông báo lỗi"
            onClick={() => setActionError(null)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {actionNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          <span>{actionNotice}</span>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setActionNotice(null)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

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
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDrawer(att, "details")}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-4 w-4" />
                          Chi tiết
                        </button>
                        <button
                          type="button"
                          onClick={() => openDrawer(att, "supervision")}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <ShieldAlert className="h-4 w-4" />
                          Giám sát ({att.logs.length})
                        </button>
                        {att.status === "IN_PROGRESS" ? (
                          <button
                            type="button"
                            disabled={regrading || rescueBusyAttemptId === att.id}
                            onClick={() => handleRescueAttempt(att, { addMinutes: 15 })}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-900/50"
                          >
                            <Clock className="h-4 w-4" />
                            +15 phút
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={regrading || rescueBusyAttemptId === att.id}
                            onClick={() =>
                              handleRescueAttempt(att, { addMinutes: 15, reopen: true })
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
                          >
                            <RotateCcw className="h-4 w-4" />
                            Mở lại +15p
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={regrading || rescueBusyAttemptId === att.id}
                          onClick={() => handleDeleteAttempt(att)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/50"
                        >
                          <Trash2 className="h-4 w-4" />
                          Xóa lượt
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

      {/* Per-Question Accuracy & Option Distribution */}
      {questionBreakdown.length > 0 && (
        <section className="rounded-xl border border-slate-200/80 bg-white/85 p-5 shadow-sm backdrop-blur-md dark:border-white/12 dark:bg-slate-900/75">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setBreakdownOpen((v) => !v)}
              className="flex min-h-11 items-center gap-2 text-left text-base font-bold text-slate-900 dark:text-slate-100"
            >
              <span>Phân tích từng câu hỏi ({questionBreakdown.length} câu)</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {breakdownOpen ? "Thu gọn" : "Mở rộng"}
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBreakdownSort("order")}
                className={`min-h-11 rounded-xl border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                  breakdownSort === "order"
                    ? "border-blue-400 bg-blue-500/15 text-blue-700 dark:border-sky-400/50 dark:bg-sky-500/20 dark:text-sky-200"
                    : "border-slate-200 bg-white/70 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                Theo thứ tự câu
              </button>
              <button
                type="button"
                onClick={() => setBreakdownSort("most_wrong")}
                className={`min-h-11 rounded-xl border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                  breakdownSort === "most_wrong"
                    ? "border-rose-400 bg-rose-500/15 text-rose-700 dark:border-rose-400/50 dark:bg-rose-500/20 dark:text-rose-200"
                    : "border-slate-200 bg-white/70 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                Sai nhiều nhất
              </button>
            </div>
          </div>

          {breakdownOpen && (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {sortedBreakdown.map((item) => {
                const barColor =
                  item.correctRate > 75
                    ? "bg-emerald-500 dark:bg-emerald-400"
                    : item.correctRate >= 40
                      ? "bg-amber-500 dark:bg-amber-400"
                      : "bg-rose-500 dark:bg-rose-400";
                const rateTextColor =
                  item.correctRate > 75
                    ? "text-emerald-700 dark:text-emerald-300"
                    : item.correctRate >= 40
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-rose-700 dark:text-rose-300";

                const maxWrongMcqCount = item.mcqOptions
                  ? Math.max(
                      0,
                      ...item.mcqOptions.filter((o) => !o.isCorrect).map((o) => o.count)
                    )
                  : 0;

                return (
                  <div
                    key={item.questionId}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-4 dark:border-white/10 dark:bg-slate-950/55"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Câu {item.questionNumber}
                        </span>
                        <span className="rounded bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {TYPE_LABEL[item.type] ?? item.type}
                        </span>
                      </div>
                      <span className={`text-sm font-bold ${rateTextColor}`}>
                        Đúng {item.correctRate}% ({item.correctCount}/{item.totalSubmitted})
                      </span>
                    </div>

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${Math.min(100, Math.max(0, item.correctRate))}%` }}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <span className="text-rose-700 dark:text-rose-300">
                        Sai: {item.wrongRate}% ({item.wrongCount})
                      </span>
                      {item.partialCount > 0 && (
                        <span className="text-amber-700 dark:text-amber-300">
                          Đúng 1 phần: {item.partialCount}
                        </span>
                      )}
                      <span className="text-slate-500 dark:text-slate-400">
                        Bỏ trống: {item.unansweredRate}% ({item.unansweredCount})
                      </span>
                    </div>

                    {item.mcqOptions && item.mcqOptions.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {item.mcqOptions.map((opt) => {
                          const isTopDistractor =
                            !opt.isCorrect && maxWrongMcqCount > 0 && opt.count === maxWrongMcqCount;
                          return (
                            <span
                              key={opt.key}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-semibold ${
                                opt.isCorrect
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200"
                                  : isTopDistractor
                                    ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
                                    : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                              }`}
                            >
                              <span>{opt.key}:</span>
                              <span>{opt.percent}%</span>
                              <span className="text-[11px] opacity-75">({opt.count})</span>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {item.trueFalseStatements && item.trueFalseStatements.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {item.trueFalseStatements.map((stmt) => (
                          <span
                            key={stmt.key}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-semibold ${
                              stmt.accuracyRate > 75
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200"
                                : stmt.accuracyRate >= 40
                                  ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200"
                                  : "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
                            }`}
                          >
                            <span>{stmt.key})</span>
                            <span>{stmt.accuracyRate}%</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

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
                aria-label="Đóng chi tiết lượt thi"
                onClick={() => setSelectedAttemptId(null)}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-700 dark:bg-slate-800/60">
              <span className="mr-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Cứu trợ lượt thi:
              </span>
              {selectedAttempt.status === "IN_PROGRESS" ? (
                <>
                  <button
                    type="button"
                    disabled={regrading || rescueBusyAttemptId === selectedAttempt.id}
                    onClick={() =>
                      handleRescueAttempt(selectedAttempt, { addMinutes: 15 })
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-900/50"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    +15 phút
                  </button>
                  <button
                    type="button"
                    disabled={regrading || rescueBusyAttemptId === selectedAttempt.id}
                    onClick={() =>
                      handleRescueAttempt(selectedAttempt, { addMinutes: 30 })
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/30 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-900/50"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    +30 phút
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={regrading || rescueBusyAttemptId === selectedAttempt.id}
                  onClick={() =>
                    handleRescueAttempt(selectedAttempt, {
                      addMinutes: 15,
                      reopen: true,
                    })
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-200 dark:hover:bg-amber-900/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Mở lại +15p
                </button>
              )}
              <button
                type="button"
                disabled={regrading || rescueBusyAttemptId === selectedAttempt.id}
                onClick={() => handleDeleteAttempt(selectedAttempt)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa lượt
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
                            <span className="shrink-0 text-slate-500 dark:text-slate-400">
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
