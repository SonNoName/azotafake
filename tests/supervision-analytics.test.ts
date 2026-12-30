import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import ExcelJS from "exceljs";
import { createSupervisionTracker, detectMobileClient, type ViolationEvent } from "@/lib/supervision";
import { computeExamAnalytics, buildExamExportWorkbook, deduplicateLatestGuestAttempts } from "@/lib/analytics";

const { mockCookiesMap, mockDb } = vi.hoisted(() => ({
  mockCookiesMap: new Map<string, string>(),
  mockDb: {
    examAttempt: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
    examAnswer: {
      upsert: vi.fn(),
    },
    $transaction: vi.fn(async (fnOrOps: unknown) => {
      if (typeof fnOrOps === "function") {
        return (fnOrOps as (tx: typeof mockDb) => Promise<unknown>)(mockDb);
      }
      if (Array.isArray(fnOrOps)) {
        return Promise.all(fnOrOps);
      }
      return null;
    }),
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockCookiesMap.get(name);
      return value ? { name, value } : undefined;
    },
  }),
}));

vi.mock("@/lib/db", () => ({
  prisma: mockDb,
}));

import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { finalizeAttemptTx } from "@/lib/attempt-finalize";
import { POST as submitAttempt } from "@/app/api/attempts/[id]/submit/route";

