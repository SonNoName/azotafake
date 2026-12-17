export type SupervisionViolationType =
  | "FULLSCREEN_EXIT"
  | "TAB_SWITCH"
  | "WINDOW_BLUR"
  | "COPY_ATTEMPT"
  | "SCREENSHOT_ATTEMPT";

export interface ViolationEvent {
  eventType: SupervisionViolationType;
  durationSeconds: number;
  details?: string;
  occurredAt: number;
}

export interface SupervisionTrackerOptions {
  isMobile: boolean;
  graceMs?: number;
  uploadGraceTimeoutMs?: number;
  strictKick?: boolean;
  supportsFullscreen?: boolean;
  onViolation: (ev: ViolationEvent) => void;
  onKick?: (ev: ViolationEvent) => void;
  nowFn?: () => number;
}

export interface SupervisionTracker {
  onFullscreenChange: (isFullscreen: boolean) => void;
  onFullscreenExit: () => void;
  onFullscreenReturn: () => void;
  onWindowBlur: () => void;
  onWindowFocus: () => void;
  onVisibilityChange: (isHidden: boolean) => void;
  onCopyAttempt: (details?: string) => void;
  onScreenshotAttempt: (details?: string) => void;
  setArmed: (armed: boolean) => void;
  isArmed: () => boolean;
  setUploadGrace: (active: boolean) => void;
  isUploadGraceActive: () => boolean;
  getViolationCount: () => number;
  attachDom: (
    targetWindow?: Window,
    targetDocument?: Document,
    opts?: { blockCopyPaste?: boolean }
  ) => () => void;
  destroy: () => void;
}

export function detectMobileClient(
  userAgent?: string,
  maxTouchPoints?: number,
  innerWidth?: number
): boolean {
  if (typeof window !== "undefined" && userAgent === undefined) {
    const ua = navigator.userAgent || "";
    const touches = navigator.maxTouchPoints ?? 0;
    const width = window.innerWidth ?? 1280;
    return detectMobileClient(ua, touches, width);
  }
  const ua = userAgent || "";
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  if ((maxTouchPoints ?? 0) > 0 && (innerWidth ?? 1280) < 1024) {
    return true;
  }
  return false;
}

/**
 * Tracks desktop/mobile exam supervision events with either a configurable grace window
 * (default 5000ms) or strict immediate kick-out mode (`strictKick: true` / `graceMs: 0`).
 */
