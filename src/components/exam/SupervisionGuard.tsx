"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Maximize2, ShieldAlert, X } from "lucide-react";
import {
  createSupervisionTracker,
  detectMobileClient,
  type SupervisionTracker,
  type ViolationEvent,
} from "@/lib/supervision";

export interface SupervisionGuardProps {
  attemptId: string;
  enableSupervision: boolean;
  blockCopyPaste: boolean;
  /** Deprecated: webcam supervision is disabled; kept optional for type compatibility. */
  requireWebcam?: boolean;
  isSubmitted: boolean;
  initialViolationCount?: number;
  onViolationCountChange?: (count: number) => void;
  onTrackerReady?: (tracker: SupervisionTracker | null) => void;
  /** Deprecated: warn-only supervision never kicks out; kept optional for type compatibility. */
  onKickOut?: (reason: string, eventType: string) => void | Promise<void>;
  children: React.ReactNode;
}

const VIOLATION_LABEL_VI: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát chế độ toàn màn hình quá 3 giây",
  TAB_SWITCH: "Chuyển tab hoặc ẩn trình duyệt quá 3 giây",
  WINDOW_BLUR: "Rời khỏi cửa sổ làm bài quá 3 giây",
  COPY_ATTEMPT: "Thực hiện thao tác sao chép / lưu trang bị chặn",
  SCREENSHOT_ATTEMPT: "Phát hiện thao tác chụp ảnh màn hình / in đề",
};

const DEDUPE_COOLDOWN_MS = 1500;
export const DEFAULT_SUPERVISION_GRACE_MS = 3000;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable;
}

export function isCasioIframeElement(el: unknown): boolean {
  if (!el || typeof el !== "object") return false;
  const rec = el as {
    tagName?: string;
    dataset?: { casioIframe?: string };
    getAttribute?: (name: string) => string | null;
  };
  if ((rec.tagName ?? "").toUpperCase() !== "IFRAME") return false;
  return (
    rec.dataset?.casioIframe === "true" ||
    rec.getAttribute?.("data-casio-iframe") === "true"
  );
}

export function shouldIgnoreCasioBlur(
  doc?: {
    hidden?: boolean;
    activeElement?: unknown;
    hasFocus?: () => boolean;
  } | null
): boolean {
  if (!doc || doc.hidden) return false;
  if (typeof doc.hasFocus === "function" && !doc.hasFocus()) return false;
  return isCasioIframeElement(doc.activeElement);
}

