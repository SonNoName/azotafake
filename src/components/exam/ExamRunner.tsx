"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import katex from "katex";
import "katex/dist/katex.min.css";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  FileText,
  Flag,
  Home,
  Send,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import MathSymbolPad from "@/components/exam/MathSymbolPad";
import SupervisionGuard from "@/components/exam/SupervisionGuard";
import type { VisibleAttemptResult } from "@/lib/exam-visibility";
import type { McqOptionItem, TrueFalseSubItem } from "@/lib/types/exam";

export interface RunnerSection {
  id: string;
  title: string;
  passageHtml: string | null;
  orderIndex: number;
}

export interface RunnerQuestion {
  id: string;
  sectionId: string | null;
  orderIndex: number;
  type: "MCQ" | "TRUE_FALSE" | "SHORT_ANSWER" | string;
  promptHtml: string;
  points: number;
  options: unknown;
}

export interface RunnerStartPayload {
  attemptId: string;
  attemptNumber: number;
  examCode: string;
  expiresAt: string;
  serverNow: string;
  questionOrder: string[];
  optionOrder: Record<string, string[]>;
  flaggedQuestionIds: string[];
  answers: Record<string, unknown>;
  exam: {
    id: string;
    title: string;
    mode: "PARSED" | "PDF_SHEET" | string;
    sourceFileUrl: string | null;
    enableSupervision: boolean;
    blockCopyPaste: boolean;
    requireWebcam: boolean;
  };
  sections: RunnerSection[];
  questions: RunnerQuestion[];
}

export interface ExamRunnerProps {
  initialData: RunnerStartPayload;
  onExitToLobby?: () => void;
}

function renderLatexHtml(rawHtml: string): string {
  if (!rawHtml) return "";
  if (rawHtml.includes('class="katex"')) return rawHtml;

  let out = rawHtml.replace(/\$\$([\s\S]+?)\$\$/g, (_m, tex: string) => {
    try {
      return katex.renderToString(tex.trim(), { displayMode: true, throwOnError: false });
    } catch {
      return `$$${tex}$$`;
    }
  });

  out = out.replace(/(?<!\\)\$([^$\n]+?)\$/g, (_m, tex: string) => {
    try {
      return katex.renderToString(tex.trim(), { displayMode: false, throwOnError: false });
    } catch {
      return `$${tex}$`;
    }
  });

  return out;
}

