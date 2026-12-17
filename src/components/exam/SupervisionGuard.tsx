"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Maximize2, ShieldAlert, X } from "lucide-react";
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
  requireWebcam: boolean;
  isSubmitted: boolean;
  initialViolationCount?: number;
  onViolationCountChange?: (count: number) => void;
  onTrackerReady?: (tracker: SupervisionTracker | null) => void;
  children: React.ReactNode;
}

const VIOLATION_LABEL_VI: Record<string, string> = {
  FULLSCREEN_EXIT: "Thoát chế độ toàn màn hình quá 5 giây",
  TAB_SWITCH: "Chuyển tab hoặc ẩn cửa sổ làm bài",
  WINDOW_BLUR: "Rời khỏi cửa sổ làm bài quá 5 giây",
  COPY_ATTEMPT: "Thực hiện thao tác sao chép/dán bị chặn",
};

export default function SupervisionGuard({
  attemptId,
  enableSupervision,
  blockCopyPaste,
  requireWebcam,
  isSubmitted,
  initialViolationCount = 0,
  onViolationCountChange,
  onTrackerReady,
  children,
}: SupervisionGuardProps) {
  const [isMobile, setIsMobile] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [violationCount, setViolationCount] = useState(initialViolationCount);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [webcamReady, setWebcamReady] = useState(!requireWebcam);
  const [webcamConfirmed, setWebcamConfirmed] = useState(!requireWebcam);
  const [webcamError, setWebcamError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<SupervisionTracker | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 5000);
  }, []);

  const startWebcam = useCallback(async () => {
    setWebcamError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setWebcamError("Trình duyệt không hỗ trợ truy cập Camera.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240 },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setWebcamReady(true);
    } catch {
      setWebcamReady(false);
      setWebcamError(
        "Không thể truy cập Camera. Vui lòng cấp quyền Camera trong trình duyệt và thử lại."
      );
    }
  }, []);

  useEffect(() => {
    const mobile = detectMobileClient();
    setIsMobile(mobile);
    if (typeof document !== "undefined") {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
  }, []);

  useEffect(() => {
    if (requireWebcam && !isSubmitted) {
      void startWebcam();
    }
    return () => {
      stopWebcam();
    };
  }, [requireWebcam, isSubmitted, startWebcam, stopWebcam]);

  // Attach stream to video element when mounted
  useEffect(() => {
    if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [webcamConfirmed, webcamReady]);

  // Stop webcam and exit fullscreen immediately on submit
  useEffect(() => {
    if (!isSubmitted) return;
    stopWebcam();
    if (trackerRef.current) {
      trackerRef.current.destroy();
      trackerRef.current = null;
      onTrackerReady?.(null);
    }
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [isSubmitted, stopWebcam, onTrackerReady]);

  // Attach DOM supervision tracker while attempt is active
  useEffect(() => {
    if (isSubmitted || (!enableSupervision && !blockCopyPaste)) {
      onTrackerReady?.(null);
      return;
    }

    const mobile = detectMobileClient();
    const tracker = createSupervisionTracker({
      isMobile: mobile,
      graceMs: 5000,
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

  // 60-second periodic webcam snapshot upload
  useEffect(() => {
    if (!requireWebcam || !webcamConfirmed || isSubmitted) return;

    const captureAndUpload = async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !streamRef.current) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 240;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, 320, 240);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), "image/jpeg", 0.72)
        );
        if (!blob) return;
        const fd = new FormData();
        fd.append("eventType", "WEBCAM_SNAPSHOT");
        fd.append("snapshot", new File([blob], "webcam.jpg", { type: "image/jpeg" }));
        await fetch(`/api/attempts/${attemptId}/violations`, {
          method: "POST",
          body: fd,
        });
      } catch {
        // non-blocking
      }
    };

    const initialTimer = setTimeout(() => {
      void captureAndUpload();
    }, 3000);
    const interval = setInterval(() => {
      void captureAndUpload();
    }, 60_000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [attemptId, requireWebcam, webcamConfirmed, isSubmitted]);

  const requestFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      setIsFullscreen(true);
    } catch {
      // ignore if user/browser denies
    }
  };

  if (requireWebcam && !webcamConfirmed && !isSubmitted) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-3 flex items-center gap-2 text-blue-700">
          <Camera className="h-5 w-5" />
          <h2 className="text-lg font-semibold">Yêu cầu bật Camera giám sát</h2>
        </div>
        <p className="mb-4 text-sm text-slate-600">
          Bài thi này yêu cầu bật camera trong suốt quá trình làm bài. Hệ thống sẽ chụp ảnh định kỳ mỗi 60 giây.
        </p>
        <div className="mb-4 overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="h-56 w-full object-cover"
          />
        </div>
        {webcamError && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {webcamError}
          </div>
        )}
        <div className="flex items-center justify-end gap-2">
          {!webcamReady && (
            <button
              type="button"
              onClick={() => void startWebcam()}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Thử lại Camera
            </button>
          )}
          <button
            type="button"
            disabled={!webcamReady}
            onClick={() => {
              setWebcamConfirmed(true);
              if (enableSupervision && !isMobile) {
                void requestFullscreen();
              }
            }}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Xác nhận & Bắt đầu làm bài
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      {!isSubmitted && enableSupervision && !isMobile && !isFullscreen && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>
              Chế độ giám sát đang bật. Vui lòng giữ màn hình toàn phần để tránh bị ghi nhận vi phạm.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void requestFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-700"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Bật toàn màn hình
          </button>
        </div>
      )}

      {children}

      {requireWebcam && webcamConfirmed && !isSubmitted && (
        <div className="fixed bottom-4 left-4 z-30 overflow-hidden rounded-lg border border-slate-300 bg-slate-900 shadow-md">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="h-20 w-28 object-cover"
          />
          <div className="flex items-center justify-between bg-slate-900/90 px-2 py-0.5 text-[10px] text-emerald-300">
            <span>Camera đang bật</span>
            {violationCount > 0 && (
              <span className="font-semibold text-amber-300">VP: {violationCount}</span>
            )}
          </div>
        </div>
      )}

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