export default function SupervisionGuard({
  attemptId,
  enableSupervision,
  blockCopyPaste,
  isSubmitted,
  initialViolationCount = 0,
  onViolationCountChange,
  onTrackerReady,
  children,
}: SupervisionGuardProps) {
  const [isMobile, setIsMobile] = useState(false);
  const [supportsFullscreen, setSupportsFullscreen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [violationCount, setViolationCount] = useState(initialViolationCount);
  const [warningBanner, setWarningBanner] = useState<{
    label: string;
    count: number;
  } | null>(null);

  const trackerRef = useRef<SupervisionTracker | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const casioBlurTimerRef = useRef<number | null>(null);
  const lastEventAtRef = useRef<Map<string, number>>(new Map());
  const localCountRef = useRef<number>(initialViolationCount);
  const pendingUnloadRef = useRef<{ eventType: string; startedAt: number } | null>(null);
  const beaconSentRef = useRef<boolean>(false);

  const showWarning = useCallback((label: string, count: number) => {
    setWarningBanner({ label, count });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setWarningBanner(null);
    }, 10_000);
  }, []);

  useEffect(() => {
    localCountRef.current = initialViolationCount;
    setViolationCount(initialViolationCount);
  }, [initialViolationCount]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (casioBlurTimerRef.current !== null) {
        window.clearTimeout(casioBlurTimerRef.current);
        casioBlurTimerRef.current = null;
      }
    };
  }, []);

  const reportViolation = useCallback(
    async (eventType: string, durationSeconds: number, rawDetails?: string) => {
      if (isSubmitted) return;

      const now = Date.now();
      const map = lastEventAtRef.current;

      // Dedupe identical event types within cooldown window
      const prevSame = map.get(eventType) ?? 0;
      if (now - prevSame < DEDUPE_COOLDOWN_MS) return;

      // Coalesce simultaneous WINDOW_BLUR + TAB_SWITCH into one episode
      if (eventType === "WINDOW_BLUR" && now - (map.get("TAB_SWITCH") ?? 0) < DEDUPE_COOLDOWN_MS) {
        return;
      }
      if (eventType === "TAB_SWITCH" && now - (map.get("WINDOW_BLUR") ?? 0) < DEDUPE_COOLDOWN_MS) {
        return;
      }

      map.set(eventType, now);
      pendingUnloadRef.current = null;

      const label = rawDetails || VIOLATION_LABEL_VI[eventType] || eventType;
      try {
        const res = await fetch(`/api/attempts/${attemptId}/violations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            eventType,
            durationSeconds,
            details: label,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { violationCount?: number };
          const nextCount =
            typeof data.violationCount === "number"
              ? data.violationCount
              : localCountRef.current + 1;
          localCountRef.current = nextCount;
          setViolationCount(nextCount);
          onViolationCountChange?.(nextCount);
          showWarning(label, nextCount);
          return;
        }
      } catch {
        // fallback to local count
      }
      localCountRef.current += 1;
      const fallbackCount = localCountRef.current;
      setViolationCount(fallbackCount);
      onViolationCountChange?.(fallbackCount);
      showWarning(label, fallbackCount);
    },
    [attemptId, isSubmitted, onViolationCountChange, showWarning]
  );

  useEffect(() => {
    const mobile = detectMobileClient();
    setIsMobile(mobile);
    if (typeof document !== "undefined") {
      setSupportsFullscreen(
        typeof document.documentElement?.requestFullscreen === "function"
      );
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
  }, []);

  // Track input/textarea focus so mobile virtual keyboards do not trap the student
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFocusIn = (e: FocusEvent) => {
      if (isEditableTarget(e.target)) setIsInputFocused(true);
    };
    const onFocusOut = () => {
      setIsInputFocused(isEditableTarget(document.activeElement));
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Disarm and exit fullscreen immediately on submit
  useEffect(() => {
    if (!isSubmitted) return;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (casioBlurTimerRef.current !== null) {
      window.clearTimeout(casioBlurTimerRef.current);
      casioBlurTimerRef.current = null;
    }
    if (trackerRef.current) {
      trackerRef.current.setArmed(false);
      trackerRef.current.destroy();
      trackerRef.current = null;
      onTrackerReady?.(null);
    }
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [isSubmitted, onTrackerReady]);

  // Attach DOM supervision tracker while attempt is active (warn-only, 3-second grace, never kicks out)
  useEffect(() => {
    if (isSubmitted || (!enableSupervision && !blockCopyPaste)) {
      onTrackerReady?.(null);
      return;
    }

    const mobile = detectMobileClient();
    const canFs =
      typeof document !== "undefined" &&
      typeof document.documentElement?.requestFullscreen === "function";
    beaconSentRef.current = false;

    const tracker = createSupervisionTracker({
      isMobile: mobile,
      graceMs: DEFAULT_SUPERVISION_GRACE_MS,
      strictKick: false,
      supportsFullscreen: canFs,
      onViolation: (ev: ViolationEvent) => {
        if (
          ev.eventType === "WINDOW_BLUR" &&
          typeof document !== "undefined" &&
          shouldIgnoreCasioBlur(document)
        ) {
          return;
        }
        void reportViolation(ev.eventType, ev.durationSeconds, ev.details);
      },
    });

    // Disarm while waiting on the initial Fullscreen Gate; arm as soon as fullscreen is active (or immediately if unsupported)
    const initiallyArmed =
      !enableSupervision || !canFs || Boolean(document.fullscreenElement);
    tracker.setArmed(initiallyArmed);

    trackerRef.current = tracker;
    onTrackerReady?.(tracker);

    const detach = tracker.attachDom(window, document, { blockCopyPaste });
    const onFsChange = () => {
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen(fsActive);
      if (enableSupervision && canFs && fsActive) {
        tracker.setArmed(true);
      }
    };

    // Additional lightweight anti-cheat listeners: Ctrl+S save block, dragstart block (outside inputs),
    // and sendBeacon fallback on pagehide/beforeunload so fast tab closes still record violations.
    const onKeyDownExtra = (e: KeyboardEvent) => {
      if (!tracker.isArmed()) return;
      const key = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === "s") {
        e.preventDefault();
        void reportViolation(
          "COPY_ATTEMPT",
          0,
          "Phát hiện thao tác lưu trang đề thi (Ctrl+S)"
        );
      }
    };

    const onDragStart = (e: DragEvent) => {
      if (!blockCopyPaste && !enableSupervision) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };

    const onVisibilityTrack = () => {
      if (document.hidden && tracker.isArmed()) {
        pendingUnloadRef.current = { eventType: "TAB_SWITCH", startedAt: Date.now() };
      } else {
        pendingUnloadRef.current = null;
      }
    };

    const flushUnloadBeacon = () => {
      if (beaconSentRef.current || !tracker.isArmed()) return;
      const pending = pendingUnloadRef.current;
      if (!pending && !document.hidden) return;
      const elapsedSec = pending
        ? Math.max(1, Math.round((Date.now() - pending.startedAt) / 1000))
        : 1;
      const eventType = pending?.eventType ?? "TAB_SWITCH";
      const payload = JSON.stringify({
        eventType,
        durationSeconds: elapsedSec,
        details: "Rời hoặc đóng trang làm bài khi đang giám sát",
      });
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        beaconSentRef.current = true;
        navigator.sendBeacon(
          `/api/attempts/${attemptId}/violations`,
          new Blob([payload], { type: "application/json" })
        );
      }
    };

    const onWindowBlurCheck = () => {
      if (casioBlurTimerRef.current !== null) {
        window.clearTimeout(casioBlurTimerRef.current);
      }
      casioBlurTimerRef.current = window.setTimeout(() => {
        casioBlurTimerRef.current = null;
        if (typeof document !== "undefined" && shouldIgnoreCasioBlur(document)) {
          tracker.onWindowFocus();
        }
      }, 0);
    };

    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("visibilitychange", onVisibilityTrack);
    window.addEventListener("blur", onWindowBlurCheck);
    window.addEventListener("keydown", onKeyDownExtra);
    document.addEventListener("dragstart", onDragStart);
    window.addEventListener("pagehide", flushUnloadBeacon);
    window.addEventListener("beforeunload", flushUnloadBeacon);

    return () => {
      if (casioBlurTimerRef.current !== null) {
        window.clearTimeout(casioBlurTimerRef.current);
        casioBlurTimerRef.current = null;
      }
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("visibilitychange", onVisibilityTrack);
      window.removeEventListener("blur", onWindowBlurCheck);
      window.removeEventListener("keydown", onKeyDownExtra);
      document.removeEventListener("dragstart", onDragStart);
      window.removeEventListener("pagehide", flushUnloadBeacon);
      window.removeEventListener("beforeunload", flushUnloadBeacon);
      detach();
      tracker.destroy();
      trackerRef.current = null;
      onTrackerReady?.(null);
    };
  }, [
    attemptId,
    enableSupervision,
    blockCopyPaste,
    isSubmitted,
    onTrackerReady,
    reportViolation,
  ]);

  const requestFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen(fsActive);
      if (fsActive && trackerRef.current) {
        trackerRef.current.setArmed(true);
      }
    } catch {
      // ignore if user/browser denies
    }
  };

  const mustLockFullscreen =
    enableSupervision &&
    !isSubmitted &&
    supportsFullscreen &&
    !isFullscreen &&
    !(isMobile && isInputFocused);

  return (
    <div className="relative">
      {mustLockFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/95 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl sm:p-8 dark:border-slate-700 dark:bg-slate-900">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Vui lòng bật chế độ Toàn màn hình để làm bài
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Bài thi này có bật giám sát. Bạn cần vào lại chế độ Toàn màn hình để tiếp tục xem đề và chọn đáp án. Nếu thoát toàn màn hình, chuyển tab hoặc chụp màn hình, hệ thống sẽ{" "}
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                nhắc nhở và ghi nhận số lần vi phạm gửi giáo viên
              </span>{" "}
              (bài làm của bạn vẫn được giữ nguyên).
            </p>
            {violationCount > 0 && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                <p className="font-bold">
                  Số lần vi phạm đã ghi nhận: {violationCount}
                </p>
                <p className="mt-0.5">
                  Vi phạm đã được ghi nhận và sẽ báo về nhà trường / giáo viên bộ môn.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => void requestFullscreen()}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Maximize2 className="h-4 w-4" />
              Vào Toàn màn hình để tiếp tục
            </button>
          </div>
        </div>
      )}

      <div className={mustLockFullscreen ? "hidden" : ""}>{children}</div>

      {warningBanner && (
        <div
          role="alert"
          className="fixed right-4 bottom-4 z-50 w-[min(92vw,26rem)] rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-xl dark:border-amber-700 dark:bg-amber-950/95 dark:text-amber-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-amber-900 dark:text-amber-200">
                  Nhắc nhở giám sát (Lần #{warningBanner.count})
                </span>
                <button
                  type="button"
                  onClick={() => setWarningBanner(null)}
                  className="rounded p-0.5 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/50"
                  aria-label="Đóng thông báo"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs font-medium text-amber-900 dark:text-amber-100">
                {warningBanner.label}
              </p>
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                Vi phạm đã được ghi nhận và sẽ báo về nhà trường / giáo viên bộ môn.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
