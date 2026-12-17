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
  watermarkText?: string;
  onViolationCountChange?: (count: number) => void;
  onTrackerReady?: (tracker: SupervisionTracker | null) => void;
  onKickOut?: (reason: string, eventType: string) => void | Promise<void>;
  children: React.ReactNode;
}

const VIOLATION_LABEL_VI: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát chế độ toàn màn hình trong khi làm bài",
  TAB_SWITCH: "Chuyển tab hoặc ẩn trình duyệt trong khi làm bài",
  WINDOW_BLUR: "Rời khỏi cửa sổ làm bài",
  COPY_ATTEMPT: "Thực hiện thao tác sao chép/dán bị chặn",
  SCREENSHOT_ATTEMPT: "Phát hiện thao tác chụp ảnh màn hình / in đề",
};

export default function SupervisionGuard({
  attemptId,
  enableSupervision,
  blockCopyPaste,
  isSubmitted,
  initialViolationCount = 0,
  watermarkText,
  onViolationCountChange,
  onTrackerReady,
  onKickOut,
  children,
}: SupervisionGuardProps) {
  const [isMobile, setIsMobile] = useState(false);
  const [supportsFullscreen, setSupportsFullscreen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [violationCount, setViolationCount] = useState(initialViolationCount);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const trackerRef = useRef<SupervisionTracker | null>(null);
  const disarmedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onKickOutRef = useRef(onKickOut);
  onKickOutRef.current = onKickOut;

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

  // Track input/textarea focus so mobile virtual keyboards do not trap the student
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

  // Disarm and exit fullscreen immediately on submit/kick
  useEffect(() => {
    if (!isSubmitted) return;
    disarmedRef.current = true;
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

  // Attach DOM supervision tracker while attempt is active
  useEffect(() => {
    if (isSubmitted || (!enableSupervision && !blockCopyPaste)) {
      onTrackerReady?.(null);
      return;
    }

    disarmedRef.current = false;
    const mobile = detectMobileClient();
    const canFs =
      typeof document !== "undefined" &&
      typeof document.documentElement?.requestFullscreen === "function";

    const tracker = createSupervisionTracker({
      isMobile: mobile,
      graceMs: enableSupervision ? 0 : 5000,
      strictKick: enableSupervision,
      supportsFullscreen: canFs,
      onViolation: async (ev: ViolationEvent) => {
        const label = ev.details || VIOLATION_LABEL_VI[ev.eventType] || ev.eventType;
        // When strictKick is enabled and onKickOut handles kick logging+submit, skip duplicate toast/fetch for kickable events
        if (
          enableSupervision &&
          ev.eventType !== "COPY_ATTEMPT" &&
          onKickOutRef.current
        ) {
          return;
        }
        try {
          const res = await fetch(`/api/attempts/${attemptId}/violations`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              eventType: ev.eventType,
              durationSeconds: ev.durationSeconds,
              details: label,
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
      onKick: (ev: ViolationEvent) => {
        if (!enableSupervision || isSubmitted || disarmedRef.current) return;
        disarmedRef.current = true;
        tracker.setArmed(false);
        tracker.destroy();
        const reason =
          ev.details || VIOLATION_LABEL_VI[ev.eventType] || ev.eventType;
        if (onKickOutRef.current) {
          void onKickOutRef.current(reason, ev.eventType);
        }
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
      if (enableSupervision && canFs && fsActive && !disarmedRef.current) {
        tracker.setArmed(true);
      }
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
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen(fsActive);
      if (fsActive && trackerRef.current && !disarmedRef.current) {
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
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl sm:p-8">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-700">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Bắt buộc chế độ Toàn màn hình để làm bài
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Bài thi này bật giám sát nghiêm ngặt. Nếu thoát toàn màn hình, chuyển tab/ứng dụng hoặc chụp ảnh màn hình, bạn sẽ{" "}
              <span className="font-semibold text-red-600">
                bị đuổi khỏi bài thi và khóa bài ngay lập tức
              </span>
              .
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

      {enableSupervision && !isSubmitted && watermarkText && !mustLockFullscreen && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden opacity-[0.07] select-none"
        >
          <div className="grid h-full w-full -rotate-12 scale-125 grid-cols-3 gap-12 p-8">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center justify-center text-sm font-bold tracking-wider text-slate-900 dark:text-slate-100"
              >
                {watermarkText}
              </div>
            ))}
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