export function createSupervisionTracker(
  options: SupervisionTrackerOptions
): SupervisionTracker {
  const {
    isMobile,
    graceMs = 5000,
    uploadGraceTimeoutMs = 60_000,
    strictKick = false,
    supportsFullscreen = !isMobile,
    onViolation,
    onKick,
    nowFn = () => Date.now(),
  } = options;

  let destroyed = false;
  let armed = true;
  let uploadGraceActive = false;
  let uploadGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let violationCount = 0;
  let lastScreenshotAt = -1000;

  // Fullscreen grace state
  let fullscreenAwaySince: number | null = null;
  let fullscreenGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let fullscreenViolationLogged = false;

  // Focus / visibility grace state
  let focusAwaySince: number | null = null;
  let focusAwayType: "TAB_SWITCH" | "WINDOW_BLUR" = "WINDOW_BLUR";
  let focusGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let focusViolationLogged = false;

  const isImmediateKick = strictKick || graceMs === 0;

  function emitViolation(
    eventType: SupervisionViolationType,
    durationSeconds: number,
    details?: string,
    canKick = false
  ) {
    if (destroyed || !armed) return;
    violationCount += 1;
    const ev: ViolationEvent = {
      eventType,
      durationSeconds,
      details,
      occurredAt: nowFn(),
    };
    onViolation(ev);
    if (canKick && isImmediateKick) {
      onKick?.(ev);
    }
  }

  function clearFullscreenPending() {
    if (fullscreenGraceTimer !== null) {
      clearTimeout(fullscreenGraceTimer);
      fullscreenGraceTimer = null;
    }
    fullscreenAwaySince = null;
    fullscreenViolationLogged = false;
  }

  function clearFocusPending() {
    if (focusGraceTimer !== null) {
      clearTimeout(focusGraceTimer);
      focusGraceTimer = null;
    }
    focusAwaySince = null;
    focusViolationLogged = false;
  }

  function clearUploadGraceTimer() {
    if (uploadGraceTimer !== null) {
      clearTimeout(uploadGraceTimer);
      uploadGraceTimer = null;
    }
  }

  function onFullscreenExit() {
    if (destroyed || !armed || uploadGraceActive) return;
    // Exempt fullscreen exit only when fullscreen is unsupported (e.g. mobile without Fullscreen API)
    if (isMobile && !supportsFullscreen) return;
    if (!supportsFullscreen && isMobile) return;
    if (fullscreenAwaySince !== null) return;

    if (isImmediateKick) {
      fullscreenAwaySince = nowFn();
      fullscreenViolationLogged = true;
      emitViolation(
        "FULLSCREEN_EXIT",
        0,
        "Thoát chế độ toàn màn hình trong khi làm bài",
        true
      );
      return;
    }

    const startedAt = nowFn();
    fullscreenAwaySince = startedAt;
    fullscreenViolationLogged = false;

    fullscreenGraceTimer = setTimeout(() => {
      fullscreenGraceTimer = null;
      if (destroyed || !armed || uploadGraceActive || fullscreenAwaySince === null || fullscreenViolationLogged) {
        return;
      }
      fullscreenViolationLogged = true;
      const elapsedSec = Math.max(
        Math.round(graceMs / 1000),
        Math.round((nowFn() - startedAt) / 1000)
      );
      emitViolation(
        "FULLSCREEN_EXIT",
        elapsedSec,
        "Thoát chế độ toàn màn hình quá thời gian cho phép",
        false
      );
    }, graceMs);
  }

  function onFullscreenReturn() {
    if (destroyed) return;
    clearFullscreenPending();
  }

  function onFullscreenChange(isFullscreen: boolean) {
    if (isFullscreen) {
      onFullscreenReturn();
    } else {
      onFullscreenExit();
    }
  }

  function startFocusAbsence(type: "TAB_SWITCH" | "WINDOW_BLUR") {
    if (destroyed || !armed || uploadGraceActive) return;

    if (isImmediateKick) {
      const detailMsg =
        type === "TAB_SWITCH"
          ? "Chuyển tab hoặc ẩn trình duyệt trong khi làm bài"
          : "Rời khỏi cửa sổ làm bài";
      emitViolation(type, 0, detailMsg, true);
      return;
    }

    if (focusAwaySince !== null) {
      if (type === "TAB_SWITCH" && focusAwayType === "WINDOW_BLUR") {
        focusAwayType = "TAB_SWITCH";
      }
      return;
    }

    const startedAt = nowFn();
    focusAwaySince = startedAt;
    focusAwayType = type;
    focusViolationLogged = false;

    focusGraceTimer = setTimeout(() => {
      focusGraceTimer = null;
      if (destroyed || !armed || uploadGraceActive || focusAwaySince === null || focusViolationLogged) {
        return;
      }
      focusViolationLogged = true;
      const elapsedSec = Math.max(
        Math.round(graceMs / 1000),
        Math.round((nowFn() - startedAt) / 1000)
      );
      const detailMsg =
        focusAwayType === "TAB_SWITCH"
          ? "Chuyển sang thẻ trình duyệt khác"
          : "Rời khỏi cửa sổ làm bài";
      emitViolation(focusAwayType, elapsedSec, detailMsg, false);
    }, graceMs);
  }

  function onWindowBlur() {
    startFocusAbsence("WINDOW_BLUR");
  }

  function onWindowFocus() {
    if (destroyed) return;
    if (uploadGraceActive) {
      setUploadGrace(false);
    }
    clearFocusPending();
  }

  function onVisibilityChange(isHidden: boolean) {
    if (isHidden) {
      startFocusAbsence("TAB_SWITCH");
    } else {
      if (destroyed) return;
      clearFocusPending();
    }
  }

  function onCopyAttempt(details?: string) {
    if (destroyed || !armed) return;
    emitViolation("COPY_ATTEMPT", 0, details || "Thao tác sao chép / dán bị chặn", false);
  }

  function onScreenshotAttempt(details?: string) {
    if (destroyed || !armed) return;
    const now = nowFn();
    if (now - lastScreenshotAt < 200) return;
    lastScreenshotAt = now;
    emitViolation(
      "SCREENSHOT_ATTEMPT",
      0,
      details || "Phát hiện thao tác chụp ảnh màn hình / in đề",
      true
    );
  }

  function setArmed(nextArmed: boolean) {
    if (destroyed) return;
    armed = nextArmed;
    if (!armed) {
      clearFullscreenPending();
      clearFocusPending();
    }
  }

  function setUploadGrace(active: boolean) {
    if (destroyed) return;
    clearUploadGraceTimer();
    uploadGraceActive = active;
    if (active) {
      clearFullscreenPending();
      clearFocusPending();
      uploadGraceTimer = setTimeout(() => {
        uploadGraceTimer = null;
        uploadGraceActive = false;
      }, uploadGraceTimeoutMs);
    }
  }

  function attachDom(
    targetWindow?: Window,
    targetDocument?: Document,
    opts?: { blockCopyPaste?: boolean }
  ): () => void {
    const win = targetWindow ?? (typeof window !== "undefined" ? window : undefined);
    const doc = targetDocument ?? (typeof document !== "undefined" ? document : undefined);
    if (!win || !doc) {
      return () => {};
    }

    const handleFullscreen = () => {
      onFullscreenChange(Boolean(doc.fullscreenElement));
    };
    const handleVisibility = () => {
      onVisibilityChange(Boolean(doc.hidden));
    };
    const handleBlur = () => {
      onWindowBlur();
    };
    const handleFocus = () => {
      onWindowFocus();
    };

    const preventClipboard = (e: Event) => {
      e.preventDefault();
      onCopyAttempt(`Chặn sự kiện ${e.type}`);
    };
    const preventContext = (e: Event) => {
      e.preventDefault();
    };

    const checkScreenshotOrRestrictedKey = (e: KeyboardEvent) => {
      const key = (e.key || "").toLowerCase();
      const isPrintScreen = e.key === "PrintScreen" || e.code === "PrintScreen";
      const isMetaShiftCapture =
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        ["s", "3", "4", "5", "i", "j", "c"].includes(key);
      const isPrintShortcut = (e.metaKey || e.ctrlKey) && key === "p";
      const isDevTools = e.key === "F12";

      if (isPrintScreen || isMetaShiftCapture || isPrintShortcut || isDevTools) {
        e.preventDefault();
        try {
          win.navigator?.clipboard?.writeText?.("").catch(() => {});
        } catch {
          // ignore clipboard permission errors
        }
        const label = isPrintScreen
          ? "Phát hiện phím PrintScreen (chụp ảnh màn hình)"
          : isPrintShortcut
            ? "Phát hiện thao tác in / lưu PDF đề thi"
            : isDevTools
              ? "Phát hiện mở công cụ kiểm tra trình duyệt (F12)"
              : `Phát hiện tổ hợp phím chụp ảnh / kiểm tra (${e.key?.toUpperCase() || "Shortcut"})`;
        onScreenshotAttempt(label);
        return true;
      }
      return false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (checkScreenshotOrRestrictedKey(e)) return;
      if (!opts?.blockCopyPaste) return;
      const key = (e.key || "").toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === "c" || key === "v" || key === "x")) {
        e.preventDefault();
        onCopyAttempt(`Chặn phím tắt Ctrl+${key.toUpperCase()}`);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      checkScreenshotOrRestrictedKey(e);
    };

    doc.addEventListener("fullscreenchange", handleFullscreen);
    doc.addEventListener("visibilitychange", handleVisibility);
    win.addEventListener("blur", handleBlur);
    win.addEventListener("focus", handleFocus);
    win.addEventListener("keydown", handleKeyDown);
    win.addEventListener("keyup", handleKeyUp);

    if (opts?.blockCopyPaste) {
      doc.addEventListener("copy", preventClipboard);
      doc.addEventListener("cut", preventClipboard);
      doc.addEventListener("paste", preventClipboard);
      doc.addEventListener("contextmenu", preventContext);
      doc.addEventListener("selectstart", preventContext);
    }

    return () => {
      doc.removeEventListener("fullscreenchange", handleFullscreen);
      doc.removeEventListener("visibilitychange", handleVisibility);
      win.removeEventListener("blur", handleBlur);
      win.removeEventListener("focus", handleFocus);
      win.removeEventListener("keydown", handleKeyDown);
      win.removeEventListener("keyup", handleKeyUp);
      if (opts?.blockCopyPaste) {
        doc.removeEventListener("copy", preventClipboard);
        doc.removeEventListener("cut", preventClipboard);
        doc.removeEventListener("paste", preventClipboard);
        doc.removeEventListener("contextmenu", preventContext);
        doc.removeEventListener("selectstart", preventContext);
      }
    };
  }

  function destroy() {
    destroyed = true;
    clearFullscreenPending();
    clearFocusPending();
    clearUploadGraceTimer();
  }

  return {
    onFullscreenChange,
    onFullscreenExit,
    onFullscreenReturn,
    onWindowBlur,
    onWindowFocus,
    onVisibilityChange,
    onCopyAttempt,
    onScreenshotAttempt,
    setArmed,
    isArmed: () => armed,
    setUploadGrace,
    isUploadGraceActive: () => uploadGraceActive,
    getViolationCount: () => violationCount,
    attachDom,
    destroy,
  };
}
