"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import "katex/dist/katex.min.css";
import {
  AlertCircle,
  Calculator,
  ChevronLeft,
  Clock,
  Eraser,
  FileText,
  Flag,
  Highlighter,
  Home,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  WifiOff,
  X,
} from "lucide-react";
import { AttemptResultView } from "@/components/exam/AttemptResultView";
import { CasioDrawer } from "@/components/exam/CasioDrawer";
import ExamHighlighter, {
  applySelectionHighlight,
  clearSavedHighlights,
  loadSavedHighlights,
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
  violationCount?: number;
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

export interface TrueFalseProgress {
  answeredCount: number;
  totalCount: number;
  missingKeys: string[];
  status: "unanswered" | "partial" | "complete";
}

/** Computes answered/missing sub-items for a TRUE_FALSE question (counts true and false). */
export function getTrueFalseProgress(
  q: RunnerQuestion,
  val: unknown
): TrueFalseProgress {
  const rawSubs = Array.isArray(q.options)
    ? (q.options as Array<{ key?: unknown }>)
        .map((o) => (typeof o?.key === "string" ? o.key.trim() : ""))
        .filter(Boolean)
    : [];
  const keys = rawSubs.length > 0 ? rawSubs : ["a", "b", "c", "d"];
  const map =
    val && typeof val === "object" && !Array.isArray(val)
      ? (val as Record<string, unknown>)
      : {};

  const missingKeys: string[] = [];
  let answeredCount = 0;
  for (const k of keys) {
    if (typeof map[k] === "boolean") {
      answeredCount += 1;
    } else {
      missingKeys.push(k);
    }
  }

  const status =
    answeredCount === 0
      ? "unanswered"
      : answeredCount < keys.length
        ? "partial"
        : "complete";

  return {
    answeredCount,
    totalCount: keys.length,
    missingKeys,
    status,
  };
}

export function getQuestionStatus(
  q: RunnerQuestion,
  val: unknown
): "unanswered" | "partial" | "complete" {
  if (val === null || val === undefined) return "unanswered";
  if (q.type === "MCQ" || q.type === "SHORT_ANSWER") {
    return typeof val === "string" && val.trim().length > 0 ? "complete" : "unanswered";
  }
  if (q.type === "TRUE_FALSE") {
    return getTrueFalseProgress(q, val).status;
  }
  return "unanswered";
}

/**
 * Finds the next question index (wrapping around from currentIndex + 1) whose
 * status is not "complete" (unanswered or partial TRUE_FALSE). Returns -1 if
 * all questions are complete or the list is empty.
 */
export function findNextUnansweredQuestionIndex(
  questions: RunnerQuestion[],
  answers: Record<string, unknown>,
  currentIndex: number
): number {
  const total = questions.length;
  if (total === 0) return -1;

  const normalized =
    Number.isInteger(currentIndex) && currentIndex >= 0
      ? currentIndex % total
      : -1;
  const start = normalized >= 0 ? (normalized + 1) % total : 0;

  for (let offset = 0; offset < total; offset += 1) {
    const idx = (start + offset) % total;
    const q = questions[idx];
    if (getQuestionStatus(q, answers[q.id]) !== "complete") {
      return idx;
    }
  }
  return -1;
}

export interface SafeStorageResult<T> {
  ok: boolean;
  value: T;
}

export function safeStorageGet(
  key: string,
  storage?: Pick<Storage, "getItem"> | null
): SafeStorageResult<string | null> {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return { ok: false, value: null };
  try {
    return { ok: true, value: store.getItem(key) };
  } catch {
    return { ok: false, value: null };
  }
}

export function safeStorageSet(
  key: string,
  value: string,
  storage?: Pick<Storage, "setItem"> | null
): boolean {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return false;
  try {
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeStorageRemove(
  key: string,
  storage?: Pick<Storage, "removeItem"> | null
): boolean {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return false;
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export interface StoredDraftSnapshot {
  answers?: Record<string, unknown>;
  flaggedQuestionIds?: string[];
  dirtyQuestionIds?: string[];
  flagsDirty?: boolean;
  updatedAt?: number;
}

export function parseStoredDraft(raw: string | null): StoredDraftSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as StoredDraftSnapshot;
  } catch {
    return null;
  }
}

/**
 * Merges ONLY unsynced dirty questions (and flags if flagsDirty) onto server-loaded state
 * so F5 reload never overwrites newer server answers from another tab with stale cached entries.
 */
export function mergeRestoredAttemptDraft(
  serverAnswers: Record<string, unknown>,
  serverFlags: string[],
  snapshot: StoredDraftSnapshot | null
): {
  answers: Record<string, unknown>;
  flaggedQuestionIds: string[];
  dirtyQuestionIds: string[];
  flagsDirty: boolean;
} {
  const baseAnswers = { ...(serverAnswers ?? {}) };
  const baseFlags = Array.isArray(serverFlags) ? [...serverFlags] : [];
  if (!snapshot) {
    return {
      answers: baseAnswers,
      flaggedQuestionIds: baseFlags,
      dirtyQuestionIds: [],
      flagsDirty: false,
    };
  }

  const dirtyIds = Array.isArray(snapshot.dirtyQuestionIds)
    ? snapshot.dirtyQuestionIds.filter((id): id is string => typeof id === "string")
    : snapshot.answers && typeof snapshot.answers === "object"
      ? Object.keys(snapshot.answers)
      : [];

  if (snapshot.answers && typeof snapshot.answers === "object") {
    for (const qid of dirtyIds) {
      if (Object.prototype.hasOwnProperty.call(snapshot.answers, qid)) {
        baseAnswers[qid] = snapshot.answers[qid];
      }
    }
  }

  const flagsDirty = Boolean(snapshot.flagsDirty);
  const mergedFlags =
    flagsDirty && Array.isArray(snapshot.flaggedQuestionIds)
      ? snapshot.flaggedQuestionIds.filter((id): id is string => typeof id === "string")
      : baseFlags;

  return {
    answers: baseAnswers,
    flaggedQuestionIds: mergedFlags,
    dirtyQuestionIds: dirtyIds,
    flagsDirty,
  };
}

/** Checks whether a question card rect overlaps the visible viewport below the sticky header. */
export function isRectVisibleBelowHeader(
  rect: { top: number; bottom: number },
  headerBottomPx: number,
  viewportHeight: number
): boolean {
  return rect.bottom > headerBottomPx && rect.top < viewportHeight;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export type ExamShortcutAction =
  | { type: "select_option"; questionId: string; optionKey: string }
  | { type: "navigate"; questionId: string };

export interface ResolveExamShortcutInput {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  targetTagName?: string | null;
  targetInputType?: string | null;
  targetIsContentEditable?: boolean;
  highlightMode: boolean;
  submitModalOpen: boolean;
  isSubmitted: boolean;
  isSubmitting?: boolean;
  mobilePaletteOpen?: boolean;
  inCasioDrawer?: boolean;
  inMathPad?: boolean;
  isReadOnly?: boolean;
  questions: RunnerQuestion[];
  activeQuestionId: string | null;
  optionOrder: Record<string, string[]>;
  examMode?: string;
}

/** Resolves displayed MCQ options respecting shuffled optionOrder (unless PDF_SHEET), with A-D fallback. */
export function getOrderedMcqOptions(
  q: RunnerQuestion,
  optionOrder: Record<string, string[]>,
  examMode?: string
): McqOptionItem[] {
  const rawOpts = Array.isArray(q.options) ? (q.options as McqOptionItem[]) : [];
  if (examMode === "PDF_SHEET") {
    return rawOpts.length > 0
      ? rawOpts
      : ["A", "B", "C", "D"].map((k) => ({ key: k, html: k }));
  }
  const orderKeys = optionOrder[q.id] ?? rawOpts.map((o) => o.key);
  const optMap = new Map(rawOpts.map((o) => [o.key, o]));
  const orderedOpts = orderKeys
    .map((k) => optMap.get(k))
    .filter((o): o is McqOptionItem => Boolean(o));
  return orderedOpts.length > 0
    ? orderedOpts
    : ["A", "B", "C", "D"].map((k) => ({ key: k, html: k }));
}

/** Maps a keyboard event to an exam shortcut action while guarding inputs and modal/highlight states. */
export function resolveExamShortcut(
  input: ResolveExamShortcutInput
): ExamShortcutAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey) return null;
  if (
    input.highlightMode ||
    input.submitModalOpen ||
    input.isSubmitted ||
    input.isSubmitting ||
    input.mobilePaletteOpen ||
    input.inCasioDrawer ||
    input.inMathPad ||
    input.isReadOnly
  ) {
    return null;
  }
  if (input.questions.length === 0) return null;

  const tag = (input.targetTagName ?? "").toUpperCase();
  const inputType = (input.targetInputType ?? "").toLowerCase();
  if (
    input.targetIsContentEditable ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    tag === "IFRAME"
  ) {
    return null;
  }
  if (tag === "INPUT" && inputType !== "radio" && inputType !== "checkbox") {
    return null;
  }

  const currentIdx = input.activeQuestionId
    ? input.questions.findIndex((q) => q.id === input.activeQuestionId)
    : 0;
  const resolvedIdx = currentIdx >= 0 ? currentIdx : 0;
  const activeQuestion = input.questions[resolvedIdx];
  if (!activeQuestion) return null;

  if (input.key === "ArrowRight" || input.key === "ArrowDown") {
    const nextIdx = Math.min(input.questions.length - 1, resolvedIdx + 1);
    if (nextIdx === resolvedIdx) return null;
    return { type: "navigate", questionId: input.questions[nextIdx].id };
  }

  if (input.key === "ArrowLeft" || input.key === "ArrowUp") {
    const prevIdx = Math.max(0, resolvedIdx - 1);
    if (prevIdx === resolvedIdx) return null;
    return { type: "navigate", questionId: input.questions[prevIdx].id };
  }

  const optionIdx = ["A", "B", "C", "D"].indexOf(input.key.toUpperCase());
  if (optionIdx >= 0) {
    if (activeQuestion.type !== "MCQ") return null;
    const targetOpt = getOrderedMcqOptions(
      activeQuestion,
      input.optionOrder,
      input.examMode
    )[optionIdx];
    if (!targetOpt) return null;
    return {
      type: "select_option",
      questionId: activeQuestion.id,
      optionKey: targetOpt.key,
    };
  }

  return null;
}

export type TimeWarningLevel = "normal" | "warn5" | "warn1";

/** Classifies remaining exam time into normal (>5m), warn5 (<=5m), or warn1 (<=1m). */
export function getTimeWarningLevel(remainingSeconds: number): TimeWarningLevel {
  if (remainingSeconds <= 60) return "warn1";
  if (remainingSeconds <= 300) return "warn5";
  return "normal";
}

export type ExamFontScale = "sm" | "base" | "lg" | "xl";
export const EXAM_FONT_SCALES: readonly ExamFontScale[] = ["sm", "base", "lg", "xl"];
export const EXAM_FONT_STORAGE_KEY = "azuta_exam_font_scale";

const EXAM_TEXT_SIZE_CLASS: Record<ExamFontScale, string> = {
  sm: "text-sm leading-relaxed",
  base: "text-base leading-relaxed",
  lg: "text-lg leading-relaxed",
  xl: "text-xl leading-relaxed",
};

const EXAM_PROSE_SIZE_CLASS: Record<ExamFontScale, string> = {
  sm: "prose-sm",
  base: "prose-base",
  lg: "prose-lg",
  xl: "prose-xl",
};

export const AUTO_SAVE_DEBOUNCE_MS = 1500;
export const AUTO_SUBMIT_JITTER_MAX_MS = 4500;

/** Extracts only dirty question answers for delta-only auto-save payloads. */
export function pickDirtyAnswers(
  allAnswers: Record<string, unknown>,
  dirtyIds: Iterable<string>
): Record<string, unknown> {
  const delta: Record<string, unknown> = {};
  for (const qid of dirtyIds) {
    if (Object.prototype.hasOwnProperty.call(allAnswers, qid)) {
      delta[qid] = allAnswers[qid];
    }
  }
  return delta;
}

/** Computes 0–4500ms random jitter to stagger simultaneous timer-expiry submissions. */
export function getAutoSubmitJitterMs(rng: () => number = Math.random): number {
  const clamped = Math.min(1, Math.max(0, rng()));
  return Math.floor(clamped * (AUTO_SUBMIT_JITTER_MAX_MS + 1));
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

  const initialStorageProbe = useMemo(() => {
    const res = safeStorageGet(storageKey);
    const snapshot = res.ok ? parseStoredDraft(res.value) : null;
    const merged = mergeRestoredAttemptDraft(
      initialData.answers ?? {},
      initialData.flaggedQuestionIds ?? [],
      snapshot
    );
    return {
      storageReadOk: res.ok,
      ...merged,
    };
    // Initial snapshot read once on mount for attemptId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const [answers, setAnswers] = useState<Record<string, unknown>>(
    () => initialStorageProbe.answers
  );
  const [flaggedIds, setFlaggedIds] = useState<string[]>(
    () => initialStorageProbe.flaggedQuestionIds
  );

  const [violationCount, setViolationCount] = useState(
    () => initialData.violationCount ?? 0
  );
  const [saveState, setSaveState] = useState<
    "idle" | "saving" | "synced" | "local_only" | "error"
  >("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [storageUnavailable, setStorageUnavailable] = useState(
    () => typeof window !== "undefined" && !initialStorageProbe.storageReadOk
  );
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAutoSubmitting, setIsAutoSubmitting] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lateEditsNotice, setLateEditsNotice] = useState(false);
  const [result, setResult] = useState<VisibleAttemptResult | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [casioOpen, setCasioOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const [headerOffsetPx, setHeaderOffsetPx] = useState(112);
  const [timeToast, setTimeToast] = useState<{
    level: "warn5" | "warn1";
    message: string;
  } | null>(null);
  const [fontScale, setFontScale] = useState<ExamFontScale>(() => {
    const res = safeStorageGet(EXAM_FONT_STORAGE_KEY);
    if (res.ok && res.value && EXAM_FONT_SCALES.includes(res.value as ExamFontScale)) {
      return res.value as ExamFontScale;
    }
    return "base";
  });
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
    () => initialData.questions[0]?.id ?? null
  );

  // Highlighter state
  const [highlightMode, setHighlightMode] = useState(false);
  const [highlightCollapsed, setHighlightCollapsed] = useState(false);
  const [activeHighlightColor, setActiveHighlightColor] =
    useState<HighlightColorKey>("yellow");
  const [highlights, setHighlights] = useState<HighlightItem[]>(() =>
    loadSavedHighlights(highlightStorageKey)
  );

  const examContainerRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const dirtyRef = useRef<boolean>(
    initialStorageProbe.dirtyQuestionIds.length > 0 || initialStorageProbe.flagsDirty
  );
  const saveSeqRef = useRef<number>(0);
  const dirtyQuestionIdsRef = useRef<Set<string>>(
    new Set(initialStorageProbe.dirtyQuestionIds)
  );
  const flagsDirtyRef = useRef<boolean>(initialStorageProbe.flagsDirty);
  const inFlightSaveRef = useRef<Promise<boolean> | null>(null);
  const lastServerVersionRef = useRef<string | null>(null);
  const frozenSubmitAnswersRef = useRef<Record<string, unknown> | null>(null);
  const submittingRef = useRef<boolean>(false);
  const submittedRef = useRef<boolean>(false);
  const autoSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTouchEndRef = useRef<number>(0);
  const answersRef = useRef(answers);
  const flaggedRef = useRef(flaggedIds);
  answersRef.current = answers;
  flaggedRef.current = flaggedIds;

  // Persist chosen font scale in safe localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const ok = safeStorageSet(EXAM_FONT_STORAGE_KEY, fontScale);
    if (!ok) setStorageUnavailable(true);
  }, [fontScale]);

  // Dynamically measure sticky header height for accurate scrollMarginTop
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof window === "undefined") return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setHeaderOffsetPx(h + 12);
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [mobileToolsOpen, timeToast, submitError, saveError, isOffline]);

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
    (nextAnswers: Record<string, unknown>, nextFlags: string[]): boolean => {
      if (submittedRef.current) return false;
      const ok = safeStorageSet(
        storageKey,
        JSON.stringify({
          answers: nextAnswers,
          flaggedQuestionIds: nextFlags,
          dirtyQuestionIds: Array.from(dirtyQuestionIdsRef.current),
          flagsDirty: flagsDirtyRef.current,
          updatedAt: Date.now(),
        })
      );
      if (!ok && typeof window !== "undefined") {
        setStorageUnavailable(true);
      }
      return ok;
    },
    [storageKey]
  );

  const flushToServer = useCallback(async (): Promise<boolean> => {
    if (submittedRef.current || result) return true;
    if (inFlightSaveRef.current) {
      return inFlightSaveRef.current;
    }

    const run = (async (): Promise<boolean> => {
      while (true) {
        if (submittedRef.current) return true;
        const seqAtStart = saveSeqRef.current;
        const sentIds = Array.from(dirtyQuestionIdsRef.current);
        const sendFlags = flagsDirtyRef.current;
        if (sentIds.length === 0 && !sendFlags) {
          dirtyRef.current = false;
          return true;
        }

        const deltaAnswers = pickDirtyAnswers(answersRef.current, sentIds);
        setSaveState("saving");
        try {
          const payload: {
            answers?: Record<string, unknown>;
            flaggedQuestionIds?: string[];
          } = {};
          if (Object.keys(deltaAnswers).length > 0) {
            payload.answers = deltaAnswers;
          }
          if (sendFlags) {
            payload.flaggedQuestionIds = flaggedRef.current;
          }

          const res = await fetch(`/api/attempts/${initialData.attemptId}/answers`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            keepalive: true,
            body: JSON.stringify(payload),
          });
          if (submittedRef.current) return true;
          if (!res.ok) {
            if (res.status === 403 || res.status === 409) {
              setSaveState("error");
              setSaveError("Không thể lưu: phiên làm bài đã khóa hoặc hết thời gian.");
              return false;
            }
            throw new Error("save failed");
          }
          const data = (await res.json()) as {
            savedAt?: string;
            serverVersion?: string;
          };
          if (submittedRef.current) return true;
          lastServerVersionRef.current = data.serverVersion ?? data.savedAt ?? null;
          setIsOffline(false);
          setSaveError(null);
          setLastSavedAt(data.savedAt ?? new Date().toISOString());

          if (saveSeqRef.current === seqAtStart) {
            dirtyQuestionIdsRef.current.clear();
            flagsDirtyRef.current = false;
            dirtyRef.current = false;
            safeStorageRemove(storageKey);
            setSaveState("synced");
            return true;
          }
          // Newer edits arrived while PUT was in flight; serialize next flush immediately
          dirtyRef.current = true;
        } catch {
          if (submittedRef.current) return true;
          const savedLocally = persistQueueLocal(answersRef.current, flaggedRef.current);
          if (typeof navigator !== "undefined" && !navigator.onLine) {
            setIsOffline(true);
          }
          setSaveError(
            savedLocally
              ? "Không thể đồng bộ đáp án lên máy chủ. Đáp án đã tạm lưu trên thiết bị."
              : "Không thể đồng bộ đáp án và không lưu được bản dự phòng cục bộ."
          );
          setSaveState(savedLocally ? "local_only" : "error");
          return false;
        }
      }
    })();

    inFlightSaveRef.current = run;
    try {
      return await run;
    } finally {
      if (inFlightSaveRef.current === run) {
        inFlightSaveRef.current = null;
      }
    }
  }, [initialData.attemptId, persistQueueLocal, result, storageKey]);

  // Debounced delta auto-save (1500ms)
  useEffect(() => {
    if (!dirtyRef.current || result) return;
    const savedLocally = persistQueueLocal(answers, flaggedIds);
    const timer = setTimeout(() => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOffline(true);
        setSaveState(savedLocally ? "local_only" : "error");
        return;
      }
      void flushToServer();
    }, AUTO_SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [answers, flaggedIds, flushToServer, persistQueueLocal, result]);

  // Track online/offline status & flush pending answers on reconnect
  useEffect(() => {
    const onOffline = () => {
      setIsOffline(true);
      const savedLocally = dirtyRef.current
        ? persistQueueLocal(answersRef.current, flaggedRef.current)
        : !storageUnavailable;
      setSaveState(savedLocally ? "local_only" : "error");
    };
    const onOnline = () => {
      setIsOffline(false);
      const draftCheck = safeStorageGet(storageKey);
      if (dirtyRef.current || Boolean(draftCheck.value)) {
        void flushToServer();
      }
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [flushToServer, persistQueueLocal, storageKey, storageUnavailable]);

  // Flush any restored dirty queue immediately on mount
  useEffect(() => {
    if (dirtyRef.current) {
      void flushToServer();
    }
  }, [flushToServer]);

  const autoSubmittedRef = useRef(false);

  const handleSubmit = useCallback(
    async (isAutoSubmit = false) => {
      if (submittingRef.current || result) return;
      if (autoSubmitTimerRef.current) {
        clearTimeout(autoSubmitTimerRef.current);
        autoSubmitTimerRef.current = null;
      }
      const shouldFreeze = isAutoSubmit || isTimeUpRef.current;
      if (shouldFreeze && !frozenSubmitAnswersRef.current) {
        frozenSubmitAnswersRef.current = { ...answersRef.current };
      }
      const submitSnapshot = shouldFreeze
        ? frozenSubmitAnswersRef.current!
        : { ...answersRef.current };

      submittingRef.current = true;
      setIsSubmitting(true);
      setIsAutoSubmitting(isAutoSubmit);
      setSubmitError(null);
      try {
        const res = await fetch(`/api/attempts/${initialData.attemptId}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: submitSnapshot }),
        });
        const data = (await res.json()) as {
          error?: string;
          ignoredLateEdits?: boolean;
          result?: VisibleAttemptResult;
        };
        if (!res.ok || !data.result) {
          if (isAutoSubmit) autoSubmittedRef.current = false;
          setSubmitError(data.error || "Không thể nộp bài. Vui lòng thử lại.");
          return;
        }
        if (data.ignoredLateEdits) {
          setLateEditsNotice(true);
        }
        submittedRef.current = true;
        dirtyRef.current = false;
        dirtyQuestionIdsRef.current.clear();
        flagsDirtyRef.current = false;
        safeStorageRemove(storageKey);
        clearSavedHighlights(highlightStorageKey);
        setHighlightMode(false);
        setCasioOpen(false);
        setSubmitModalOpen(false);
        setMobilePaletteOpen(false);
        setResult(data.result);
      } catch {
        if (isAutoSubmit) autoSubmittedRef.current = false;
        setSubmitError("Mất kết nối mạng khi nộp bài. Vui lòng thử lại.");
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
        setIsAutoSubmitting(false);
      }
    },
    [highlightStorageKey, initialData.attemptId, result, storageKey]
  );

  // Countdown tick & jittered auto-submit at 0
  const shownWarn5Ref = useRef(false);
  const shownWarn1Ref = useRef(false);
  const isTimeUp = remainingMs <= 0;
  const isTimeUpRef = useRef(isTimeUp);
  isTimeUpRef.current = isTimeUp;
  const timeWarningLevel = getTimeWarningLevel(Math.ceil(remainingMs / 1000));

  useEffect(() => {
    if (result) return;
    const interval = setInterval(() => {
      const left = Math.max(0, expiresAtMs - (Date.now() + serverOffsetMs));
      setRemainingMs(left);
      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        if (!frozenSubmitAnswersRef.current) {
          frozenSubmitAnswersRef.current = { ...answersRef.current };
        }
        clearInterval(interval);
        setIsAutoSubmitting(true);
        const jitterMs = getAutoSubmitJitterMs();
        autoSubmitTimerRef.current = setTimeout(() => {
          autoSubmitTimerRef.current = null;
          void handleSubmit(true);
        }, jitterMs);
      }
    }, 1000);
    return () => {
      clearInterval(interval);
      if (autoSubmitTimerRef.current) {
        clearTimeout(autoSubmitTimerRef.current);
        autoSubmitTimerRef.current = null;
      }
    };
  }, [expiresAtMs, handleSubmit, result, serverOffsetMs]);

  useEffect(() => {
    if (result || remainingMs <= 0) return;
    if (timeWarningLevel === "warn1" && !shownWarn1Ref.current) {
      shownWarn1Ref.current = true;
      shownWarn5Ref.current = true;
      setTimeToast({
        level: "warn1",
        message:
          "Còn dưới 1 phút! Hãy rà soát nhanh các câu đặt cờ hoặc chưa trả lời trước khi hết giờ.",
      });
    } else if (timeWarningLevel === "warn5" && !shownWarn5Ref.current) {
      shownWarn5Ref.current = true;
      setTimeToast({
        level: "warn5",
        message:
          "Còn dưới 5 phút làm bài. Hãy kiểm tra lại các câu đặt cờ và câu chưa trả lời.",
      });
    }
  }, [remainingMs, result, timeWarningLevel]);

  const updateAnswer = useCallback((questionId: string, value: unknown) => {
    if (isTimeUpRef.current || submittingRef.current || submittedRef.current) return;
    saveSeqRef.current += 1;
    dirtyQuestionIdsRef.current.add(questionId);
    dirtyRef.current = true;
    setActiveQuestionId(questionId);
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  }, []);

  const clearAnswer = (q: RunnerQuestion) => {
    if (highlightMode || isTimeUpRef.current || submittingRef.current || submittedRef.current) return;
    const emptyVal = q.type === "TRUE_FALSE" ? {} : "";
    updateAnswer(q.id, emptyVal);
  };

  const toggleFlag = (questionId: string) => {
    if (isTimeUpRef.current || submittingRef.current || submittedRef.current) return;
    saveSeqRef.current += 1;
    flagsDirtyRef.current = true;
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

  const { unansweredIndices, partialQuestions, answeredCount, incompleteCount } =
    useMemo(() => {
      const unanswered: number[] = [];
      const partial: Array<{
        q: RunnerQuestion;
        idx: number;
        progress: TrueFalseProgress;
      }> = [];
      let completeCount = 0;

      initialData.questions.forEach((q, idx) => {
        const val = answers[q.id];
        const status = getQuestionStatus(q, val);
        if (status === "complete") {
          completeCount += 1;
        } else if (status === "partial" && q.type === "TRUE_FALSE") {
          partial.push({
            q,
            idx: idx + 1,
            progress: getTrueFalseProgress(q, val),
          });
        } else {
          unanswered.push(idx + 1);
        }
      });

      return {
        unansweredIndices: unanswered,
        partialQuestions: partial,
        answeredCount: completeCount,
        incompleteCount: initialData.questions.length - completeCount,
      };
    }, [initialData.questions, answers]);

  const scrollToQuestion = useCallback((questionId: string) => {
    setActiveQuestionId(questionId);
    const el = document.getElementById(`q-card-${questionId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const handleJumpToNextUnanswered = useCallback(
    (onAfterSelect?: () => void) => {
      const currentIdx = activeQuestionId
        ? initialData.questions.findIndex((q) => q.id === activeQuestionId)
        : -1;
      const nextIdx = findNextUnansweredQuestionIndex(
        initialData.questions,
        answersRef.current,
        currentIdx
      );
      if (nextIdx < 0) return;
      const target = initialData.questions[nextIdx];
      if (!target) return;
      scrollToQuestion(target.id);
      onAfterSelect?.();
    },
    [activeQuestionId, initialData.questions, scrollToQuestion]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented) return;
      const activeEl =
        typeof document !== "undefined"
          ? (document.activeElement as HTMLElement | null)
          : null;
      const activeTag = (activeEl?.tagName ?? "").toUpperCase();
      if (activeTag === "IFRAME") return;
      const target = e.target as HTMLElement | null;
      const inCasioDrawer = Boolean(
        target?.closest?.('[data-casio-drawer="true"]') ||
          activeEl?.closest?.('[data-casio-drawer="true"]')
      );
      const inMathPad = Boolean(
        target?.closest?.('[data-math-pad="true"]') ||
          activeEl?.closest?.('[data-math-pad="true"]')
      );
      const action = resolveExamShortcut({
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        targetTagName: target?.tagName ?? null,
        targetInputType: target instanceof HTMLInputElement ? target.type : null,
        targetIsContentEditable: Boolean(target?.isContentEditable),
        highlightMode,
        submitModalOpen,
        isSubmitted: Boolean(result),
        isSubmitting: submittingRef.current || isSubmitting,
        mobilePaletteOpen,
        inCasioDrawer,
        inMathPad,
        isReadOnly: isTimeUpRef.current,
        questions: initialData.questions,
        activeQuestionId,
        optionOrder: initialData.optionOrder,
        examMode: initialData.exam.mode,
      });
      if (!action) return;

      if (action.type === "select_option") {
        if (isTimeUpRef.current) return;
        const cardEl = document.getElementById(`q-card-${action.questionId}`);
        if (cardEl && typeof window !== "undefined") {
          const rect = cardEl.getBoundingClientRect();
          const headerBottom = headerRef.current
            ? headerRef.current.getBoundingClientRect().bottom
            : 0;
          if (!isRectVisibleBelowHeader(rect, headerBottom, window.innerHeight)) {
            return;
          }
        }
        e.preventDefault();
        updateAnswer(action.questionId, action.optionKey);
      } else if (action.type === "navigate") {
        e.preventDefault();
        scrollToQuestion(action.questionId);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    highlightMode,
    submitModalOpen,
    result,
    isSubmitting,
    mobilePaletteOpen,
    initialData.questions,
    initialData.optionOrder,
    initialData.exam.mode,
    activeQuestionId,
    scrollToQuestion,
    updateAnswer,
  ]);

  // Render Post-Submit Result View
  if (result) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 py-4">
        {lateEditsNotice && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200"
          >
            Đã quá thời gian đệm nộp bài: hệ thống chấm theo bản đã đồng bộ trên máy chủ trước khi hết hạn (chỉnh sửa trễ hơn không được tính).
          </div>
        )}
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
  const fontScaleIdx = EXAM_FONT_SCALES.indexOf(fontScale);
  const textSizeClass = EXAM_TEXT_SIZE_CLASS[fontScale];
  const proseSizeClass = EXAM_PROSE_SIZE_CLASS[fontScale];
  const displayCandidate =
    studentName || initialData.studentName || `Mã đề ${initialData.examCode}`;

  const renderQuestionInputs = (q: RunnerQuestion) => {
    const val = answers[q.id];

    if (q.type === "MCQ") {
      const fallbackKeys = getOrderedMcqOptions(
        q,
        initialData.optionOrder,
        initialData.exam.mode
      );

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
                  disabled={isTimeUp}
                  onClick={() => {
                    if (highlightMode || isTimeUp) return;
                    updateAnswer(q.id, opt.key);
                  }}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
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
                  if (highlightMode || isTimeUp) {
                    e.preventDefault();
                  }
                }}
                className={`flex items-start gap-3 rounded-lg border p-3 transition ${textSizeClass} ${
                  highlightMode ? "cursor-text" : isTimeUp ? "cursor-not-allowed opacity-75" : "cursor-pointer"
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
                  disabled={isTimeUp}
                  onChange={() => {
                    if (highlightMode || isTimeUp) return;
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
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60 ${textSizeClass}`}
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
                    disabled={isTimeUp}
                    onClick={() => {
                      if (highlightMode || isTimeUp) return;
                      updateAnswer(q.id, { ...currentMap, [sub.key]: true });
                    }}
                    className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
                      subVal === true
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
                    }`}
                  >
                    Đúng
                  </button>
                  <button
                    type="button"
                    disabled={isTimeUp}
                    onClick={() => {
                      if (highlightMode || isTimeUp) return;
                      updateAnswer(q.id, { ...currentMap, [sub.key]: false });
                    }}
                    className={`min-h-[40px] rounded-lg border px-3.5 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 ${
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
        <div
          data-math-pad="true"
          className={isTimeUp ? "pointer-events-none opacity-65" : ""}
        >
          <MathSymbolPad
            value={currentStr}
            onChange={(nextVal) => updateAnswer(q.id, nextVal)}
            placeholder="Đáp án của bạn"
          />
        </div>
      </div>
    );
  };

  let lastRenderedSectionId: string | null = null;

  const renderQuestionPalette = (options?: { onAfterSelect?: () => void; mobile?: boolean }) => (
    <>
      <p className="mb-2.5 text-[11px] text-slate-500 dark:text-slate-400">
        Phím tắt: A–D chọn · ←/→ chuyển câu
      </p>
      <button
        type="button"
        disabled={incompleteCount === 0}
        onClick={() => handleJumpToNextUnanswered(options?.onAfterSelect)}
        className={`mb-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition sm:text-sm ${
          incompleteCount === 0
            ? "cursor-default border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
            : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 active:scale-[0.99] dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50"
        }`}
      >
        {incompleteCount === 0 ? (
          <span>Đã hoàn thành 100%</span>
        ) : (
          <span>Câu chưa làm ({incompleteCount})</span>
        )}
      </button>
      <div className="space-y-3">
        {sidebarGroups.map((group) => (
          <div key={`${options?.mobile ? "m" : "d"}-${group.key}`}>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {group.title}
            </div>
            <div
              className={`grid grid-cols-5 gap-1.5 sm:grid-cols-6 ${
                options?.mobile ? "" : "lg:grid-cols-5"
              }`}
            >
              {group.items.map(({ q, idx }) => {
                const status = getQuestionStatus(q, answers[q.id]);
                const flagged = flaggedIds.includes(q.id);
                const isActive = activeQuestionId === q.id;
                return (
                  <button
                    key={`${options?.mobile ? "m" : "d"}-${q.id}`}
                    type="button"
                    onClick={() => {
                      scrollToQuestion(q.id);
                      options?.onAfterSelect?.();
                    }}
                    className={`relative flex ${
                      options?.mobile ? "h-10" : "h-9"
                    } items-center justify-center rounded-lg border text-xs font-semibold transition ${
                      isActive
                        ? "ring-2 ring-blue-500/50 ring-offset-1 dark:ring-offset-slate-900"
                        : ""
                    } ${
                      flagged
                        ? "border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-600 dark:bg-amber-900/40 dark:text-amber-200"
                        : status === "complete"
                          ? "border-blue-600 bg-blue-600 text-white"
                          : status === "partial"
                            ? "border-dashed border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-500/70 dark:bg-amber-950/40 dark:text-amber-200"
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
      <div
        className={`mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300 ${
          options?.mobile ? "flex flex-wrap gap-4" : "space-y-1.5"
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded bg-blue-600" />
          <span>Đã trả lời ({answeredCount})</span>
        </div>
        {partialQuestions.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded border border-dashed border-amber-500 bg-amber-50 dark:bg-amber-950/50" />
            <span>Chưa đủ ý ({partialQuestions.length})</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded border border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800" />
          <span>Chưa trả lời ({unansweredIndices.length})</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded border border-amber-400 bg-amber-100 dark:border-amber-600 dark:bg-amber-900/40" />
          <span>Đặt cờ ({flaggedIds.length})</span>
        </div>
      </div>
    </>
  );

  return (
    <SupervisionGuard
      attemptId={initialData.attemptId}
      enableSupervision={initialData.exam.enableSupervision}
      blockCopyPaste={initialData.exam.blockCopyPaste}
      isSubmitted={Boolean(result)}
      initialViolationCount={initialData.violationCount ?? 0}
      onViolationCountChange={setViolationCount}
    >
      <div className="exam-print-blocked hidden rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm font-semibold text-red-700">
        Không được phép in hoặc lưu PDF bài thi đang trong chế độ giám sát.
      </div>

      <div
        ref={examContainerRef}
        onMouseUp={(e) => {
          if (Date.now() - lastTouchEndRef.current < 500) return;
          handleHighlightPointerEnd(e.target, true);
        }}
        onTouchEnd={(e) => {
          lastTouchEndRef.current = Date.now();
          handleHighlightPointerEnd(e.target, false);
        }}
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
        <header
          ref={headerRef}
          className="sticky top-0 z-20 mb-4 flex flex-col gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white/95 px-3 pt-2 pb-3 shadow-sm backdrop-blur sm:px-4 sm:pt-2.5 sm:pb-3.5 dark:border-slate-700 dark:bg-slate-900/95"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              {onExitToLobby ? (
                <button
                  type="button"
                  onClick={onExitToLobby}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:min-h-[42px] sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">Quay lại</span>
                </button>
              ) : (
                <Link
                  href="/"
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:min-h-[42px] sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">Quay lại</span>
                </Link>
              )}

              <div className="min-w-0 flex-1">
                <div className="hidden flex-wrap items-center gap-2 md:flex">
                  <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base dark:text-slate-100">
                    {initialData.exam.title}
                  </h1>
                  <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                    Mã đề: {initialData.examCode}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                  <span className="hidden font-medium text-slate-700 sm:inline dark:text-slate-200">
                    Thí sinh: {displayCandidate}
                  </span>
                  <span className="hidden sm:inline">·</span>
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {answeredCount}/{initialData.questions.length}
                  </span>
                  {saveState === "saving" && <span>Đang lưu...</span>}
                  {saveState === "synced" && lastSavedAt && (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Đã đồng bộ
                    </span>
                  )}
                  {saveState === "local_only" && (
                    <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                      <WifiOff className="h-3.5 w-3.5" />
                      Chỉ lưu trên máy
                    </span>
                  )}
                  {saveState === "error" && (
                    <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                      Chưa lưu được
                    </span>
                  )}
                  {initialData.exam.enableSupervision && (
                    <span
                      title="Vi phạm được ghi nhận báo về nhà trường / giáo viên bộ môn"
                      className={`hidden items-center gap-1 sm:inline-flex ${
                        violationCount > 0
                          ? "font-semibold text-amber-700 dark:text-amber-300"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      Vi phạm: {violationCount}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <div
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 font-mono text-xs font-bold sm:gap-1.5 sm:px-2.5 sm:text-sm ${
                  timeWarningLevel === "warn1"
                    ? "animate-pulse border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-300"
                    : timeWarningLevel === "warn5"
                      ? "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-300"
                      : "border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                }`}
              >
                <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                <span>{formatCountdown(remainingMs)}</span>
              </div>

              <button
                type="button"
                onClick={() => setMobileToolsOpen((prev) => !prev)}
                aria-expanded={mobileToolsOpen}
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition md:hidden ${
                  mobileToolsOpen
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Công cụ</span>
              </button>

              {/* Desktop inline tool controls */}
              <div className="hidden items-center gap-2 md:flex">
                <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      setFontScale(EXAM_FONT_SCALES[Math.max(0, fontScaleIdx - 1)])
                    }
                    disabled={fontScaleIdx <= 0}
                    title="Giảm cỡ chữ"
                    aria-label="Giảm cỡ chữ"
                    className="inline-flex min-h-[42px] items-center justify-center px-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    A−
                  </button>
                  <span className="h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() =>
                      setFontScale(
                        EXAM_FONT_SCALES[
                          Math.min(EXAM_FONT_SCALES.length - 1, fontScaleIdx + 1)
                        ]
                      )
                    }
                    disabled={fontScaleIdx >= EXAM_FONT_SCALES.length - 1}
                    title="Tăng cỡ chữ"
                    aria-label="Tăng cỡ chữ"
                    className="inline-flex min-h-[42px] items-center justify-center px-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    A+
                  </button>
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
                  onClick={() => setCasioOpen((prev) => !prev)}
                  aria-pressed={casioOpen}
                  title="Mở máy tính Casio fx-880BTG"
                  className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
                    casioOpen
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  <Calculator className="h-4 w-4" />
                  <span>Casio</span>
                </button>

                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-4 w-4" />
                  ) : (
                    <Maximize2 className="h-4 w-4" />
                  )}
                  <span>Toàn màn hình</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSubmitModalOpen(true)}
                disabled={isSubmitting}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:min-h-[42px] sm:px-4 sm:py-2 sm:text-sm"
              >
                <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                Nộp bài
              </button>
            </div>
          </div>

          {/* Collapsible mobile tools drawer row */}
          {mobileToolsOpen && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 md:hidden dark:border-slate-800">
              <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    setFontScale(EXAM_FONT_SCALES[Math.max(0, fontScaleIdx - 1)])
                  }
                  disabled={fontScaleIdx <= 0}
                  title="Giảm cỡ chữ"
                  aria-label="Giảm cỡ chữ"
                  className="inline-flex min-h-[38px] items-center justify-center px-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:text-slate-200"
                >
                  A−
                </button>
                <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() =>
                    setFontScale(
                      EXAM_FONT_SCALES[
                        Math.min(EXAM_FONT_SCALES.length - 1, fontScaleIdx + 1)
                      ]
                    )
                  }
                  disabled={fontScaleIdx >= EXAM_FONT_SCALES.length - 1}
                  title="Tăng cỡ chữ"
                  aria-label="Tăng cỡ chữ"
                  className="inline-flex min-h-[38px] items-center justify-center px-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:text-slate-200"
                >
                  A+
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setHighlightMode((prev) => !prev);
                  setHighlightCollapsed(false);
                }}
                aria-pressed={highlightMode}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  highlightMode
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                <Highlighter className="h-3.5 w-3.5" />
                <span>Đánh dấu</span>
              </button>

              <button
                type="button"
                onClick={() => setCasioOpen((prev) => !prev)}
                aria-pressed={casioOpen}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  casioOpen
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                <Calculator className="h-3.5 w-3.5" />
                <span>Casio</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                <span>Toàn màn hình</span>
              </button>
            </div>
          )}

          {/* Smooth bottom-edge Exam Progress Bar */}
          <div
            role="progressbar"
            aria-label="Tiến độ hoàn thành bài thi"
            aria-valuemin={0}
            aria-valuemax={initialData.questions.length}
            aria-valuenow={answeredCount}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-slate-200/80 dark:bg-slate-800"
          >
            <div
              className={`h-full w-full origin-left transition-transform duration-300 ease-out ${
                initialData.questions.length > 0 &&
                answeredCount >= initialData.questions.length
                  ? "bg-emerald-500 dark:bg-emerald-400"
                  : "bg-blue-600 dark:bg-blue-500"
              }`}
              style={{
                transform: `scaleX(${
                  initialData.questions.length > 0
                    ? Math.min(1, answeredCount / initialData.questions.length)
                    : 0
                })`,
              }}
            />
          </div>
        </header>

        {/* Floating Highlighter Popover */}
        <ExamHighlighter
          isOpen={highlightMode}
          isCollapsed={highlightCollapsed}
          activeColor={activeHighlightColor}
          highlights={highlights}
          storageKey={highlightStorageKey}
          containerRef={examContainerRef}
          onHighlightsRestore={setHighlights}
          onToggleCollapse={() => setHighlightCollapsed((c) => !c)}
          onClose={() => setHighlightMode(false)}
          onSelectColor={setActiveHighlightColor}
          onScrollToHighlight={handleScrollToHighlight}
          onRemoveHighlight={handleRemoveHighlight}
          onClearAll={handleClearAllHighlights}
        />

        <CasioDrawer open={casioOpen} onClose={() => setCasioOpen(false)} />

        {/* Auto-Submit / Submit Error Sticky Banner (outside modal) */}
        {(isAutoSubmitting || submitError) && (
          <div
            role="alert"
            className={`sticky top-20 z-20 mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-3 text-xs shadow-sm sm:text-sm ${
              submitError
                ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-700 dark:bg-rose-950/80 dark:text-rose-100"
                : "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-700 dark:bg-blue-950/80 dark:text-blue-100"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                {submitError ?? "Hết giờ làm bài. Đang tự động nộp bài..."}
              </span>
            </div>
            {submitError && (
              <button
                type="button"
                onClick={() => void handleSubmit(false)}
                disabled={isSubmitting}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSubmitting ? "animate-spin" : ""}`} />
                Thử nộp lại
              </button>
            )}
          </div>
        )}

        {/* One-shot Low-Time Reminder Toast/Banner */}
        {timeToast && (
          <div
            role="status"
            className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs sm:text-sm ${
              timeToast.level === "warn1"
                ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
                : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2 font-medium">
              <Clock className="h-4 w-4 shrink-0" />
              <span>{timeToast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setTimeToast(null)}
              aria-label="Đóng nhắc nhở thời gian"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-current/70 hover:bg-black/5 hover:text-current dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Safe LocalStorage Unavailable Notice */}
        {storageUnavailable && (
          <div
            role="status"
            className="mb-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
          >
            Thiết bị không lưu được bản dự phòng cục bộ (vẫn đồng bộ trực tuyến).
          </div>
        )}

        {/* Offline / Auto-Save Recovery Banner */}
        {(isOffline || saveState === "local_only" || saveState === "error" || saveError) && (
          <div
            role="status"
            className={`mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-2.5 text-xs sm:text-sm ${
              saveError && !isOffline
                ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
                : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2 font-medium">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                {isOffline
                  ? "Mất kết nối mạng. Đáp án đang được lưu tạm trên thiết bị và sẽ tự động gửi lại khi có mạng."
                  : saveError ??
                    "Không thể lưu đáp án lên máy chủ. Dữ liệu đã tạm lưu trên thiết bị."}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void flushToServer()}
              disabled={saveState === "saving"}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-current/25 bg-white/80 px-3 py-1.5 text-xs font-semibold transition hover:bg-white disabled:opacity-50 dark:bg-slate-900/70 dark:hover:bg-slate-900"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${saveState === "saving" ? "animate-spin" : ""}`} />
              Thử lưu lại
            </button>
          </div>
        )}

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
                  const status = getQuestionStatus(q, answers[q.id]);
                  const hasAnyAnswer = status !== "unanswered";
                  const tfProgress =
                    q.type === "TRUE_FALSE" ? getTrueFalseProgress(q, answers[q.id]) : null;
                  const isActive = activeQuestionId === q.id;
                  return (
                    <div
                      key={q.id}
                      id={`q-card-${q.id}`}
                      style={{ scrollMarginTop: `${headerOffsetPx}px` }}
                      onClick={() => setActiveQuestionId(q.id)}
                      className={`rounded-xl border bg-white p-4 shadow-sm transition dark:bg-slate-900 ${
                        isActive
                          ? "border-blue-400 ring-2 ring-blue-500/35 dark:border-blue-500/70 dark:ring-blue-400/30"
                          : "border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Câu {idx + 1}{" "}
                          <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                            ({q.points} đ)
                          </span>
                        </span>
                        {tfProgress && tfProgress.answeredCount > 0 && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              tfProgress.status === "complete"
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                            }`}
                          >
                            {tfProgress.answeredCount}/{tfProgress.totalCount} ý
                          </span>
                        )}
                      </div>
                      <div className="mt-2">{renderQuestionInputs(q)}</div>
                      <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={!hasAnyAnswer || highlightMode || isTimeUp}
                          onClick={() => clearAnswer(q)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <Eraser className="h-3.5 w-3.5" />
                          Xóa đáp án
                        </button>
                        <button
                          type="button"
                          disabled={isTimeUp}
                          onClick={() => toggleFlag(q.id)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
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
                const status = getQuestionStatus(q, answers[q.id]);
                const hasAnyAnswer = status !== "unanswered";
                const tfProgress =
                  q.type === "TRUE_FALSE" ? getTrueFalseProgress(q, answers[q.id]) : null;
                const isActive = activeQuestionId === q.id;

                return (
                  <div key={q.id} className="space-y-3">
                    {showSectionHeader && sec && (
                      <div
                        data-section-id={sec.id}
                        className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/30"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white">
                            {sec.title}
                          </span>
                        </div>
                        {sec.passageHtml && (
                          <div
                            className={`exam-highlightable prose ${proseSizeClass} mt-2 max-w-none text-slate-800 dark:prose-invert dark:text-slate-100`}
                            dangerouslySetInnerHTML={{
                              __html: renderLatexHtml(sec.passageHtml),
                            }}
                          />
                        )}
                      </div>
                    )}

                    <div
                      id={`q-card-${q.id}`}
                      style={{ scrollMarginTop: `${headerOffsetPx}px` }}
                      onClick={() => setActiveQuestionId(q.id)}
                      className={`rounded-xl border bg-white p-5 shadow-sm transition dark:bg-slate-900 ${
                        isActive
                          ? "border-blue-400 ring-2 ring-blue-500/35 dark:border-blue-500/70 dark:ring-blue-400/30"
                          : "border-slate-200 dark:border-slate-700"
                      }`}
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
                          {tfProgress && tfProgress.answeredCount > 0 && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                tfProgress.status === "complete"
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                              }`}
                            >
                              {tfProgress.answeredCount}/{tfProgress.totalCount} ý
                            </span>
                          )}
                        </div>
                      </div>

                      <div
                        className={`exam-highlightable prose ${proseSizeClass} max-w-none text-slate-800 dark:prose-invert dark:text-slate-100`}
                        dangerouslySetInnerHTML={{ __html: renderLatexHtml(q.promptHtml) }}
                      />

                      {renderQuestionInputs(q)}

                      <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <button
                          type="button"
                          disabled={!hasAnyAnswer || highlightMode || isTimeUp}
                          onClick={() => clearAnswer(q)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <Eraser className="h-4 w-4" />
                          Xóa đáp án
                        </button>
                        <button
                          type="button"
                          disabled={isTimeUp}
                          onClick={() => toggleFlag(q.id)}
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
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

          {/* Right-hand Question Palette Sidebar (desktop) */}
          <aside className={`hidden lg:block ${isPdfMode ? "lg:col-span-2" : "lg:col-span-3"}`}>
            <div className="sticky top-24 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <h3 className="mb-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                Danh sách câu hỏi
              </h3>
              {renderQuestionPalette()}
            </div>
          </aside>
        </div>

        {/* Mobile Floating Question Palette Button (< lg) */}
        <button
          type="button"
          onClick={() => setMobilePaletteOpen(true)}
          className="fixed bottom-4 left-4 z-30 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/60 bg-white/85 px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-lg backdrop-blur-md transition hover:bg-white lg:hidden dark:border-white/15 dark:bg-slate-900/85 dark:text-slate-100 dark:hover:bg-slate-900"
        >
          <LayoutGrid className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <span>
            Câu hỏi ({answeredCount}/{initialData.questions.length})
          </span>
        </button>

        {/* Mobile Question Palette Drawer (< lg) */}
        {mobilePaletteOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Danh sách câu hỏi"
            onClick={() => setMobilePaletteOpen(false)}
            className="fixed inset-0 z-40 flex items-end bg-slate-900/45 backdrop-blur-xs lg:hidden"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-h-[78vh] w-full overflow-y-auto rounded-t-2xl border-t border-white/60 bg-white/90 p-5 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-slate-900/90"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Danh sách câu hỏi ({answeredCount}/{initialData.questions.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setMobilePaletteOpen(false)}
                  aria-label="Đóng danh sách câu hỏi"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderQuestionPalette({
                mobile: true,
                onAfterSelect: () => setMobilePaletteOpen(false),
              })}
            </div>
          </div>
        )}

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
                  {unansweredIndices.length > 0 || partialQuestions.length > 0 ? (
                    <div className="mt-1.5 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                      {unansweredIndices.length > 0 && (
                        <p>
                          Bạn còn{" "}
                          <span className="font-semibold text-amber-700 dark:text-amber-300">
                            {unansweredIndices.length} câu chưa trả lời
                          </span>{" "}
                          (Câu: {unansweredIndices.slice(0, 12).join(", ")}
                          {unansweredIndices.length > 12 ? "..." : ""}).
                        </p>
                      )}
                      {partialQuestions.length > 0 && (
                        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          {partialQuestions.slice(0, 6).map((pq) => (
                            <div
                              key={pq.q.id}
                              className="flex items-center justify-between gap-2"
                            >
                              <span>
                                Câu {pq.idx} còn thiếu ý {pq.progress.missingKeys.join(", ")}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSubmitModalOpen(false);
                                  scrollToQuestion(pq.q.id);
                                }}
                                className="shrink-0 font-semibold text-blue-700 hover:underline dark:text-sky-300"
                              >
                                Xem câu
                              </button>
                            </div>
                          ))}
                          {partialQuestions.length > 6 && (
                            <p className="text-[11px]">
                              Và {partialQuestions.length - 6} câu Đúng/Sai khác chưa đủ ý.
                            </p>
                          )}
                        </div>
                      )}
                      <p>Bạn vẫn muốn nộp bài chứ?</p>
                    </div>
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
