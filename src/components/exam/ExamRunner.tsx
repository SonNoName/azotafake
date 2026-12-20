"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import "katex/dist/katex.min.css";
import {
  AlertCircle,
  ChevronLeft,
  Clock,
  Eraser,
  FileText,
  Flag,
  Highlighter,
  Home,
  Maximize2,
  Minimize2,
  Send,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { AttemptResultView } from "@/components/exam/AttemptResultView";
import ExamHighlighter, {
  applySelectionHighlight,
  unwrapAllHighlights,
  unwrapHighlightById,
  type HighlightColorKey,
  type HighlightItem,
} from "@/components/exam/ExamHighlighter";
import MathSymbolPad from "@/components/exam/MathSymbolPad";
import SupervisionGuard from "@/components/exam/SupervisionGuard";
import type { VisibleAttemptResult } from "@/lib/exam-visibility";
import { renderLatexHtml } from "@/lib/latex";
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
  studentName?: string;
  expiresAt: string;
  serverNow: string;
  questionOrder: string[];
  optionOrder: Record<string, string[]>;
  flaggedQuestionIds: string[];
  answers: Record<string, unknown>;
  exam: {
    id: string;
    slug?: string;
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
  examSlug?: string;
  studentName?: string;
  onExitToLobby?: () => void;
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
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export default function ExamRunner({
  initialData,
  examSlug,
  studentName,
  onExitToLobby,
}: ExamRunnerProps) {
  const storageKey = `azota_exam_queue_${initialData.attemptId}`;
  // shortcut: client-side highlight state only, no DB persistence across devices
  const highlightStorageKey = `azota_exam_hl_${initialData.attemptId}`;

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
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Highlighter state
  const [highlightMode, setHighlightMode] = useState(false);
  const [highlightCollapsed, setHighlightCollapsed] = useState(false);
  const [activeHighlightColor, setActiveHighlightColor] =
    useState<HighlightColorKey>("yellow");
  const [highlights, setHighlights] = useState<HighlightItem[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(highlightStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item): item is HighlightItem =>
              Boolean(item) &&
              typeof item === "object" &&
              typeof (item as HighlightItem).id === "string" &&
              typeof (item as HighlightItem).text === "string"
          );
        }
      }
    } catch {
      // ignore corrupted highlight storage
    }
    return [];
  });

  const examContainerRef = useRef<HTMLDivElement | null>(null);
  const dirtyRef = useRef<boolean>(false);
  const answersRef = useRef(answers);
  const flaggedRef = useRef(flaggedIds);
  answersRef.current = answers;
  flaggedRef.current = flaggedIds;

  // Persist highlight list metadata to localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (highlights.length === 0) {
        window.localStorage.removeItem(highlightStorageKey);
      } else {
        window.localStorage.setItem(highlightStorageKey, JSON.stringify(highlights));
      }
    } catch {
      // ignore storage errors
    }
  }, [highlights, highlightStorageKey]);

  // Track fullscreen status for top-bar toggle button
  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    syncFs();
    document.addEventListener("fullscreenchange", syncFs);
    return () => document.removeEventListener("fullscreenchange", syncFs);
  }, []);

  // Allow text selection strictly inside `.exam-highlightable` when highlightMode is ON
  // without removing document-level copy/cut/paste/contextmenu protection.
  useEffect(() => {
    const container = examContainerRef.current;
    if (!container || !highlightMode) return;

    const handleSelectStartCapture = (e: Event) => {
      const target = e.target;
      if (target instanceof HTMLElement && target.closest(".exam-highlightable")) {
        e.stopPropagation();
      }
    };

    container.addEventListener("selectstart", handleSelectStartCapture, true);
    return () => {
      container.removeEventListener("selectstart", handleSelectStartCapture, true);
    };
  }, [highlightMode]);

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
        window.localStorage.removeItem(highlightStorageKey);
      }
      setHighlightMode(false);
      setSubmitModalOpen(false);
      setResult(data.result);
    } catch {
      setSubmitError("Mất kết nối mạng khi nộp bài. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  }, [highlightStorageKey, initialData.attemptId, isSubmitting, result, storageKey]);

  // Countdown tick & auto-submit at 0
  const autoSubmittedRef = useRef(false);
  useEffect(() => {
    if (result) return;
    const interval = setInterval(() => {
      const left = Math.max(0, expiresAtMs - (Date.now() + serverOffsetMs));
      setRemainingMs(left);
      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleSubmit();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiresAtMs, handleSubmit, result, serverOffsetMs]);

  const updateAnswer = (questionId: string, value: unknown) => {
    dirtyRef.current = true;
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const clearAnswer = (q: RunnerQuestion) => {
    if (highlightMode) return;
    const emptyVal = q.type === "TRUE_FALSE" ? {} : "";
    updateAnswer(q.id, emptyVal);
  };

  const toggleFlag = (questionId: string) => {
    dirtyRef.current = true;
    setFlaggedIds((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId]
    );
  };

  const toggleFullscreen = async () => {
    if (typeof document === "undefined") return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      } else {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {
      // ignore if browser blocks fullscreen toggle
    }
  };

  const handleHighlightPointerEnd = (target: EventTarget | null, allowWordTap: boolean) => {
    if (!highlightMode || !examContainerRef.current) return;
    if (target instanceof HTMLElement && target.closest('[role="dialog"]')) return;

    // Clicking an existing <mark data-hl-id> removes it
    const existingMark =
      target instanceof HTMLElement ? target.closest("mark[data-hl-id]") : null;
    if (existingMark) {
      const hlId = existingMark.getAttribute("data-hl-id");
      if (hlId) {
        unwrapHighlightById(examContainerRef.current, hlId);
        setHighlights((prev) => prev.filter((item) => item.id !== hlId));
      }
      window.getSelection()?.removeAllRanges();
      return;
    }

    const newId = `hl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const created = applySelectionHighlight(
      examContainerRef.current,
      activeHighlightColor,
      newId,
      { expandCollapsedWord: allowWordTap }
    );
    if (created) {
      setHighlights((prev) => [...prev, created]);
    }
  };

  const handleRemoveHighlight = (id: string) => {
    if (examContainerRef.current) {
      unwrapHighlightById(examContainerRef.current, id);
    }
    setHighlights((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearAllHighlights = () => {
    if (examContainerRef.current) {
      unwrapAllHighlights(examContainerRef.current);
    }
    setHighlights([]);
  };

  const handleScrollToHighlight = (id: string) => {
    const container = examContainerRef.current;
    if (!container) return;
    const mark = container.querySelector(`mark[data-hl-id="${CSS.escape(id)}"]`);
    if (mark instanceof HTMLElement) {
      mark.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const sectionMap = useMemo(
    () => new Map(initialData.sections.map((s) => [s.id, s])),
    [initialData.sections]
  );

  const sidebarGroups = useMemo(() => {
    if (initialData.sections.length === 0) {
      return [
        {
          key: "all",
          title: "Nhóm 1",
          items: initialData.questions.map((q, idx) => ({ q, idx })),
        },
      ];
    }

    const groups: Array<{
      key: string;
      title: string;
      items: Array<{ q: RunnerQuestion; idx: number }>;
    }> = [];
    const seenKeys = new Map<string, number>();

    initialData.questions.forEach((q, idx) => {
      const sec = q.sectionId ? sectionMap.get(q.sectionId) : null;
      const gKey = sec ? `sec:${sec.id}` : "ungrouped";
      const existingIdx = seenKeys.get(gKey);
      if (existingIdx !== undefined) {
        groups[existingIdx].items.push({ q, idx });
      } else {
        const groupNum = groups.length + 1;
        seenKeys.set(gKey, groups.length);
        groups.push({
          key: gKey,
          title: sec ? `Nhóm ${groupNum}` : `Nhóm ${groupNum}`,
          items: [{ q, idx }],
        });
      }
    });

    return groups;
  }, [initialData.questions, initialData.sections.length, sectionMap]);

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

  // Render Post-Submit Result View
  if (result) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 py-4">
        <AttemptResultView
          result={result}
          examTitle={initialData.exam.title}
          examSlug={examSlug ?? initialData.exam.slug}
          currentAttemptId={result.attemptId}
          onRetry={onExitToLobby}
          retryLabel="Quay lại trang đề thi"
        />
        <div className="flex justify-end">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Home className="h-4 w-4" />
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  const isPdfMode = initialData.exam.mode === "PDF_SHEET";
  const isTimeLow = remainingMs <= 120_000;
  const displayCandidate =
    studentName || initialData.studentName || `Mã đề ${initialData.examCode}`;

  const renderQuestionInputs = (q: RunnerQuestion) => {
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
                  onClick={() => {
                    if (highlightMode) return;
                    updateAnswer(q.id, opt.key);
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border text-sm font-semibold transition ${
                    selected
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500"
                  }`}
                >
                  {displayLabel}
                </button>
              );
            }
            return (
              <label
                key={opt.key}
                onClick={(e) => {
                  if (highlightMode) {
                    e.preventDefault();
                  }
                }}
                className={`flex items-start gap-3 rounded-lg border p-3 text-sm transition ${
                  highlightMode ? "cursor-text" : "cursor-pointer"
                } ${
                  selected
                    ? "border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40"
                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:bg-slate-800/60"
                }`}
              >
                <input
                  type="radio"
                  name={`q-${q.id}`}
                  checked={selected}
                  onChange={() => {
                    if (highlightMode) return;
                    updateAnswer(q.id, opt.key);
                  }}
                  className="mt-1 h-4 w-4 text-blue-600"
                />
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {displayLabel}.
                </span>
                <span
                  className="exam-highlightable flex-1 text-slate-800 dark:text-slate-100"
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
        <div className="mt-3 space-y-2">
          {subItems.map((sub) => {
            const subVal = currentMap[sub.key];
            return (
              <div
                key={sub.key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800/60"
              >
                <div className="flex flex-1 items-start gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {sub.key})
                  </span>
                  {!isPdfMode && (
                    <span
                      className="exam-highlightable text-slate-800 dark:text-slate-100"
                      dangerouslySetInnerHTML={{ __html: renderLatexHtml(sub.html) }}
                    />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (highlightMode) return;
                      updateAnswer(q.id, { ...currentMap, [sub.key]: true });
                    }}
                    className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-sm font-medium ${
                      subVal === true
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (highlightMode) return;
                      updateAnswer(q.id, { ...currentMap, [sub.key]: false });
                    }}
                    className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-sm font-medium ${
                      subVal === false
                        ? "border-rose-600 bg-rose-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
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

    return (
      <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50/40 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
        <label className="mb-1.5 block text-xs font-semibold text-blue-800 dark:text-blue-300">
          Đáp án trả lời ngắn
        </label>
        <MathSymbolPad
          value={currentStr}
          onChange={(nextVal) => updateAnswer(q.id, nextVal)}
          placeholder="Đáp án của bạn"
        />
      </div>
    );
  };

  let lastRenderedSectionId: string | null = null;

  return (
    <SupervisionGuard
      attemptId={initialData.attemptId}
      enableSupervision={initialData.exam.enableSupervision}
      blockCopyPaste={initialData.exam.blockCopyPaste}
      isSubmitted={Boolean(result)}
      onViolationCountChange={setViolationCount}
    >
      <div className="exam-print-blocked hidden rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">
        Không được phép in hoặc lưu PDF bài thi đang trong chế độ giám sát.
      </div>

      <div
        ref={examContainerRef}
        onMouseUp={(e) => handleHighlightPointerEnd(e.target, true)}
        onTouchEnd={(e) => handleHighlightPointerEnd(e.target, false)}
        className={`${
          initialData.exam.enableSupervision
            ? "exam-protected-area select-none [&_input]:select-text [&_textarea]:select-text"
            : ""
        } ${
          highlightMode
            ? "[&_.exam-highlightable]:cursor-text [&_.exam-highlightable]:select-text [&_.exam-highlightable_*]:select-text"
            : ""
        }`}
      >
        {/* Top Sticky Exam Bar */}
        <header className="sticky top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {onExitToLobby ? (
              <button
                type="button"
                onClick={onExitToLobby}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="h-4 w-4" />
                Quay lại
              </button>
            ) : (
              <Link
                href="/"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="h-4 w-4" />
                Quay lại
              </Link>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base dark:text-slate-100">
                  {initialData.exam.title}
                </h1>
                <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                  Mã đề: {initialData.examCode}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Thí sinh: {displayCandidate}
                </span>
                <span>·</span>
                <span>
                  Đã làm: {answeredCount}/{initialData.questions.length}
                </span>
                {saveState === "saving" && <span>Đang lưu...</span>}
                {saveState === "saved" && lastSavedAt && (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    Đã lưu tự động
                  </span>
                )}
                {saveState === "offline" && (
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                    <WifiOff className="h-3.5 w-3.5" />
                    Ngoại tuyến
                  </span>
                )}
                {initialData.exam.enableSupervision && (
                  <span
                    title="Vi phạm được ghi nhận báo về nhà trường / giáo viên bộ môn"
                    className={`inline-flex items-center gap-1 ${
                      violationCount > 0
                        ? "font-semibold text-amber-700 dark:text-amber-300"
                        : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    Vi phạm (báo nhà trường): {violationCount}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-bold sm:text-sm ${
                isTimeLow
                  ? "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300"
                  : "border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>{formatCountdown(remainingMs)}</span>
            </div>

            <button
              type="button"
              onClick={() => {
                setHighlightMode((prev) => !prev);
                setHighlightCollapsed(false);
              }}
              aria-pressed={highlightMode}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
                highlightMode
                  ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              }`}
            >
              <Highlighter className="h-4 w-4" />
              <span>Đánh dấu</span>
              {highlights.length > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[11px] font-bold ${
                    highlightMode
                      ? "bg-white/20 text-white"
                      : "bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
                  }`}
                >
                  {highlights.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="hidden min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
              <span>Toàn màn hình</span>
            </button>

            <button
              type="button"
              onClick={() => setSubmitModalOpen(true)}
              disabled={isSubmitting}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Nộp bài
            </button>
          </div>
        </header>

        {/* Floating Highlighter Popover */}
        <ExamHighlighter
          isOpen={highlightMode}
          isCollapsed={highlightCollapsed}
          activeColor={activeHighlightColor}
          highlights={highlights}
          onToggleCollapse={() => setHighlightCollapsed((c) => !c)}
          onClose={() => setHighlightMode(false)}
          onSelectColor={setActiveHighlightColor}
          onScrollToHighlight={handleScrollToHighlight}
          onRemoveHighlight={handleRemoveHighlight}
          onClearAll={handleClearAllHighlights}
        />

        {/* Main Content Layout */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {isPdfMode ? (
            <>
              {/* Left: Embedded PDF Viewer */}
              <div className="lg:col-span-6">
                <div className="sticky top-24 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-800/80">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                      <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      Đề thi PDF
                    </div>
                    {initialData.exam.sourceFileUrl && (
                      <a
                        href={initialData.exam.sourceFileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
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
                    <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      Chưa có tệp PDF đề thi.
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Interactive Answer Sheet */}
              <div className="space-y-4 lg:col-span-4">
                {initialData.questions.map((q, idx) => {
                  const isFlagged = flaggedIds.includes(q.id);
                  const answered = isQuestionAnswered(q, answers[q.id]);
                  return (
                    <div
                      key={q.id}
                      id={`q-card-${q.id}`}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Câu {idx + 1}{" "}
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                            ({q.points} đ)
                          </span>
                        </span>
                      </div>
                      <div className="mt-2">{renderQuestionInputs(q)}</div>
                      <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={!answered || highlightMode}
                          onClick={() => clearAnswer(q)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <Eraser className="h-3.5 w-3.5" />
                          Xóa đáp án
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFlag(q.id)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition sm:text-sm ${
                            isFlagged
                              ? "border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-900/40 dark:text-amber-200"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          }`}
                        >
                          <Flag className="h-3.5 w-3.5" />
                          Đặt cờ
                        </button>
                      </div>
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
                const answered = isQuestionAnswered(q, answers[q.id]);

                return (
                  <div key={q.id} className="space-y-3">
                    {showSectionHeader && sec && (
                      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                            {sec.title}
                          </span>
                        </div>
                        {sec.passageHtml && (
                          <div
                            className="exam-highlightable prose prose-sm mt-2 max-w-none text-slate-800 dark:prose-invert dark:text-slate-100"
                            dangerouslySetInnerHTML={{
                              __html: renderLatexHtml(sec.passageHtml),
                            }}
                          />
                        )}
                      </div>
                    )}

                    <div
                      id={`q-card-${q.id}`}
                      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            Câu {idx + 1}
                          </span>
                          {sec && (
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {sec.title}
                            </span>
                          )}
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                            ({q.points} điểm)
                          </span>
                        </div>
                      </div>

                      <div
                        className="exam-highlightable prose prose-sm max-w-none text-slate-800 dark:prose-invert dark:text-slate-100"
                        dangerouslySetInnerHTML={{ __html: renderLatexHtml(q.promptHtml) }}
                      />

                      {renderQuestionInputs(q)}

                      <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={!answered || highlightMode}
                          onClick={() => clearAnswer(q)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <Eraser className="h-4 w-4" />
                          Xóa đáp án
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFlag(q.id)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition sm:text-sm ${
                            isFlagged
                              ? "border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-900/40 dark:text-amber-200"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          }`}
                        >
                          <Flag className="h-4 w-4" />
                          Đặt cờ
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Right-hand Question Palette Sidebar */}
          <aside className={isPdfMode ? "lg:col-span-2" : "lg:col-span-3"}>
            <div className="sticky top-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-slate-100">
                Danh sách câu hỏi
              </h3>
              <div className="space-y-3">
                {sidebarGroups.map((group) => (
                  <div key={group.key}>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {group.title}
                    </div>
                    <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-6 lg:grid-cols-5">
                      {group.items.map(({ q, idx }) => {
                        const answered = isQuestionAnswered(q, answers[q.id]);
                        const flagged = flaggedIds.includes(q.id);
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => scrollToQuestion(q.id)}
                            className={`relative flex h-9 items-center justify-center rounded-lg border text-xs font-semibold transition ${
                              flagged
                                ? "border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-900/40 dark:text-amber-200"
                                : answered
                                  ? "border-blue-600 bg-blue-600 text-white"
                                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-500"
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
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded bg-blue-600" />
                  <span>Đã trả lời ({answeredCount})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded border border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800" />
                  <span>Chưa trả lời ({unansweredIndices.length})</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded border border-amber-400 bg-amber-100 dark:border-amber-600 dark:bg-amber-900/40" />
                  <span>Đặt cờ ({flaggedIds.length})</span>
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Unanswered-questions confirmation modal */}
        {submitModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="flex-1">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Xác nhận nộp bài?
                  </h2>
                  {unansweredIndices.length > 0 ? (
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                      Bạn còn{" "}
                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                        {unansweredIndices.length} câu chưa trả lời
                      </span>{" "}
                      (Câu: {unansweredIndices.slice(0, 12).join(", ")}
                      {unansweredIndices.length > 12 ? "..." : ""}). Bạn vẫn muốn nộp bài chứ?
                    </p>
                  ) : (
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                      Bạn đã hoàn thành toàn bộ {initialData.questions.length} câu hỏi. Xác nhận nộp bài ngay?
                    </p>
                  )}
                </div>
              </div>

              {submitError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                  {submitError}
                </div>
              )}

              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSubmitModalOpen(false)}
                  disabled={isSubmitting}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Làm tiếp
                </button>
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={isSubmitting}
                  className="min-h-[44px] rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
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