function isQuestionAnswered(q: RunnerQuestion, val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (q.type === "MCQ" || q.type === "SHORT_ANSWER") {
    return typeof val === "string" && val.trim().length > 0;
  }
  if (q.type === "TRUE_FALSE") {
    if (typeof val !== "object" || Array.isArray(val)) return false;
    return Object.values(val as Record<string, unknown>).some((v) => typeof v === "boolean");
  }
  return false;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function ExamRunner({ initialData, onExitToLobby }: ExamRunnerProps) {
  const storageKey = `azota_exam_queue_${initialData.attemptId}`;

  const [answers, setAnswers] = useState<Record<string, unknown>>(() => {
    const base = { ...(initialData.answers ?? {}) };
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { answers?: Record<string, unknown> };
          if (parsed.answers && typeof parsed.answers === "object") {
            return { ...base, ...parsed.answers };
          }
        }
      } catch {
        // ignore corrupted local storage
      }
    }
    return base;
  });

  const [flaggedIds, setFlaggedIds] = useState<string[]>(() => {
    const base = Array.isArray(initialData.flaggedQuestionIds)
      ? initialData.flaggedQuestionIds
      : [];
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as { flaggedQuestionIds?: string[] };
          if (Array.isArray(parsed.flaggedQuestionIds)) {
            return parsed.flaggedQuestionIds;
          }
        }
      } catch {
        // ignore
      }
    }
    return base;
  });

  const [violationCount, setViolationCount] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "offline">("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<VisibleAttemptResult | null>(null);
  const [kickedInfo, setKickedInfo] = useState<{ reason: string; eventType: string } | null>(null);
  const [openMathPadQid, setOpenMathPadQid] = useState<string | null>(null);

  const shortInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const dirtyRef = useRef<boolean>(false);
  const answersRef = useRef(answers);
  const flaggedRef = useRef(flaggedIds);
  answersRef.current = answers;
  flaggedRef.current = flaggedIds;

  // Server-synced countdown clock
  const serverOffsetMs = useMemo(() => {
    const srv = Date.parse(initialData.serverNow);
    return Number.isFinite(srv) ? srv - Date.now() : 0;
  }, [initialData.serverNow]);

  const expiresAtMs = useMemo(
    () => Date.parse(initialData.expiresAt),
    [initialData.expiresAt]
  );

  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, expiresAtMs - (Date.now() + serverOffsetMs))
  );

  const persistQueueLocal = useCallback(
    (nextAnswers: Record<string, unknown>, nextFlags: string[]) => {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({
            answers: nextAnswers,
            flaggedQuestionIds: nextFlags,
            updatedAt: Date.now(),
          })
        );
      } catch {
        // ignore storage quota errors
      }
    },
    [storageKey]
  );

  const flushToServer = useCallback(async () => {
    if (result) return true;
    setSaveState("saving");
    try {
      const res = await fetch(`/api/attempts/${initialData.attemptId}/answers`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers: answersRef.current,
          flaggedQuestionIds: flaggedRef.current,
        }),
      });
      if (!res.ok) {
        if (res.status === 403 || res.status === 409) {
          setSaveState("idle");
          return false;
        }
        throw new Error("save failed");
      }
      const data = (await res.json()) as { savedAt?: string };
      dirtyRef.current = false;
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(storageKey);
      }
      setSaveState("saved");
      setLastSavedAt(data.savedAt ?? new Date().toISOString());
      return true;
    } catch {
      persistQueueLocal(answersRef.current, flaggedRef.current);
      setSaveState("offline");
      return false;
    }
  }, [initialData.attemptId, persistQueueLocal, result, storageKey]);

  // Debounced auto-save
  useEffect(() => {
    if (!dirtyRef.current || result) return;
    persistQueueLocal(answers, flaggedIds);
    const timer = setTimeout(() => {
      void flushToServer();
    }, 900);
    return () => clearTimeout(timer);
  }, [answers, flaggedIds, flushToServer, persistQueueLocal, result]);

  // Online event flushes offline queue
  useEffect(() => {
    const onOnline = () => {
      if (typeof window !== "undefined" && window.localStorage.getItem(storageKey)) {
        void flushToServer();
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flushToServer, storageKey]);

  // Flush any restored localStorage queue immediately on mount
  useEffect(() => {
    if (typeof window !== "undefined" && window.localStorage.getItem(storageKey)) {
      void flushToServer();
    }
  }, [flushToServer, storageKey]);

  const handleSubmit = useCallback(async () => {
    if (isSubmitting || result) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/attempts/${initialData.attemptId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answersRef.current }),
      });
      const data = (await res.json()) as {
        error?: string;
        result?: VisibleAttemptResult;
      };
      if (!res.ok || !data.result) {
        setSubmitError(data.error || "Không thể nộp bài. Vui lòng thử lại.");
        setIsSubmitting(false);
        return;
      }
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(storageKey);
      }
      setSubmitModalOpen(false);
      setResult(data.result);
    } catch {
      setSubmitError("Mất kết nối mạng khi nộp bài. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }, [initialData.attemptId, isSubmitting, result, storageKey]);

  const handleKickOut = useCallback(
    async (reason: string, eventType: string) => {
      if (kickedInfo || result) return;
      setKickedInfo({ reason, eventType });
      setSubmitModalOpen(false);
      if (typeof document !== "undefined" && document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(storageKey);
      }
      try {
        await fetch(`/api/attempts/${initialData.attemptId}/violations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventType,
            durationSeconds: 0,
            details: `[BỊ KICK] ${reason}`,
          }),
        });
      } catch {
        // best-effort
      }
      try {
        await fetch(`/api/attempts/${initialData.attemptId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: answersRef.current }),
        });
      } catch {
        // best-effort
      }
    },
    [initialData.attemptId, kickedInfo, result, storageKey]
  );

  // Countdown tick & auto-submit at 0
  const autoSubmittedRef = useRef(false);
  useEffect(() => {
    if (result || kickedInfo) return;
    const interval = setInterval(() => {
      const left = Math.max(0, expiresAtMs - (Date.now() + serverOffsetMs));
      setRemainingMs(left);
      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleSubmit();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAtMs, handleSubmit, kickedInfo, result, serverOffsetMs]);

  const updateAnswer = (questionId: string, value: unknown) => {
    dirtyRef.current = true;
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const toggleFlag = (questionId: string) => {
    dirtyRef.current = true;
    setFlaggedIds((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId]
    );
  };

  const sectionMap = useMemo(
    () => new Map(initialData.sections.map((s) => [s.id, s])),
    [initialData.sections]
  );

  const unansweredIndices = useMemo(() => {
    const out: number[] = [];
    initialData.questions.forEach((q, idx) => {
      if (!isQuestionAnswered(q, answers[q.id])) {
        out.push(idx + 1);
      }
    });
    return out;
  }, [initialData.questions, answers]);

  const answeredCount = initialData.questions.length - unansweredIndices.length;

  const scrollToQuestion = (questionId: string) => {
    const el = document.getElementById(`q-card-${questionId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Render Kick-Out Screen
  if (kickedInfo) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <div className="rounded-2xl border-2 border-red-300 bg-red-50 p-6 text-center shadow-lg sm:p-8 dark:border-red-800 dark:bg-red-950/40">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white">
            <Ban className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-red-700 sm:text-2xl dark:text-red-300">
            BẠN ĐÃ BỊ ĐUỔI KHỎI BÀI THI
          </h1>
          <p className="mt-3 rounded-lg border border-red-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 dark:border-red-800 dark:bg-slate-900 dark:text-slate-100">
            Lý do vi phạm: <span className="font-bold text-red-600">{kickedInfo.reason}</span>
          </p>
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
            Hệ thống đã tự động khóa và nộp các câu trả lời đã lưu của bạn lên máy chủ. Vi phạm này đã được ghi nhận vào báo cáo gửi giáo viên.
          </p>
          <div className="mt-6 flex justify-center">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-6 py-3 text-sm font-semibold text-white hover:bg-red-700"
            >
              <Home className="h-4 w-4" />
              Về trang chủ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Render Post-Submit Result View
  if (result) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 py-4">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Đã nộp bài thành công
              </div>
              <h1 className="mt-2 text-xl font-bold text-slate-900">
                {initialData.exam.title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Mã đề: <span className="font-semibold">{result.examCode}</span> · Lần thi #{result.attemptNumber} · Vi phạm giám sát: {result.violationCount}
              </p>
            </div>

            {result.canViewScore ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-3 text-center">
                <div className="text-xs font-medium text-blue-700">Điểm số</div>
                <div className="text-3xl font-bold text-blue-700">
                  {result.totalScore !== null
                    ? `${result.totalScore} / ${result.maxPoints}`
                    : result.autoScore !== null
                      ? `${result.autoScore} / ${result.maxPoints}`
                      : "Đã nộp"}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                {result.scoreHiddenReason || "Điểm đang được ẩn theo cài đặt của giáo viên."}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {onExitToLobby && (
              <button
                type="button"
                onClick={onExitToLobby}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Quay lại trang đề thi
              </button>
            )}
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Home className="h-4 w-4" />
              Về trang chủ
            </Link>
          </div>
        </div>

        {!result.canViewAnswers ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600 shadow-sm">
            {result.answerHiddenReason || "Đáp án chi tiết hiện chưa được mở."}
          </div>
        ) : (
          <div className="space-y-4">
            {result.hiddenWrongCount > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                Đã ẩn {result.hiddenWrongCount} câu trả lời sai theo cấu hình bài thi.
              </div>
            )}
            {result.questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Câu {idx + 1} ({q.points} điểm)
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      q.isCorrect === true
                        ? "bg-emerald-100 text-emerald-700"
                        : q.isCorrect === false
                          ? "bg-red-100 text-red-700"
                          : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {q.pointsEarned !== null
                      ? `${q.pointsEarned}/${q.points} đ`
                      : "Chờ chấm"}
                  </span>
                </div>
                {q.promptHtml && (
                  <div
                    className="prose prose-sm max-w-none text-slate-800"
                    dangerouslySetInnerHTML={{ __html: renderLatexHtml(q.promptHtml) }}
                  />
                )}
                <div className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold">Bài làm: </span>
                    <span>
                      {q.studentAnswer !== null && q.studentAnswer !== undefined
                        ? typeof q.studentAnswer === "string"
                          ? q.studentAnswer
                          : JSON.stringify(q.studentAnswer)
                        : "Chưa trả lời"}
                    </span>
                  </div>
                  {q.correctAnswer !== undefined && (
                    <div>
                      <span className="font-semibold text-emerald-700">Đáp án đúng: </span>
                      <span className="font-medium text-emerald-800">
                        {typeof q.correctAnswer === "string"
                          ? q.correctAnswer
                          : JSON.stringify(q.correctAnswer)}
                      </span>
                    </div>
                  )}
                </div>
                {q.teacherFeedback && (
                  <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
                    <span className="font-semibold">Nhận xét giáo viên: </span>
                    {q.teacherFeedback}
                  </div>
                )}
                {q.explanationHtml && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <div className="mb-1 font-semibold">Lời giải:</div>
                    <div
                      dangerouslySetInnerHTML={{
                        __html: renderLatexHtml(q.explanationHtml),
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const isPdfMode = initialData.exam.mode === "PDF_SHEET";
  const isTimeLow = remainingMs <= 120_000;

  const renderQuestionInputs = (q: RunnerQuestion, idx: number) => {
    const val = answers[q.id];

    if (q.type === "MCQ") {
      const rawOpts = Array.isArray(q.options) ? (q.options as McqOptionItem[]) : [];
      const orderKeys = initialData.optionOrder[q.id] ?? rawOpts.map((o) => o.key);
      const optMap = new Map(rawOpts.map((o) => [o.key, o]));
      const orderedOpts = orderKeys
        .map((k) => optMap.get(k))
        .filter((o): o is McqOptionItem => Boolean(o));
      const fallbackKeys =
        orderedOpts.length > 0
          ? orderedOpts
          : ["A", "B", "C", "D"].map((k) => ({ key: k, html: k }));

      return (
        <div className={isPdfMode ? "flex flex-wrap gap-2" : "mt-3 space-y-2"}>
          {fallbackKeys.map((opt, oIdx) => {
            const displayLabel = String.fromCharCode(65 + oIdx);
            const selected = val === opt.key;
            if (isPdfMode) {
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => updateAnswer(q.id, opt.key)}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border text-sm font-semibold transition ${
                    selected
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:border-blue-400"
                  }`}
                >
                  {displayLabel}
                </button>
              );
            }
            return (
              <label
                key={opt.key}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition ${
                  selected
                    ? "border-blue-600 bg-blue-50/70"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <input
                  type="radio"
                  name={`q-${q.id}`}
                  checked={selected}
                  onChange={() => updateAnswer(q.id, opt.key)}
                  className="mt-1 h-4 w-4 text-blue-600"
                />
                <span className="font-semibold text-slate-700">{displayLabel}.</span>
                <span
                  className="flex-1 text-slate-800"
                  dangerouslySetInnerHTML={{ __html: renderLatexHtml(opt.html) }}
                />
              </label>
            );
          })}
        </div>
      );
    }

    if (q.type === "TRUE_FALSE") {
      const subItems = Array.isArray(q.options)
        ? (q.options as Array<Omit<TrueFalseSubItem, "isTrue">>)
        : ["a", "b", "c", "d"].map((k) => ({ key: k, html: `Ý ${k}` }));
      const currentMap =
        val && typeof val === "object" && !Array.isArray(val)
          ? (val as Record<string, boolean>)
          : {};

      return (
        <div className="mt-2 space-y-2">
          {subItems.map((sub) => {
            const subVal = currentMap[sub.key];
            return (
              <div
                key={sub.key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm"
              >
                <div className="flex flex-1 items-start gap-2">
                  <span className="font-semibold text-slate-700">{sub.key})</span>
                  {!isPdfMode && (
                    <span
                      className="text-slate-800"
                      dangerouslySetInnerHTML={{ __html: renderLatexHtml(sub.html) }}
                    />
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateAnswer(q.id, { ...currentMap, [sub.key]: true })
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      subVal === true
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateAnswer(q.id, { ...currentMap, [sub.key]: false })
                    }
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      subVal === false
                        ? "border-rose-600 bg-rose-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Sai
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    // SHORT_ANSWER
    const currentStr = typeof val === "string" ? val : "";
    const isPadOpen = openMathPadQid === q.id;

    const insertSymbol = (symbol: string) => {
      const input = shortInputRefs.current[q.id];
      const start = input?.selectionStart ?? currentStr.length;
      const end = input?.selectionEnd ?? currentStr.length;
      const nextVal = currentStr.slice(0, start) + symbol + currentStr.slice(end);
      updateAnswer(q.id, nextVal);
      const nextPos = start + symbol.length;
      requestAnimationFrame(() => {
        if (input) {
          input.focus();
          input.setSelectionRange(nextPos, nextPos);
        }
      });
    };

    const handleBackspace = () => {
      const input = shortInputRefs.current[q.id];
      const start = input?.selectionStart ?? currentStr.length;
      const end = input?.selectionEnd ?? currentStr.length;
      let nextVal = currentStr;
      let nextPos = start;
      if (start !== end) {
        nextVal = currentStr.slice(0, start) + currentStr.slice(end);
        nextPos = start;
      } else if (start > 0) {
        nextVal = currentStr.slice(0, start - 1) + currentStr.slice(start);
        nextPos = start - 1;
      }
      updateAnswer(q.id, nextVal);
      requestAnimationFrame(() => {
        if (input) {
          input.focus();
          input.setSelectionRange(nextPos, nextPos);
        }
      });
    };

    const handleClear = () => {
      const input = shortInputRefs.current[q.id];
      updateAnswer(q.id, "");
      requestAnimationFrame(() => {
        if (input) {
          input.focus();
          input.setSelectionRange(0, 0);
        }
      });
    };

    return (
      <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/40 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
        <label className="mb-1.5 block text-xs font-semibold text-blue-800 dark:text-blue-300">
          Đáp án trả lời ngắn
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={(el) => {
              shortInputRefs.current[q.id] = el;
            }}
            type="text"
            value={currentStr}
            onChange={(e) => updateAnswer(q.id, e.target.value)}
            placeholder={`Nhập đáp án câu ${idx + 1} (vd: -1,25 hoặc 3/4)`}
            className="min-w-0 flex-1 select-text rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 focus:outline-none"
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpenMathPadQid(isPadOpen ? null : q.id)}
            className={`shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
              isPadOpen
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-blue-200 bg-white text-blue-700 hover:bg-blue-50"
            }`}
          >
            ∑ Ký hiệu Toán
          </button>
        </div>
        {isPadOpen && (
          <MathSymbolPad
            onInsert={insertSymbol}
            onBackspace={handleBackspace}
            onClear={handleClear}
            onClose={() => setOpenMathPadQid(null)}
          />
        )}
      </div>
    );
  };

  let lastRenderedSectionId: string | null = null;

  return (
    <SupervisionGuard
      attemptId={initialData.attemptId}
      enableSupervision={initialData.exam.enableSupervision}
      blockCopyPaste={initialData.exam.blockCopyPaste}
      isSubmitted={Boolean(result || kickedInfo)}
      watermarkText={`Mã đề ${initialData.examCode} · Giám sát`}
      onViolationCountChange={setViolationCount}
      onKickOut={handleKickOut}
    >
      <div className="exam-print-blocked hidden rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">
        Không được phép in hoặc lưu PDF bài thi đang trong chế độ giám sát.
      </div>
      <div
        className={
          initialData.exam.enableSupervision
            ? "exam-protected-area select-none [&_input]:select-text"
            : ""
        }
      >
      {/* Top Sticky Exam Bar */}
      <header className="sticky top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg">
              {initialData.exam.title}
            </h1>
            <span className="rounded-md bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">
              Mã đề: {initialData.examCode}
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>
              Đã làm: {answeredCount}/{initialData.questions.length} câu
            </span>
            {saveState === "saving" && <span>Đang lưu...</span>}
            {saveState === "saved" && lastSavedAt && (
              <span className="text-emerald-600">Đã lưu tự động</span>
            )}
            {saveState === "offline" && (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <WifiOff className="h-3.5 w-3.5" />
                Ngoại tuyến (đã lưu tạm trên máy)
              </span>
            )}
            {initialData.exam.enableSupervision && (
              <span className="inline-flex items-center gap-1 text-slate-600">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                Vi phạm: {violationCount}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-bold ${
              isTimeLow
                ? "border-red-300 bg-red-50 text-red-700"
                : "border-slate-200 bg-slate-50 text-slate-800"
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>{formatCountdown(remainingMs)}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmitModalOpen(true)}
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Nộp bài
          </button>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {isPdfMode ? (
          <>
            {/* Left: Embedded PDF Viewer */}
            <div className="lg:col-span-6">
              <div className="sticky top-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <FileText className="h-4 w-4 text-blue-600" />
                    Đề thi PDF
                  </div>
                  {initialData.exam.sourceFileUrl && (
                    <a
                      href={initialData.exam.sourceFileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-blue-600 hover:underline"
                    >
                      Mở tab mới
                    </a>
                  )}
                </div>
                {initialData.exam.sourceFileUrl ? (
                  <iframe
                    src={initialData.exam.sourceFileUrl}
                    title={initialData.exam.title}
                    className="h-[75vh] w-full border-0"
                  />
                ) : (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Chưa có tệp PDF đề thi.
                  </div>
                )}
              </div>
            </div>

            {/* Right: Interactive Answer Sheet + Question Palette */}
            <div className="space-y-4 lg:col-span-4">
              {initialData.questions.map((q, idx) => {
                const isFlagged = flaggedIds.includes(q.id);
                return (
                  <div
                    key={q.id}
                    id={`q-card-${q.id}`}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        Câu {idx + 1}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          ({q.points} đ)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleFlag(q.id)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${
                          isFlagged
                            ? "border-amber-400 bg-amber-50 text-amber-800"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <Flag className="h-3 w-3" />
                        Đặt cờ
                      </button>
                    </div>
                    <div className="mt-2">{renderQuestionInputs(q, idx)}</div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* PARSED mode */
          <div className="space-y-4 lg:col-span-9">
            {initialData.questions.map((q, idx) => {
              const sec = q.sectionId ? sectionMap.get(q.sectionId) : null;
              const showSectionHeader = Boolean(sec && sec.id !== lastRenderedSectionId);
              if (sec) lastRenderedSectionId = sec.id;
              const isFlagged = flaggedIds.includes(q.id);

              return (
                <div key={q.id} className="space-y-3">
                  {showSectionHeader && sec && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                      <h2 className="text-sm font-bold text-blue-900">{sec.title}</h2>
                      {sec.passageHtml && (
                        <div
                          className="prose prose-sm mt-2 max-w-none text-slate-800"
                          dangerouslySetInnerHTML={{
                            __html: renderLatexHtml(sec.passageHtml),
                          }}
                        />
                      )}
                    </div>
                  )}

                  <div
                    id={`q-card-${q.id}`}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        Câu {idx + 1}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          ({q.points} điểm)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleFlag(q.id)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                          isFlagged
                            ? "border-amber-400 bg-amber-100 text-amber-900"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <Flag className="h-3.5 w-3.5" />
                        Đặt cờ
                      </button>
                    </div>
                    <div
                      className="prose prose-sm max-w-none text-slate-800"
                      dangerouslySetInnerHTML={{ __html: renderLatexHtml(q.promptHtml) }}
                    />
                    {renderQuestionInputs(q, idx)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Right-hand Question Palette */}
        <aside className={isPdfMode ? "lg:col-span-2" : "lg:col-span-3"}>
          <div className="sticky top-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Bảng câu hỏi</h3>
            <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6 lg:grid-cols-5">
              {initialData.questions.map((q, idx) => {
                const answered = isQuestionAnswered(q, answers[q.id]);
                const flagged = flaggedIds.includes(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => scrollToQuestion(q.id)}
                    className={`relative flex h-9 items-center justify-center rounded-lg border text-xs font-semibold transition ${
                      flagged
                        ? "border-amber-400 bg-amber-100 text-amber-900"
                        : answered
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400"
                    }`}
                  >
                    {idx + 1}
                    {flagged && (
                      <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded bg-blue-600" />
                <span>Đã trả lời ({answeredCount})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded border border-slate-300 bg-slate-50" />
                <span>Chưa trả lời ({unansweredIndices.length})</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded border border-amber-400 bg-amber-100" />
                <span>Đặt cờ ({flaggedIds.length})</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Unanswered-questions confirmation modal */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div className="flex-1">
                <h2 className="text-base font-bold text-slate-900">
                  Xác nhận nộp bài?
                </h2>
                {unansweredIndices.length > 0 ? (
                  <p className="mt-1.5 text-sm text-slate-600">
                    Bạn còn{" "}
                    <span className="font-semibold text-amber-700">
                      {unansweredIndices.length} câu chưa trả lời
                    </span>{" "}
                    (Câu: {unansweredIndices.slice(0, 12).join(", ")}
                    {unansweredIndices.length > 12 ? "..." : ""}). Bạn vẫn muốn nộp bài chứ?
                  </p>
                ) : (
                  <p className="mt-1.5 text-sm text-slate-600">
                    Bạn đã hoàn thành toàn bộ {initialData.questions.length} câu hỏi. Xác nhận nộp bài ngay?
                  </p>
                )}
              </div>
            </div>

            {submitError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {submitError}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                disabled={isSubmitting}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={isSubmitting}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {isSubmitting ? "Đang nộp bài..." : "Xác nhận nộp bài"}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </SupervisionGuard>
  );
}
