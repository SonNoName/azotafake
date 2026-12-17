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
  children: React.ReactNode;
}

const VIOLATION_LABEL_VI: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát chế độ toàn màn hình quá 3 giây",
  TAB_SWITCH: "Chuyển tab hoặc ẩn cửa sổ làm bài",
  WINDOW_BLUR: "Rời khỏi cửa sổ làm bài quá 3 giây",
  COPY_ATTEMPT: "Thực hiện thao tác sao chép/dán bị chặn",
};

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
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const trackerRef = useRef<SupervisionTracker | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 5000);
  }, []);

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

  // Track input/textarea focus so mobile virtual keyboards do not lock the student out
  useEffect(() => {
    if (typeof document === "undefined") return;
    const isEditable = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
    };
    const onFocusIn = (e: FocusEvent) => {
      if (isEditable(e.target)) setIsInputFocused(true);
    };
    const onFocusOut = () => {
      setIsInputFocused(isEditable(document.activeElement));
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // Exit fullscreen immediately on submit
  useEffect(() => {
    if (!isSubmitted) return;
    if (trackerRef.current) {
      trackerRef.current.destroy();
      trackerRef.current = null;
      onTrackerReady?.(null);
    }
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [isSubmitted, onTrackerReady]);

  // Attach DOM supervision tracker while attempt is active (3-second grace window for logging)
  useEffect(() => {
    if (isSubmitted || (!enableSupervision && !blockCopyPaste)) {
      onTrackerReady?.(null);
      return;
    }

    const mobile = detectMobileClient();
    const tracker = createSupervisionTracker({
      isMobile: mobile,
      graceMs: 3000,
      onViolation: async (ev: ViolationEvent) => {
        const label = VIOLATION_LABEL_VI[ev.eventType] ?? ev.eventType;
        try {
          const res = await fetch(`/api/attempts/${attemptId}/violations`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              eventType: ev.eventType,
              durationSeconds: ev.durationSeconds,
              details: ev.details ?? label,
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { violationCount?: number };
            const nextCount =
              typeof data.violationCount === "number"
                ? data.violationCount
                : tracker.getViolationCount();
            setViolationCount(nextCount);
            onViolationCountChange?.(nextCount);
            showToast(
              `Cảnh báo giám sát: ${label}. (Số lần vi phạm: ${nextCount})`
            );
            return;
          }
        } catch {
          // fallback to local count
        }
        const fallbackCount = tracker.getViolationCount();
        setViolationCount(fallbackCount);
        onViolationCountChange?.(fallbackCount);
        showToast(
          `Cảnh báo giám sát: ${label}. (Số lần vi phạm: ${fallbackCount})`
        );
      },
    });

    trackerRef.current = tracker;
    onTrackerReady?.(tracker);

    const detach = tracker.attachDom(window, document, { blockCopyPaste });
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);

    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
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
    onViolationCountChange,
    onTrackerReady,
    showToast,
  ]);

  const requestFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      setIsFullscreen(Boolean(document.fullscreenElement));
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
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl sm:p-8">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Bắt buộc chế độ Toàn màn hình để làm bài
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Bài thi này đang bật giám sát. Bạn cần vào chế độ Toàn màn hình để xem đề thi và chọn đáp án. Nếu thoát toàn màn hình quá 3 giây, hệ thống sẽ ghi nhận vi phạm.
            </p>
            {violationCount > 0 && (
              <p className="mt-2 text-xs font-semibold text-amber-700">
                Số lần vi phạm đã ghi nhận: {violationCount}
              </p>
            )}
            <button
              type="button"
              onClick={() => void requestFullscreen()}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Maximize2 className="h-4 w-4" />
              Vào Toàn màn hình để làm bài
            </button>
          </div>
        </div>
      )}

      <div className={mustLockFullscreen ? "hidden" : ""}>{children}</div>

      {toastMsg && (
        <div
          role="alert"
          className="fixed right-4 bottom-4 z-50 flex max-w-md items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="flex-1">{toastMsg}</div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="rounded p-0.5 text-amber-700 hover:bg-amber-100"
            aria-label="Đóng thông báo"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