describe("Supervision Tracker (5-second grace window, OS file picker pause, mobile rules)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does NOT log a violation when desktop fullscreen exit returns within <5000ms", () => {
    const violations: ViolationEvent[] = [];
    const tracker = createSupervisionTracker({
      isMobile: false,
      graceMs: 5000,
      onViolation: (ev) => violations.push(ev),
    });

    tracker.onFullscreenExit();
    vi.advanceTimersByTime(3200);
    tracker.onFullscreenReturn();
    vi.advanceTimersByTime(5000);

    expect(violations).toHaveLength(0);
    expect(tracker.getViolationCount()).toBe(0);
    tracker.destroy();
  });

  it("logs FULLSCREEN_EXIT with durationSeconds when away for >=5000ms on desktop", () => {
    const violations: ViolationEvent[] = [];
    const tracker = createSupervisionTracker({
      isMobile: false,
      graceMs: 5000,
      onViolation: (ev) => violations.push(ev),
    });

    tracker.onFullscreenExit();
    vi.advanceTimersByTime(5000);

    expect(violations).toHaveLength(1);
    expect(violations[0].eventType).toBe("FULLSCREEN_EXIT");
    expect(violations[0].durationSeconds).toBeGreaterThanOrEqual(5);

    // Returning later does not double-log the same exit episode
    vi.advanceTimersByTime(4000);
    tracker.onFullscreenReturn();
    expect(violations).toHaveLength(1);
    tracker.destroy();
  });

  it("suppresses window.blur and fullscreen exit violations while setUploadGrace(true) is active", () => {
    const violations: ViolationEvent[] = [];
    const tracker = createSupervisionTracker({
      isMobile: false,
      graceMs: 5000,
      onViolation: (ev) => violations.push(ev),
    });

    tracker.setUploadGrace(true);
    expect(tracker.isUploadGraceActive()).toBe(true);

    tracker.onWindowBlur();
    tracker.onFullscreenExit();
    vi.advanceTimersByTime(10_000);

    expect(violations).toHaveLength(0);

    // Focus return clears upload grace and resumes normal tracking
    tracker.onWindowFocus();
    expect(tracker.isUploadGraceActive()).toBe(false);

    tracker.onWindowBlur();
    vi.advanceTimersByTime(5000);
    expect(violations).toHaveLength(1);
    expect(violations[0].eventType).toBe("WINDOW_BLUR");
    tracker.destroy();
  });

  it("disables fullscreen-exit tracking when isMobile === true while still detecting mobile UAs", () => {
    expect(detectMobileClient("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", 5, 390)).toBe(true);
    expect(detectMobileClient("Mozilla/5.0 (X11; Linux x86_64)", 0, 1440)).toBe(false);

    const violations: ViolationEvent[] = [];
    const tracker = createSupervisionTracker({
      isMobile: true,
      graceMs: 5000,
      onViolation: (ev) => violations.push(ev),
    });

    tracker.onFullscreenExit();
    vi.advanceTimersByTime(15_000);
    expect(violations).toHaveLength(0);

    // Tab switching away >=5s still logs TAB_SWITCH
    tracker.onVisibilityChange(true);
    vi.advanceTimersByTime(5000);
    expect(violations).toHaveLength(1);
    expect(violations[0].eventType).toBe("TAB_SWITCH");
    tracker.destroy();
  });

  it("coalesces simultaneous window.blur and visibilitychange into a single TAB_SWITCH violation", () => {
    const violations: ViolationEvent[] = [];
    const tracker = createSupervisionTracker({
      isMobile: false,
      graceMs: 5000,
      onViolation: (ev) => violations.push(ev),
    });

    tracker.onWindowBlur();
    tracker.onVisibilityChange(true);
    vi.advanceTimersByTime(5000);

    expect(violations).toHaveLength(1);
    expect(violations[0].eventType).toBe("TAB_SWITCH");
    tracker.destroy();
  });

  it("supports strictKick immediate kick-out, PrintScreen/shortcut screenshot detection, setArmed gating, and UI contracts", () => {
    const violations: ViolationEvent[] = [];
    const kicks: ViolationEvent[] = [];
    let tick = 1000;
    const tracker = createSupervisionTracker({
      isMobile: false,
      graceMs: 0,
      strictKick: true,
      supportsFullscreen: true,
      nowFn: () => {
        tick += 500;
        return tick;
      },
      onViolation: (ev) => violations.push(ev),
      onKick: (ev) => kicks.push(ev),
    });

    // When disarmed (waiting on Fullscreen Gate), events are ignored
    tracker.setArmed(false);
    tracker.onFullscreenExit();
    tracker.onWindowBlur();
    tracker.onVisibilityChange(true);
    tracker.onScreenshotAttempt();
    expect(violations).toHaveLength(0);
    expect(kicks).toHaveLength(0);

    // Once armed, FULLSCREEN_EXIT, TAB_SWITCH, WINDOW_BLUR, and SCREENSHOT_ATTEMPT kick immediately (0ms)
    tracker.setArmed(true);
    tracker.onFullscreenExit();
    expect(kicks).toHaveLength(1);
    expect(kicks[0].eventType).toBe("FULLSCREEN_EXIT");

    tracker.onVisibilityChange(true);
    expect(kicks).toHaveLength(2);
    expect(kicks[1].eventType).toBe("TAB_SWITCH");

    tracker.onWindowBlur();
    expect(kicks).toHaveLength(3);
    expect(kicks[2].eventType).toBe("WINDOW_BLUR");

    // Test attachDom PrintScreen & Meta+Shift+S screenshot detection
    const winListeners = new Map<string, Array<(e: unknown) => void>>();
    const docListeners = new Map<string, Array<(e: unknown) => void>>();
    const mockWin = {
      navigator: { clipboard: { writeText: vi.fn(async () => {}) } },
      addEventListener: (t: string, fn: (e: unknown) => void) => {
        winListeners.set(t, [...(winListeners.get(t) ?? []), fn]);
      },
      removeEventListener: (t: string, fn: (e: unknown) => void) => {
        winListeners.set(
          t,
          (winListeners.get(t) ?? []).filter((f) => f !== fn)
        );
      },
    } as unknown as Window;
    const mockDoc = {
      fullscreenElement: {},
      hidden: false,
      addEventListener: (t: string, fn: (e: unknown) => void) => {
        docListeners.set(t, [...(docListeners.get(t) ?? []), fn]);
      },
      removeEventListener: (t: string, fn: (e: unknown) => void) => {
        docListeners.set(
          t,
          (docListeners.get(t) ?? []).filter((f) => f !== fn)
        );
      },
    } as unknown as Document;

    const detach = tracker.attachDom(mockWin, mockDoc, { blockCopyPaste: true });
    const keydownHandlers = winListeners.get("keydown") ?? [];
    const keyupHandlers = winListeners.get("keyup") ?? [];

    const prevent1 = vi.fn();
    keyupHandlers.forEach((fn) =>
      fn({ key: "PrintScreen", code: "PrintScreen", preventDefault: prevent1 })
    );
    expect(prevent1).toHaveBeenCalled();
    expect(kicks).toHaveLength(4);
    expect(kicks[3].eventType).toBe("SCREENSHOT_ATTEMPT");

    const prevent2 = vi.fn();
    keydownHandlers.forEach((fn) =>
      fn({
        key: "s",
        code: "KeyS",
        metaKey: true,
        shiftKey: true,
        ctrlKey: false,
        preventDefault: prevent2,
      })
    );
    expect(prevent2).toHaveBeenCalled();
    expect(kicks).toHaveLength(5);
    expect(kicks[4].eventType).toBe("SCREENSHOT_ATTEMPT");

    detach();
    tracker.destroy();

    const guardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/SupervisionGuard.tsx"),
      "utf8"
    );
    expect(guardSrc).not.toContain("getUserMedia");
    expect(guardSrc).not.toContain("<video");
    expect(guardSrc).not.toContain("WEBCAM_SNAPSHOT");
    expect(guardSrc).toContain("Vui lòng bật chế độ Toàn màn hình để làm bài");
    expect(guardSrc).toContain("Vào Toàn màn hình để tiếp tục");
    expect(guardSrc).toContain("strictKick: false");
    expect(guardSrc).toContain("DEFAULT_SUPERVISION_GRACE_MS = 3000");
    expect(guardSrc).toContain("graceMs: DEFAULT_SUPERVISION_GRACE_MS");
    expect(guardSrc).toContain("bài làm của bạn vẫn được giữ nguyên");
    expect(guardSrc).toContain(
      "Vi phạm đã được ghi nhận và sẽ báo về nhà trường / giáo viên bộ môn."
    );
    expect(guardSrc).toContain("keepalive: true");
    expect(guardSrc).toContain("sendBeacon");
    expect(guardSrc).toContain("dragstart");
    expect(guardSrc).not.toContain("onKick:");
    expect(guardSrc).toContain("setArmed");

    const runnerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamRunner.tsx"),
      "utf8"
    );
    expect(runnerSrc).not.toContain('type="file"');
    expect(runnerSrc).not.toContain("handleEssayFileUpload");
    expect(runnerSrc).not.toContain("setUploadGrace");
    expect(runnerSrc).not.toContain("<textarea");
    expect(runnerSrc).not.toContain("ESSAY");
    expect(runnerSrc).not.toContain("BẠN ĐÃ BỊ ĐUỔI KHỎI BÀI THI");
    expect(runnerSrc).not.toContain("handleKickOut");
    expect(runnerSrc).toContain("Đáp án trả lời ngắn");
    expect(runnerSrc).not.toContain("∑ Ký hiệu Toán");
    expect(runnerSrc).toContain("MathSymbolPad");
    expect(runnerSrc).toContain("Về trang chủ");
    expect(runnerSrc).toContain("exam-protected-area");

    const mathPadSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/MathSymbolPad.tsx"),
      "utf8"
    );
    expect(mathPadSrc).toContain('useState<"fx" | "keyboard">("keyboard")');
    expect(mathPadSrc).not.toContain("vd:");
    expect(mathPadSrc).toContain("MATH_PAD_CATEGORIES");
    expect(mathPadSrc).toContain("Cơ bản");
    expect(mathPadSrc).toContain("Nâng cao");
    expect(mathPadSrc).toContain("Giải tích");
    expect(mathPadSrc).toContain("Hình học");
    expect(mathPadSrc).toContain("Đại số");
    expect(mathPadSrc).toContain("Chữ cái");
    expect(mathPadSrc).toContain("NUMPAD_KEYS");
    for (const d of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]) {
      expect(mathPadSrc).toContain(`"${d}"`);
    }
    expect(mathPadSrc).toContain("Xóa tất cả");
    expect(mathPadSrc).not.toContain('","');

    const analyticsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamAnalytics.tsx"),
      "utf8"
    );
    expect(analyticsSrc).not.toContain("ESSAY");
    expect(analyticsSrc).not.toContain("Chờ chấm tự luận");
    expect(analyticsSrc).not.toContain("Lưu điểm tự luận");
    expect(analyticsSrc).toContain("Bị kick do vi phạm");

    const thiPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/thi/[slug]/page.tsx"),
      "utf8"
    );
    expect(thiPageSrc).toContain("requestFullscreen");
    expect(thiPageSrc).toContain("Về trang chủ");
    expect(thiPageSrc).toContain("ExamLeaderboard");
    expect(thiPageSrc).toContain("báo về nhà trường / giáo viên bộ môn");
    expect(thiPageSrc).toContain("không đuổi khỏi bài thi");
    expect(thiPageSrc).not.toContain("Yêu cầu bật Camera");

    const resultsPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(teacher)/teacher/exams/[id]/results/page.tsx"),
      "utf8"
    );
    expect(resultsPageSrc).toContain("Báo về nhà trường");
  });

  it("ignores window blur when focus moves into the Casio iframe while still catching hidden tabs and other windows", async () => {
    const { isCasioIframeElement, shouldIgnoreCasioBlur } = await import(
      "@/components/exam/SupervisionGuard"
    );

    const casioIframe = {
      tagName: "IFRAME",
      dataset: { casioIframe: "true" },
      getAttribute: (name: string) => (name === "data-casio-iframe" ? "true" : null),
    };
    const otherIframe = {
      tagName: "IFRAME",
      dataset: {},
      getAttribute: () => null,
    };

    expect(isCasioIframeElement(casioIframe)).toBe(true);
    expect(isCasioIframeElement(otherIframe)).toBe(false);
    expect(isCasioIframeElement({ tagName: "DIV", dataset: { casioIframe: "true" } })).toBe(
      false
    );

    expect(shouldIgnoreCasioBlur({ hidden: false, activeElement: casioIframe })).toBe(true);
    expect(shouldIgnoreCasioBlur({ hidden: true, activeElement: casioIframe })).toBe(false);
    expect(shouldIgnoreCasioBlur({ hidden: false, activeElement: otherIframe })).toBe(false);

    const guardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/SupervisionGuard.tsx"),
      "utf8"
    );
    expect(guardSrc).toContain("shouldIgnoreCasioBlur");
    expect(guardSrc).toContain("tracker.onWindowFocus()");
  });
});

