export type SupervisionViolationType =
  | "FULLSCREEN_EXIT"
  | "TAB_SWITCH"
  | "WINDOW_BLUR"
  | "COPY_ATTEMPT";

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
  onViolation: (ev: ViolationEvent) => void;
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
 * Tracks desktop/mobile exam supervision events with a configurable grace window (default 5000ms)
 * and OS file-picker pause support. Never auto-submits or cancels an exam.
 */
export function createSupervisionTracker(
  options: SupervisionTrackerOptions
): SupervisionTracker {
  const {
    isMobile,
    graceMs = 5000,
    uploadGraceTimeoutMs = 60_000,
    onViolation,
    nowFn = () => Date.now(),
  } = options;

  let destroyed = false;
  let uploadGraceActive = false;
  let uploadGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let violationCount = 0;

  // Fullscreen grace state (desktop only)
  let fullscreenAwaySince: number | null = null;
  let fullscreenGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let fullscreenViolationLogged = false;

  // Focus / visibility grace state
  let focusAwaySince: number | null = null;
  let focusAwayType: "TAB_SWITCH" | "WINDOW_BLUR" = "WINDOW_BLUR";
  let focusGraceTimer: ReturnType<typeof setTimeout> | null = null;
  let focusViolationLogged = false;

  function emitViolation(
    eventType: SupervisionViolationType,
    durationSeconds: number,
    details?: string
  ) {
    if (destroyed) return;
    violationCount += 1;
    onViolation({
      eventType,
      durationSeconds,
      details,
      occurredAt: nowFn(),
    });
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
    if (destroyed || isMobile || uploadGraceActive) return;
    if (fullscreenAwaySince !== null) return;

    const startedAt = nowFn();
    fullscreenAwaySince = startedAt;
    fullscreenViolationLogged = false;

    fullscreenGraceTimer = setTimeout(() => {
      fullscreenGraceTimer = null;
      if (destroyed || uploadGraceActive || fullscreenAwaySince === null || fullscreenViolationLogged) {
        return;
      }
      fullscreenViolationLogged = true;
      const elapsedSec = Math.max(
        Math.round(graceMs / 1000),
        Math.round((nowFn() - startedAt) / 1000)
      );
      emitViolation("FULLSCREEN_EXIT", elapsedSec, "Thoát chế độ toàn màn hình quá thời gian cho phép");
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
    if (destroyed || uploadGraceActive) return;

    if (focusAwaySince !== null) {
      // Upgrade WINDOW_BLUR -> TAB_SWITCH if both fire for the same tab switch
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
      if (destroyed || uploadGraceActive || focusAwaySince === null || focusViolationLogged) {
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
      emitViolation(focusAwayType, elapsedSec, detailMsg);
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
    if (destroyed) return;
    emitViolation("COPY_ATTEMPT", 0, details || "Thao tác sao chép / dán bị chặn");
  }

  function setUploadGrace(active: boolean) {
    if (destroyed) return;
    clearUploadGraceTimer();
    uploadGraceActive = active;
    if (active) {
      // Cancel any in-flight grace timers triggered right as the OS file picker opens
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
    const preventKeys = (e: KeyboardEvent) => {
      const key = e.key?.toLowerCase();
      if (e.key === "F12") {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (key === "c" || key === "v" || key === "x" || key === "p")) {
        // Allow copy/paste inside essay textarea or short-answer input? Spec says block best-effort when blockCopyPaste is true.
        e.preventDefault();
        onCopyAttempt(`Chặn phím tắt Ctrl+${key.toUpperCase()}`);
      }
    };

    doc.addEventListener("fullscreenchange", handleFullscreen);
    doc.addEventListener("visibilitychange", handleVisibility);
    win.addEventListener("blur", handleBlur);
    win.addEventListener("focus", handleFocus);

    if (opts?.blockCopyPaste) {
      doc.addEventListener("copy", preventClipboard);
      doc.addEventListener("cut", preventClipboard);
      doc.addEventListener("paste", preventClipboard);
      doc.addEventListener("contextmenu", preventContext);
      doc.addEventListener("selectstart", preventContext);
      win.addEventListener("keydown", preventKeys);
    }

    return () => {
      doc.removeEventListener("fullscreenchange", handleFullscreen);
      doc.removeEventListener("visibilitychange", handleVisibility);
      win.removeEventListener("blur", handleBlur);
      win.removeEventListener("focus", handleFocus);
      if (opts?.blockCopyPaste) {
        doc.removeEventListener("copy", preventClipboard);
        doc.removeEventListener("cut", preventClipboard);
        doc.removeEventListener("paste", preventClipboard);
        doc.removeEventListener("contextmenu", preventContext);
        doc.removeEventListener("selectstart", preventContext);
        win.removeEventListener("keydown", preventKeys);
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
    setUploadGrace,
    isUploadGraceActive: () => uploadGraceActive,
    getViolationCount: () => violationCount,
    attachDom,
    destroy,
  };
}