describe("Exam Analytics (Phổ điểm & Item Analysis) and Multi-Sheet .xlsx Export", () => {
  const sampleQuestions = [
    { id: "q1", orderIndex: 0, type: "MCQ" as const, points: 4 },
    { id: "q2", orderIndex: 1, type: "TRUE_FALSE" as const, points: 4 },
    { id: "q3", orderIndex: 2, type: "SHORT_ANSWER" as const, points: 2 },
  ];

  const sampleAttempts = [
    {
      id: "att1",
      status: "GRADED",
      examCode: "101",
      attemptNumber: 1,
      startedAt: new Date("2026-12-17T08:00:00Z"),
      submittedAt: new Date("2026-12-17T08:30:00Z"),
      autoScore: 10,
      manualScore: 0,
      totalScore: 10,
      violationCount: 0,
      student: { fullName: "Nguyễn Văn An" },
      answers: [
        { questionId: "q1", answerData: "A", isCorrect: true, pointsEarned: 4 },
        { questionId: "q2", answerData: { a: true, b: false }, isCorrect: true, pointsEarned: 4 },
        { questionId: "q3", answerData: "-1.25", isCorrect: true, pointsEarned: 2 },
      ],
      logs: [],
    },
    {
      id: "att2",
      status: "GRADED",
      examCode: "102",
      attemptNumber: 1,
      startedAt: new Date("2026-12-17T08:00:00Z"),
      submittedAt: new Date("2026-12-17T08:40:00Z"),
      autoScore: 6,
      manualScore: 0,
      totalScore: 6,
      violationCount: 2,
      guestName: "Trần Thị Bình",
      answers: [
        { questionId: "q1", answerData: "A", isCorrect: true, pointsEarned: 4 },
        { questionId: "q2", answerData: { a: true, b: true }, isCorrect: false, pointsEarned: 2 },
        { questionId: "q3", answerData: "99", isCorrect: false, pointsEarned: 0 },
      ],
      logs: [
        {
          eventType: "TAB_SWITCH",
          durationSeconds: 8,
          details: "Chuyển sang thẻ trình duyệt khác",
          createdAt: new Date("2026-12-17T08:12:00Z"),
        },
        {
          eventType: "FULLSCREEN_EXIT",
          durationSeconds: 6,
          details: "Thoát chế độ toàn màn hình",
          createdAt: new Date("2026-12-17T08:25:00Z"),
        },
      ],
    },
    {
      id: "att3",
      status: "GRADED",
      examCode: "103",
      attemptNumber: 1,
      startedAt: new Date("2026-12-17T08:05:00Z"),
      submittedAt: new Date("2026-12-17T08:35:00Z"),
      autoScore: 0,
      manualScore: 0,
      totalScore: 0,
      violationCount: 1,
      guestName: "Lê Hoàng Cường",
      answers: [
        { questionId: "q1", answerData: "B", isCorrect: false, pointsEarned: 0 },
      ],
      logs: [
        {
          eventType: "WINDOW_BLUR",
          durationSeconds: 11,
          details: "Rời khỏi cửa sổ làm bài",
          createdAt: new Date("2026-12-17T08:15:00Z"),
        },
      ],
    },
    {
      id: "att4_in_progress",
      status: "IN_PROGRESS",
      examCode: "104",
      totalScore: null,
      violationCount: 0,
      guestName: "Phạm Minh Dũng",
      answers: [],
      logs: [],
    },
  ];

  it("computes Phổ điểm buckets [0-1)..[9-10], min/max/avg/median, and per-question accuracy", () => {
    const analytics = computeExamAnalytics(sampleAttempts, sampleQuestions);

    expect(analytics.totalAttempts).toBe(4);
    expect(analytics.completedAttempts).toBe(3);
    expect(analytics.inProgressAttempts).toBe(1);
    expect(analytics.minScore).toBe(0);
    expect(analytics.maxScore).toBe(10);
    expect(analytics.avgScore).toBe(5.33);
    expect(analytics.medianScore).toBe(6);

    expect(analytics.histogram).toHaveLength(10);
    expect(analytics.histogram[0].label).toBe("[0 - 1)");
    expect(analytics.histogram[0].count).toBe(1); // score 0
    expect(analytics.histogram[6].label).toBe("[6 - 7)");
    expect(analytics.histogram[6].count).toBe(1); // score 6
    expect(analytics.histogram[9].label).toBe("[9 - 10]");
    expect(analytics.histogram[9].count).toBe(1); // score 10

    const q1Stat = analytics.questionStats.find((q) => q.questionId === "q1")!;
    expect(q1Stat.correctCount).toBe(2);
    expect(q1Stat.wrongCount).toBe(1);
    expect(q1Stat.accuracyRate).toBe(66.67);

    const q2Stat = analytics.questionStats.find((q) => q.questionId === "q2")!;
    expect(q2Stat.correctCount).toBe(1);
    expect(q2Stat.partialCount).toBe(1);
    expect(q2Stat.unansweredCount).toBe(1);
    expect(q2Stat.accuracyRate).toBe(33.33);
  });

  it("supports scaled Phổ điểm buckets when exam totalPoints > 10", () => {
    const analytics20 = computeExamAnalytics(
      [{ id: "a1", status: "GRADED", totalScore: 19 }],
      [{ id: "q1", orderIndex: 0, type: "MCQ", points: 20 }],
      { maxScale: 20 }
    );
    expect(analytics20.scaleMax).toBe(20);
    expect(analytics20.histogram[0].label).toBe("[0 - 2)");
    expect(analytics20.histogram[9].label).toBe("[18 - 20]");
    expect(analytics20.histogram[9].count).toBe(1);
  });

  it("exports a formatted multi-sheet .xlsx buffer with Bảng điểm, Chi tiết câu hỏi, and Lịch sử giám sát", async () => {
    const buf = await buildExamExportWorkbook(
      {
        title: "Đề kiểm tra Giữa kỳ 1 Toán 12",
        totalPoints: 10,
        questions: sampleQuestions,
      },
      sampleAttempts
    );

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.byteLength).toBeGreaterThan(100);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      "Bảng điểm",
      "Chi tiết câu hỏi",
      "Lịch sử giám sát",
    ]);

    const wsScores = wb.getWorksheet("Bảng điểm")!;
    expect(wsScores.getCell("A1").value).toBe(
      "BÁO CÁO KẾT QUẢ BÀI THI: Đề kiểm tra Giữa kỳ 1 Toán 12"
    );
    expect(wsScores.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    expect(wsScores.getCell("A4").fill).toMatchObject({
      type: "pattern",
      fgColor: { argb: "FF1E40AF" },
    });
    expect(wsScores.getCell("B5").border?.top?.style).toBe("thin");
    expect(wsScores.getCell("B5").value).toBe("Nguyễn Văn An");
    expect(wsScores.getCell("I5").value).toBe(10);
    expect(wsScores.getCell("B6").value).toBe("Trần Thị Bình");
    expect(wsScores.getCell("J6").value).toBe(2);

    const wsQuestions = wb.getWorksheet("Chi tiết câu hỏi")!;
    expect(wsQuestions.getCell("A5").value).toBe("Câu 1");
    expect(wsQuestions.getCell("K5").value).toBe(66.67);

    const wsLogs = wb.getWorksheet("Lịch sử giám sát")!;
    expect(wsLogs.getCell("B5").value).toBe("Trần Thị Bình");
    expect(wsLogs.getCell("E5").value).toBe(8);
  });

  it("preserves distinct guests sharing the same name while deduplicating by studentId or guestToken", () => {
    const attempts = [
      // Two distinct guests sharing the exact same display name ("Nguyễn Văn A") -> BOTH kept
      {
        id: "guest-a1",
        status: "GRADED",
        attemptNumber: 1,
        startedAt: new Date("2026-12-17T08:00:00Z"),
        submittedAt: new Date("2026-12-17T08:10:00Z"),
        totalScore: 4,
        guestName: "Nguyễn   Văn A ",
        guestToken: "tok-guest-1",
        answers: [{ questionId: "q1", isCorrect: false, pointsEarned: 0 }],
      },
      {
        id: "guest-a2",
        status: "GRADED",
        attemptNumber: 1,
        startedAt: new Date("2026-12-17T08:05:00Z"),
        submittedAt: new Date("2026-12-17T08:12:00Z"),
        totalScore: 8,
        guestName: "nguyễn văn a",
        guestToken: "tok-guest-2",
        answers: [{ questionId: "q1", isCorrect: true, pointsEarned: 4 }],
      },
      // Guest with no guestToken sharing the same display name -> ALSO kept
      {
        id: "guest-a3-notoken",
        status: "GRADED",
        attemptNumber: 1,
        startedAt: new Date("2026-12-17T08:08:00Z"),
        submittedAt: new Date("2026-12-17T08:15:00Z"),
        totalScore: 6,
        guestName: "Nguyễn Văn A",
        answers: [{ questionId: "q1", isCorrect: true, pointsEarned: 4 }],
      },
      // Same guestToken session retrying -> keep only latest completed attempt (guest-b-new)
      {
        id: "guest-b-old",
        status: "GRADED",
        attemptNumber: 1,
        startedAt: new Date("2026-12-17T08:00:00Z"),
        submittedAt: new Date("2026-12-17T08:10:00Z"),
        totalScore: 2,
        guestName: "Trần Thị B",
        guestToken: "tok-guest-b",
        answers: [{ questionId: "q1", isCorrect: false, pointsEarned: 0 }],
      },
      {
        id: "guest-b-new",
        status: "GRADED",
        attemptNumber: 2,
        startedAt: new Date("2026-12-17T09:00:00Z"),
        submittedAt: new Date("2026-12-17T09:15:00Z"),
        totalScore: 10,
        guestName: "Trần Thị B",
        guestToken: "tok-guest-b",
        answers: [{ questionId: "q1", isCorrect: true, pointsEarned: 4 }],
      },
      // Authenticated student with multiple attempts -> keep only latest completed attempt (stu-new)
      {
        id: "stu-old",
        status: "GRADED",
        attemptNumber: 1,
        startedAt: new Date("2026-12-17T08:00:00Z"),
        submittedAt: new Date("2026-12-17T08:20:00Z"),
        totalScore: 5,
        studentId: "stu-1",
        student: { fullName: "Lê Văn C" },
        answers: [{ questionId: "q1", isCorrect: false, pointsEarned: 0 }],
      },
      {
        id: "stu-new",
        status: "GRADED",
        attemptNumber: 2,
        startedAt: new Date("2026-12-17T09:00:00Z"),
        submittedAt: new Date("2026-12-17T09:20:00Z"),
        totalScore: 7,
        studentId: "stu-1",
        student: { fullName: "Lê Văn C" },
        answers: [{ questionId: "q1", isCorrect: true, pointsEarned: 4 }],
      },
    ];

    const deduped = deduplicateLatestGuestAttempts(attempts);
    expect(deduped.map((a) => a.id)).toEqual([
      "guest-a1",
      "guest-a2",
      "guest-a3-notoken",
      "guest-b-new",
      "stu-new",
    ]);

    const summary = computeExamAnalytics(attempts, sampleQuestions);
    expect(summary.totalAttempts).toBe(5);
    expect(summary.completedAttempts).toBe(5);
    expect(summary.minScore).toBe(4);
    expect(summary.maxScore).toBe(10);
    expect(summary.avgScore).toBe(7);
  });

  it("guards against concurrent double-submit via atomic status check (P2025 returns alreadySubmitted cleanly)", async () => {
    vi.clearAllMocks();
    mockCookiesMap.clear();
    process.env.AUTH_SECRET = "test-secret-at-least-32-bytes-long-123456";
    mockCookiesMap.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "Học sinh A" })
    );

    const examObj = {
      id: "ex1",
      title: "Đề Toán",
      mode: "PARSED",
      totalPoints: 10,
      closeAt: null,
      trueFalseScoringMode: "GRADUATED",
      scoringConfig: null,
      showScoreMode: "AFTER_SUBMIT",
      showAnswerMode: "AFTER_SUBMIT",
      minScoreToViewAnswer: null,
      hideWrongAnswers: false,
      questions: [
        {
          id: "q1",
          orderIndex: 1,
          type: "MCQ",
          promptHtml: "<p>1+1?</p>",
          points: 10,
          options: [
            { key: "A", html: "1" },
            { key: "B", html: "2" },
          ],
          correctAnswer: "B",
          explanationHtml: null,
        },
      ],
    };

    mockDb.examAttempt.findUnique
      .mockResolvedValueOnce({
        id: "att-race",
        studentId: "stu-1",
        guestToken: null,
      })
      .mockResolvedValueOnce({
        id: "att-race",
        examId: "ex1",
        studentId: "stu-1",
        guestToken: null,
        examCode: "101",
        attemptNumber: 1,
        status: "IN_PROGRESS",
        startedAt: new Date("2026-12-17T08:00:00Z"),
        expiresAt: new Date("2026-12-17T08:45:00Z"),
        submittedAt: null,
        questionOrder: ["q1"],
        optionOrder: {},
        flaggedQuestionIds: [],
        autoScore: null,
        manualScore: null,
        totalScore: null,
        violationCount: 0,
        exam: examObj,
        answers: [{ questionId: "q1", answerData: "B" }],
      })
      .mockResolvedValueOnce({
        id: "att-race",
        examId: "ex1",
        studentId: "stu-1",
        guestToken: null,
        examCode: "101",
        attemptNumber: 1,
        status: "GRADED",
        startedAt: new Date("2026-12-17T08:00:00Z"),
        expiresAt: new Date("2026-12-17T08:45:00Z"),
        submittedAt: new Date("2026-12-17T08:10:00Z"),
        questionOrder: ["q1"],
        optionOrder: {},
        flaggedQuestionIds: [],
        autoScore: 10,
        manualScore: 0,
        totalScore: 10,
        violationCount: 0,
        exam: examObj,
        answers: [{ questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 10 }],
      });

    // Simulate loser of concurrent race hitting P2025 on where: { id, status: "IN_PROGRESS" }
    const p2025 = Object.assign(new Error("Record to update not found"), { code: "P2025" });
    mockDb.examAttempt.update.mockRejectedValueOnce(p2025);

    const res = await submitAttempt(
      new Request("http://localhost/api/attempts/att-race/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: { q1: "A" } }),
      }),
      { params: Promise.resolve({ id: "att-race" }) }
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      alreadySubmitted: boolean;
      status: string;
      result: { totalScore: number };
    };
    expect(json.ok).toBe(true);
    expect(json.alreadySubmitted).toBe(true);
    expect(json.status).toBe("GRADED");
    expect(json.result.totalScore).toBe(10);
    expect(mockDb.examAnswer.upsert).not.toHaveBeenCalled();
  });

  it("ignores late client edits past 30s grace and caps submittedAt to expiresAt in finalizeAttemptTx", async () => {
    vi.clearAllMocks();
    const startedAt = new Date("2026-12-17T08:00:00Z");
    const expiresAt = new Date("2026-12-17T08:45:00Z");
    const lateNow = new Date(expiresAt.getTime() + 45_000); // 45s past expiresAt (> 30s grace)

    const examObj = {
      id: "ex1",
      title: "Đề Toán",
      mode: "PARSED",
      totalPoints: 10,
      closeAt: null,
      trueFalseScoringMode: "GRADUATED",
      scoringConfig: null,
      showScoreMode: "AFTER_SUBMIT",
      showAnswerMode: "AFTER_SUBMIT",
      minScoreToViewAnswer: null,
      hideWrongAnswers: false,
      questions: [
        {
          id: "q1",
          sectionId: null,
          orderIndex: 1,
          type: "MCQ",
          promptHtml: "<p>1+1?</p>",
          points: 10,
          options: [
            { key: "A", html: "1" },
            { key: "B", html: "2" },
          ],
          correctAnswer: "B",
          explanationHtml: null,
        },
      ],
    };

    mockDb.examAttempt.findUnique.mockResolvedValueOnce({
      id: "att-late",
      examId: "ex1",
      studentId: "stu-1",
      guestToken: null,
      examCode: "101",
      attemptNumber: 1,
      status: "IN_PROGRESS",
      startedAt,
      expiresAt,
      submittedAt: null,
      questionOrder: ["q1"],
      optionOrder: {},
      flaggedQuestionIds: [],
      autoScore: null,
      manualScore: null,
      totalScore: null,
      violationCount: 0,
      exam: examObj,
      answers: [{ questionId: "q1", answerData: "A" }], // server has A
    });
    mockDb.examAttempt.update.mockResolvedValueOnce({});
    mockDb.examAnswer.upsert.mockResolvedValueOnce({});
    mockDb.examAttempt.findUniqueOrThrow.mockResolvedValueOnce({
      id: "att-late",
      examId: "ex1",
      studentId: "stu-1",
      guestToken: null,
      examCode: "101",
      attemptNumber: 1,
      status: "GRADED",
      startedAt,
      expiresAt,
      submittedAt: expiresAt,
      questionOrder: ["q1"],
      optionOrder: {},
      flaggedQuestionIds: [],
      autoScore: 0,
      manualScore: 0,
      totalScore: 0,
      violationCount: 0,
      exam: examObj,
      answers: [{ questionId: "q1", answerData: "A", isCorrect: false, pointsEarned: 0 }],
    });

    const res = await finalizeAttemptTx({
      attemptId: "att-late",
      finalAnswers: { q1: "B" }, // client tries to send correct B past grace
      now: lateNow,
    });

    expect(res.ignoredLateEdits).toBe(true);
    expect(mockDb.examAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "GRADED",
          submittedAt: expiresAt,
          autoScore: 0,
          totalScore: 0,
        }),
      })
    );
  });
});
