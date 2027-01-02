import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

(globalThis as unknown as { React: typeof React }).React = React;

const { mockCookieStore, mockStorageUpload, mockPrisma } = vi.hoisted(() => {
  const cookieStore = new Map<string, string>();
  const storageUpload = vi.fn(
    async (key: string, buf: Buffer, mimeType: string) => ({
      key,
      url: `/api/files/${key}`,
      sizeBytes: buf.byteLength,
      mimeType,
    })
  );
  const prismaObj = {
    exam: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    examAttempt: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    examQuestion: {
      findMany: vi.fn(),
    },
    examAnswer: {
      upsert: vi.fn(),
      findMany: vi.fn(),
    },
    classRosterEntry: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    supervisionLog: {
      create: vi.fn(),
    },
    $transaction: vi.fn(async (fnOrOps: unknown) => {
      if (typeof fnOrOps === "function") {
        return (fnOrOps as (tx: typeof prismaObj) => Promise<unknown>)(
          prismaObj
        );
      }
      if (Array.isArray(fnOrOps)) {
        return Promise.all(fnOrOps);
      }
      return null;
    }),
  };
  return {
    mockCookieStore: cookieStore,
    mockStorageUpload: storageUpload,
    mockPrisma: prismaObj,
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockCookieStore.get(name);
      return value ? { name, value } : undefined;
    },
    set: (name: string, value: string) => {
      mockCookieStore.set(name, value);
    },
    delete: (name: string) => {
      mockCookieStore.delete(name);
    },
  }),
}));

vi.mock("@/lib/storage", () => ({
  getStorageProvider: () => ({
    upload: mockStorageUpload,
    getBuffer: vi.fn(),
    delete: vi.fn(),
    getUrl: (k: string) => `/api/files/${k}`,
  }),
  validateUploadFile: () => ({ ok: true, ext: ".jpg" }),
}));

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

import {
  GUEST_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  hashPassword,
  signGuestToken,
  signSessionToken,
} from "@/lib/auth";
import {
  filterAttemptResultForViewer,
  stripSecretsForInProgress,
} from "@/lib/exam-visibility";
import { buildExamLeaderboard, formatDurationVi } from "@/lib/leaderboard";
import { GET as getLobby } from "@/app/api/thi/[slug]/route";
import { GET as getLeaderboard } from "@/app/api/thi/[slug]/leaderboard/route";
import { POST as startAttempt } from "@/app/api/thi/[slug]/start/route";
import { PUT as saveAnswers } from "@/app/api/attempts/[id]/answers/route";
import { POST as submitAttempt } from "@/app/api/attempts/[id]/submit/route";
import { POST as gradeAttempt } from "@/app/api/attempts/[id]/grade/route";
import { POST as logViolation } from "@/app/api/attempts/[id]/violations/route";
import { GET as getExamResults } from "@/app/api/exams/[id]/results/route";
import { GET as exportExamWorkbook } from "@/app/api/exams/[id]/export/route";

const baseQuestions = [
  {
    id: "q1",
    sectionId: null,
    orderIndex: 1,
    type: "MCQ",
    promptHtml: "<p>1 + 1 = ?</p>",
    points: 4,
    options: [
      { key: "A", html: "1" },
      { key: "B", html: "2" },
    ],
    correctAnswer: "B",
    explanationHtml: "<p>1 + 1 = 2</p>",
  },
  {
    id: "q2",
    sectionId: null,
    orderIndex: 2,
    type: "TRUE_FALSE",
    promptHtml: "<p>Xét các mệnh đề</p>",
    points: 4,
    options: [
      { key: "a", html: "2 là số chẵn", isTrue: true },
      { key: "b", html: "3 là số chẵn", isTrue: false },
      { key: "c", html: "5 > 1", isTrue: true },
      { key: "d", html: "1 > 5", isTrue: false },
    ],
    correctAnswer: { a: true, b: false, c: true, d: false },
    explanationHtml: "<p>Giải thích đúng sai</p>",
  },
  {
    id: "q3",
    sectionId: null,
    orderIndex: 3,
    type: "SHORT_ANSWER",
    promptHtml: "<p>Giá trị -5/4 dưới dạng số thập phân?</p>",
    points: 2,
    options: null,
    correctAnswer: ["-1.25", "-5/4"],
    explanationHtml: "<p>-5/4 = -1.25</p>",
  },
];

describe("Exam Visibility & Secret Stripping", () => {
  it("strips correctAnswer, explanationHtml, and options[].isTrue during IN_PROGRESS", () => {
    const safe = stripSecretsForInProgress(baseQuestions);
    expect(safe).toHaveLength(3);
    for (const q of safe) {
      expect("correctAnswer" in q).toBe(false);
      expect("explanationHtml" in q).toBe(false);
    }
    const tfOpts = safe[1].options as Array<Record<string, unknown>>;
    expect(tfOpts[0].key).toBe("a");
    expect("isTrue" in tfOpts[0]).toBe(false);
  });

  it("enforces MIN_SCORE, AFTER_CLOSE, and hideWrongAnswers in filterAttemptResultForViewer", () => {
    const futureClose = new Date(Date.now() + 3_600_000);
    const pastClose = new Date(Date.now() - 3_600_000);

    const attempt = {
      id: "att1",
      examCode: "101",
      attemptNumber: 1,
      status: "GRADED",
      submittedAt: new Date(),
      autoScore: 6,
      manualScore: 0,
      totalScore: 6,
      violationCount: 0,
      answers: [
        { questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 4 },
        { questionId: "q2", answerData: { a: false }, isCorrect: false, pointsEarned: 0 },
        { questionId: "q3", answerData: "-1.25", isCorrect: true, pointsEarned: 2 },
      ],
    };

    // MIN_SCORE = 8 with score 6 -> answers hidden
    const minScoreBlocked = filterAttemptResultForViewer(
      {
        showScoreMode: "AFTER_SUBMIT",
        showAnswerMode: "MIN_SCORE",
        minScoreToViewAnswer: 8,
        questions: baseQuestions,
      },
      attempt
    );
    expect(minScoreBlocked.canViewScore).toBe(true);
    expect(minScoreBlocked.canViewAnswers).toBe(false);
    expect(minScoreBlocked.questions[0].correctAnswer).toBeUndefined();

    // AFTER_CLOSE before close -> hidden; after close -> visible
    const beforeClose = filterAttemptResultForViewer(
      {
        showScoreMode: "AFTER_CLOSE",
        showAnswerMode: "AFTER_CLOSE",
        closeAt: futureClose,
        questions: baseQuestions,
      },
      attempt
    );
    expect(beforeClose.canViewScore).toBe(false);
    expect(beforeClose.canViewAnswers).toBe(false);

    const afterCloseWithHideWrong = filterAttemptResultForViewer(
      {
        showScoreMode: "AFTER_CLOSE",
        showAnswerMode: "AFTER_CLOSE",
        closeAt: pastClose,
        hideWrongAnswers: true,
        questions: baseQuestions,
      },
      attempt
    );
    expect(afterCloseWithHideWrong.canViewScore).toBe(true);
    expect(afterCloseWithHideWrong.canViewAnswers).toBe(true);
    expect(afterCloseWithHideWrong.hiddenWrongCount).toBe(1);
    expect(afterCloseWithHideWrong.questions).toHaveLength(2);
  });
});

describe("Exam Runner API Flow (Start, F5 Resume, Auto-Save, Submit, Manual Grade, Violations, Export)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore.clear();
  });

  it("blocks lobby and start when requireLogin=true without session, and verifies exam password", async () => {
    const pwHash = await hashPassword("matkhau123");
    mockPrisma.exam.findUnique.mockResolvedValue({
      id: "ex1",
      slug: "toan-10",
      title: "Kiểm tra Toán 10",
      description: null,
      mode: "PARSED",
      sourceFileKey: null,
      requireLogin: true,
      passwordHash: pwHash,
      openAt: null,
      closeAt: null,
      durationMinutes: 45,
      maxAttempts: 2,
      shuffleQuestions: true,
      shuffleOptions: true,
      trueFalseScoringMode: "GRADUATED",
      scoringConfig: null,
      showScoreMode: "AFTER_SUBMIT",
      showAnswerMode: "AFTER_SUBMIT",
      minScoreToViewAnswer: null,
      hideWrongAnswers: false,
      enableSupervision: true,
      blockCopyPaste: true,
      requireWebcam: false,
      totalPoints: 10,
      isPublished: true,
      teacher: { fullName: "Cô Lan" },
      classes: [],
      sections: [],
      questions: baseQuestions,
    });

    const lobbyNoAuth = await getLobby(new Request("http://localhost/api/thi/toan-10"), {
      params: Promise.resolve({ slug: "toan-10" }),
    });
    const lobbyJson = (await lobbyNoAuth.json()) as { requiresAuth: boolean };
    expect(lobbyJson.requiresAuth).toBe(true);

    // Set student session
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "Học sinh A" })
    );
    mockPrisma.examAttempt.findMany.mockResolvedValue([]);
    mockPrisma.classRosterEntry.findFirst.mockResolvedValue(null);

    const wrongPwRes = await startAttempt(
      new Request("http://localhost/api/thi/toan-10/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "wrong" }),
      }),
      { params: Promise.resolve({ slug: "toan-10" }) }
    );
    expect(wrongPwRes.status).toBe(403);

    const futureExp = new Date(Date.now() + 45 * 60_000);
    mockPrisma.examAttempt.create.mockImplementation(async ({ data }) => ({
      id: "att-new",
      ...data,
      answers: [],
    }));

    const okStart = await startAttempt(
      new Request("http://localhost/api/thi/toan-10/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: "matkhau123" }),
      }),
      { params: Promise.resolve({ slug: "toan-10" }) }
    );
    expect(okStart.status).toBe(201);
    const startPayload = (await okStart.json()) as {
      resumed: boolean;
      attemptId: string;
      examCode: string;
      questions: Array<{ id: string; correctAnswer?: unknown }>;
    };
    expect(startPayload.resumed).toBe(false);
    expect(startPayload.attemptId).toBe("att-new");
    expect(startPayload.examCode).toMatch(/^\d{3}$/);
    expect(startPayload.questions[0].correctAnswer).toBeUndefined();

    // F5 resume returns the existing active attempt with frozen order and saved answers
    mockPrisma.examAttempt.findMany.mockResolvedValue([
      {
        id: "att-new",
        examId: "ex1",
        studentId: "stu-1",
        status: "IN_PROGRESS",
        attemptNumber: 1,
        examCode: "321",
        startedAt: new Date(),
        expiresAt: futureExp,
        questionOrder: ["q3", "q1", "q2"],
        optionOrder: { q1: ["B", "A"] },
        flaggedQuestionIds: ["q2"],
        answers: [{ questionId: "q1", answerData: "B" }],
      },
    ]);

    const resumedRes = await startAttempt(
      new Request("http://localhost/api/thi/toan-10/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ slug: "toan-10" }) }
    );
    const resumedJson = (await resumedRes.json()) as {
      resumed: boolean;
      examCode: string;
      questionOrder: string[];
      answers: Record<string, unknown>;
      flaggedQuestionIds: string[];
    };
    expect(resumedRes.status).toBe(200);
    expect(resumedJson.resumed).toBe(true);
    expect(resumedJson.examCode).toBe("321");
    expect(resumedJson.questionOrder).toEqual(["q3", "q1", "q2"]);
    expect(resumedJson.answers.q1).toBe("B");
    expect(resumedJson.flaggedQuestionIds).toEqual(["q2"]);
  });

  it("auto-saves answers within grace period and rejects writes past expiresAt + 30s", async () => {
    const guestId = "guest-123";
    mockCookieStore.set(GUEST_COOKIE_NAME, await signGuestToken(guestId));

    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-1",
      examId: "ex1",
      studentId: null,
      guestToken: guestId,
      status: "IN_PROGRESS",
      expiresAt: new Date(Date.now() + 60_000),
    });
    mockPrisma.examQuestion.findMany.mockResolvedValue([{ id: "q1" }]);
    mockPrisma.examAnswer.upsert.mockResolvedValue({});
    mockPrisma.examAttempt.update.mockResolvedValue({});

    const saveOk = await saveAnswers(
      new Request("http://localhost/api/attempts/att-1/answers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: { q1: "B" }, flaggedQuestionIds: ["q2"] }),
      }),
      { params: Promise.resolve({ id: "att-1" }) }
    );
    expect(saveOk.status).toBe(200);
    expect(mockPrisma.examAnswer.upsert).toHaveBeenCalledTimes(1);

    // Expired > 30s ago -> rejected
    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-1",
      examId: "ex1",
      studentId: null,
      guestToken: guestId,
      status: "IN_PROGRESS",
      expiresAt: new Date(Date.now() - 45_000),
    });
    const saveExpired = await saveAnswers(
      new Request("http://localhost/api/attempts/att-1/answers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: { q1: "A" } }),
      }),
      { params: Promise.resolve({ id: "att-1" }) }
    );
    expect(saveExpired.status).toBe(403);
    const expJson = (await saveExpired.json()) as { expired: boolean };
    expect(expJson.expired).toBe(true);
  });

  it("auto-grades MCQ/TRUE_FALSE/SHORT_ANSWER on submit and supports teacher manual ESSAY grading", async () => {
    const questionsWithEssay = [
      ...baseQuestions,
      {
        id: "q4",
        sectionId: null,
        orderIndex: 4,
        type: "ESSAY",
        promptHtml: "<p>Trình bày lời giải</p>",
        points: 2,
        options: null,
        correctAnswer: null,
        explanationHtml: null,
      },
    ];

    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "Học sinh A" })
    );

    const examObj = {
      id: "ex1",
      title: "Đề tổng hợp",
      mode: "PARSED",
      teacherId: "tea-1",
      totalPoints: 12,
      closeAt: null,
      trueFalseScoringMode: "GRADUATED",
      scoringConfig: null,
      showScoreMode: "AFTER_SUBMIT",
      showAnswerMode: "AFTER_SUBMIT",
      minScoreToViewAnswer: null,
      hideWrongAnswers: false,
      questions: questionsWithEssay,
    };

    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-2",
      examId: "ex1",
      studentId: "stu-1",
      guestToken: null,
      examCode: "101",
      attemptNumber: 1,
      status: "IN_PROGRESS",
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
      submittedAt: null,
      autoScore: null,
      manualScore: null,
      totalScore: null,
      violationCount: 0,
      exam: examObj,
      answers: [
        { questionId: "q1", answerData: "B" },
        { questionId: "q2", answerData: { a: true, b: false, c: true, d: false } },
        { questionId: "q3", answerData: "-1.25" },
        { questionId: "q4", answerData: { text: "Bài làm tự luận" } },
      ],
    });
    mockPrisma.examAnswer.upsert.mockResolvedValue({});
    mockPrisma.examAttempt.update.mockResolvedValue({});
    mockPrisma.examAttempt.findUniqueOrThrow.mockResolvedValue({
      id: "att-2",
      examId: "ex1",
      studentId: "stu-1",
      examCode: "101",
      attemptNumber: 1,
      status: "SUBMITTED",
      submittedAt: new Date(),
      autoScore: 10,
      manualScore: null,
      totalScore: null,
      violationCount: 0,
      exam: examObj,
      answers: [
        { questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 4 },
        { questionId: "q2", answerData: { a: true, b: false, c: true, d: false }, isCorrect: true, pointsEarned: 4 },
        { questionId: "q3", answerData: "-1.25", isCorrect: true, pointsEarned: 2 },
        { questionId: "q4", answerData: { text: "Bài làm tự luận" }, isCorrect: null, pointsEarned: null },
      ],
    });

    const submitRes = await submitAttempt(
      new Request("http://localhost/api/attempts/att-2/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: "att-2" }) }
    );
    expect(submitRes.status).toBe(200);
    const submitJson = (await submitRes.json()) as {
      status: string;
      result: { autoScore: number; manualScore: number | null; totalScore: number | null };
    };
    expect(submitJson.status).toBe("SUBMITTED");
    expect(submitJson.result.autoScore).toBe(10);
    expect(submitJson.result.manualScore).toBeNull();
    expect(submitJson.result.totalScore).toBe(10);
    expect(mockPrisma.examAttempt.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "SUBMITTED",
          autoScore: 10,
          totalScore: null,
        }),
      })
    );

    // Teacher manual grading
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "tea-1", role: "TEACHER", fullName: "Cô Lan" })
    );
    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-2",
      examId: "ex1",
      status: "SUBMITTED",
      autoScore: 10,
      exam: examObj,
      answers: [],
    });
    mockPrisma.examAnswer.findMany.mockResolvedValue([
      { questionId: "q4", pointsEarned: 1.5, teacherFeedback: "Trình bày rõ" },
    ]);
    mockPrisma.examAttempt.update.mockResolvedValue({
      id: "att-2",
      status: "GRADED",
      autoScore: 10,
      manualScore: 1.5,
      totalScore: 11.5,
      answers: [{ questionId: "q4", pointsEarned: 1.5, teacherFeedback: "Trình bày rõ" }],
    });

    const gradeRes = await gradeAttempt(
      new Request("http://localhost/api/attempts/att-2/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grades: [{ questionId: "q4", pointsEarned: 1.5, teacherFeedback: "Trình bày rõ" }],
        }),
      }),
      { params: Promise.resolve({ id: "att-2" }) }
    );
    expect(gradeRes.status).toBe(200);
    const gradeJson = (await gradeRes.json()) as {
      attempt: { status: string; manualScore: number; totalScore: number };
    };
    expect(gradeJson.attempt.status).toBe("GRADED");
    expect(gradeJson.attempt.manualScore).toBe(1.5);
    expect(gradeJson.attempt.totalScore).toBe(11.5);
  });

  it("logs supervision violations and exports teacher results & .xlsx workbook", async () => {
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "Học sinh A" })
    );
    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-1",
      studentId: "stu-1",
      guestToken: null,
      status: "IN_PROGRESS",
    });
    mockPrisma.supervisionLog.create.mockResolvedValue({ id: "log-1", eventType: "TAB_SWITCH" });
    mockPrisma.examAttempt.update.mockResolvedValue({ violationCount: 1 });

    const violRes = await logViolation(
      new Request("http://localhost/api/attempts/att-1/violations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType: "TAB_SWITCH", durationSeconds: 6 }),
      }),
      { params: Promise.resolve({ id: "att-1" }) }
    );
    expect(violRes.status).toBe(200);
    expect(((await violRes.json()) as { violationCount: number }).violationCount).toBe(1);

    // SCREENSHOT_ATTEMPT maps to COPY_ATTEMPT with [CHỤP MÀN HÌNH] prefix
    mockPrisma.examAttempt.update.mockResolvedValue({ violationCount: 2 });
    const shotRes = await logViolation(
      new Request("http://localhost/api/attempts/att-1/violations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "SCREENSHOT_ATTEMPT",
          durationSeconds: 0,
          details: "[BỊ KICK] PrintScreen",
        }),
      }),
      { params: Promise.resolve({ id: "att-1" }) }
    );
    expect(shotRes.status).toBe(200);
    expect(mockPrisma.supervisionLog.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: "COPY_ATTEMPT",
          details: expect.stringContaining("[CHỤP MÀN HÌNH]"),
        }),
      })
    );

    // Webcam snapshot does not increment violationCount
    mockPrisma.examAttempt.findUniqueOrThrow.mockResolvedValue({ violationCount: 1 });
    const snapRes = await logViolation(
      new Request("http://localhost/api/attempts/att-1/violations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType: "WEBCAM_SNAPSHOT",
          snapshotBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
        }),
      }),
      { params: Promise.resolve({ id: "att-1" }) }
    );
    expect(snapRes.status).toBe(200);
    expect(mockStorageUpload).toHaveBeenCalledTimes(1);

    // Teacher results & export
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "tea-1", role: "TEACHER", fullName: "Cô Lan" })
    );
    mockPrisma.exam.findFirst.mockResolvedValue({
      id: "ex1",
      slug: "toan-10",
      title: "Kiểm tra Toán 10",
      mode: "PARSED",
      totalPoints: 10,
      scoringConfig: null,
      enableSupervision: true,
      requireWebcam: true,
      questions: baseQuestions,
      attempts: [
        {
          id: "att-1",
          examCode: "101",
          attemptNumber: 1,
          status: "GRADED",
          startedAt: new Date(),
          expiresAt: new Date(),
          submittedAt: new Date(),
          autoScore: 10,
          manualScore: 0,
          totalScore: 10,
          violationCount: 1,
          guestName: null,
          student: { id: "stu-1", fullName: "Nguyễn Văn An", email: "an@test.vn" },
          rosterEntry: null,
          answers: [
            { id: "a1", questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 4, teacherFeedback: null },
          ],
          logs: [
            {
              id: "log-1",
              eventType: "TAB_SWITCH",
              durationSeconds: 6,
              details: "Chuyển tab",
              snapshotKey: null,
              createdAt: new Date(),
            },
          ],
        },
      ],
    });

    const resultsRes = await getExamResults(new Request("http://localhost/api/exams/ex1/results"), {
      params: Promise.resolve({ id: "ex1" }),
    });
    expect(resultsRes.status).toBe(200);
    const resultsJson = (await resultsRes.json()) as {
      analytics: { avgScore: number; histogram: unknown[] };
      attempts: Array<{ studentName: string }>;
    };
    expect(resultsJson.analytics.avgScore).toBe(10);
    expect(resultsJson.analytics.histogram).toHaveLength(10);
    expect(resultsJson.attempts[0].studentName).toBe("Nguyễn Văn An");

    const exportRes = await exportExamWorkbook(new Request("http://localhost/api/exams/ex1/export"), {
      params: Promise.resolve({ id: "ex1" }),
    });
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-type")).toContain("spreadsheetml.sheet");
    const buf = Buffer.from(await exportRes.arrayBuffer());
    const wb = XLSX.read(buf, { type: "buffer" });
    expect(wb.SheetNames).toEqual(["Bảng điểm", "Chi tiết câu hỏi", "Lịch sử giám sát"]);
  });

  it("ranks leaderboard by score DESC then duration ASC, deduplicates best attempt per participant, and gates by showScoreMode", async () => {
    expect(formatDurationVi(95)).toBe("01:35");
    expect(formatDurationVi(3665)).toBe("1h 01p 05s");

    const baseTime = new Date("2026-12-17T08:00:00Z").getTime();
    const lb = buildExamLeaderboard({
      exam: { totalPoints: 10, showScoreMode: "AFTER_SUBMIT", teacherId: "tea-1" },
      attempts: [
        // Student A attempt 1: 8 pts in 300s
        {
          id: "a1",
          studentId: "stu-a",
          examCode: "101",
          attemptNumber: 1,
          status: "GRADED",
          startedAt: new Date(baseTime),
          submittedAt: new Date(baseTime + 300_000),
          totalScore: 8,
          student: { fullName: "Nguyễn An" },
        },
        // Student A attempt 2 (best): 9 pts in 420s
        {
          id: "a2",
          studentId: "stu-a",
          examCode: "102",
          attemptNumber: 2,
          status: "GRADED",
          startedAt: new Date(baseTime + 500_000),
          submittedAt: new Date(baseTime + 920_000),
          totalScore: 9,
          student: { fullName: "Nguyễn An" },
        },
        // Student B: 9 pts in 180s (same score as A's best, faster duration -> rank #1)
        {
          id: "b1",
          studentId: "stu-b",
          examCode: "103",
          attemptNumber: 1,
          status: "GRADED",
          startedAt: new Date(baseTime),
          submittedAt: new Date(baseTime + 180_000),
          totalScore: 9,
          student: { fullName: "Trần Bình" },
        },
        // In-progress attempt should be ignored
        {
          id: "c1",
          studentId: "stu-c",
          status: "IN_PROGRESS",
          startedAt: new Date(baseTime),
          submittedAt: null,
          totalScore: 10,
        },
      ],
      viewer: { userId: "stu-a" },
    });

    expect(lb.visible).toBe(true);
    expect(lb.totalParticipants).toBe(2);
    expect(lb.entries.map((e) => [e.rank, e.studentName, e.score, e.durationSeconds])).toEqual([
      [1, "Trần Bình", 9, 180],
      [2, "Nguyễn An", 9, 420],
    ]);
    expect(lb.entries[1].isCurrentUser).toBe(true);
    expect(lb.currentUserEntry?.rank).toBe(2);

    // Gating: NEVER & AFTER_CLOSE
    const neverLb = buildExamLeaderboard({
      exam: { totalPoints: 10, showScoreMode: "NEVER", teacherId: "tea-1" },
      attempts: [],
      viewer: { userId: "stu-a" },
    });
    expect(neverLb.visible).toBe(false);

    const beforeCloseLb = buildExamLeaderboard({
      exam: {
        totalPoints: 10,
        showScoreMode: "AFTER_CLOSE",
        closeAt: new Date(Date.now() + 3_600_000),
        teacherId: "tea-1",
      },
      attempts: [],
      viewer: { userId: "stu-a" },
    });
    expect(beforeCloseLb.visible).toBe(false);

    // Route test: requireLogin=true returns 401 when unauthenticated, 200 with Cache-Control when authenticated
    mockCookieStore.clear();
    mockPrisma.exam.findUnique.mockResolvedValue({
      id: "ex1",
      isPublished: true,
      requireLogin: true,
      showScoreMode: "AFTER_SUBMIT",
      closeAt: null,
      totalPoints: 10,
      teacherId: "tea-1",
    });

    const unauthRes = await getLeaderboard(new Request("http://localhost/api/thi/toan-10/leaderboard"), {
      params: Promise.resolve({ slug: "toan-10" }),
    });
    expect(unauthRes.status).toBe(401);

    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-a", role: "STUDENT", fullName: "Nguyễn An" })
    );
    mockPrisma.examAttempt.findMany.mockResolvedValue([
      {
        id: "b1",
        studentId: "stu-b",
        rosterEntryId: null,
        guestToken: null,
        guestName: null,
        examCode: "103",
        attemptNumber: 1,
        status: "GRADED",
        startedAt: new Date(baseTime),
        submittedAt: new Date(baseTime + 180_000),
        autoScore: 9,
        totalScore: 9,
        student: { fullName: "Trần Bình" },
        rosterEntry: null,
      },
    ]);

    const okRes = await getLeaderboard(new Request("http://localhost/api/thi/toan-10/leaderboard"), {
      params: Promise.resolve({ slug: "toan-10" }),
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("private, max-age=10");
    const okJson = (await okRes.json()) as {
      visible: boolean;
      entries: Array<{ studentName: string; rank: number; durationSeconds: number }>;
    };
    expect(okJson.visible).toBe(true);
    expect(okJson.entries[0]).toMatchObject({
      rank: 1,
      studentName: "Trần Bình",
      durationSeconds: 180,
    });
  });

  it("renders ExamHighlighter popover with 5 colors, counts, snippets, and verifies ExamRunner layout & highlight contracts", async () => {
    const { default: ExamHighlighter, HIGHLIGHT_COLORS, getHighlightHex } = await import(
      "@/components/exam/ExamHighlighter"
    );

    expect(HIGHLIGHT_COLORS.map((c) => c.hex)).toEqual([
      "#fde047",
      "#5eead4",
      "#7dd3fc",
      "#d8b4fe",
      "#fdba74",
    ]);
    expect(getHighlightHex("teal")).toBe("#5eead4");

    const emptyHtml = renderToStaticMarkup(
      React.createElement(ExamHighlighter, {
        isOpen: true,
        isCollapsed: false,
        activeColor: "yellow",
        highlights: [],
        onToggleCollapse: () => {},
        onClose: () => {},
        onSelectColor: () => {},
        onScrollToHighlight: () => {},
        onRemoveHighlight: () => {},
        onClearAll: () => {},
      })
    );
    expect(emptyHtml).toContain("Đánh dấu của bạn");
    expect(emptyHtml).toContain("Chưa có đoạn nào được đánh dấu.");
    expect(emptyHtml).toContain("Xóa tất cả đánh dấu");

    const filledHtml = renderToStaticMarkup(
      React.createElement(ExamHighlighter, {
        isOpen: true,
        isCollapsed: false,
        activeColor: "blue",
        highlights: [
          { id: "h1", color: "yellow", hex: "#fde047", text: "phương trình bậc hai" },
          { id: "h2", color: "blue", hex: "#7dd3fc", text: "đồng biến trên R" },
        ],
        onToggleCollapse: () => {},
        onClose: () => {},
        onSelectColor: () => {},
        onScrollToHighlight: () => {},
        onRemoveHighlight: () => {},
        onClearAll: () => {},
      })
    );
    expect(filledHtml).toContain("phương trình bậc hai");
    expect(filledHtml).toContain("đồng biến trên R");
    expect(filledHtml).toContain(">2<");

    const runnerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamRunner.tsx"),
      "utf8"
    );
    expect(runnerSrc).toContain("Danh sách câu hỏi");
    expect(runnerSrc).toContain("Xóa đáp án");
    expect(runnerSrc).toContain("Toàn màn hình");
    expect(runnerSrc).toContain("Đánh dấu");
    expect(runnerSrc).toContain("exam-highlightable");
    expect(runnerSrc).toContain("if (highlightMode || isTimeUp");
    expect(runnerSrc).toContain("Phím tắt: A–D chọn · ←/→ chuyển câu");
  });

  it("resolves keyboard shortcuts (A-D MCQ selection and Arrow navigation) and enforces input/mode guards", async () => {
    const { resolveExamShortcut } = await import("@/components/exam/ExamRunner");

    const questions = [
      {
        id: "q1",
        sectionId: null,
        orderIndex: 0,
        type: "MCQ",
        promptHtml: "Câu 1",
        points: 1,
        options: [
          { key: "A", html: "1" },
          { key: "B", html: "2" },
          { key: "C", html: "3" },
          { key: "D", html: "4" },
        ],
      },
      {
        id: "q2",
        sectionId: null,
        orderIndex: 1,
        type: "SHORT_ANSWER",
        promptHtml: "Câu 2",
        points: 1,
        options: {},
      },
      {
        id: "q3",
        sectionId: null,
        orderIndex: 2,
        type: "MCQ",
        promptHtml: "Câu 3",
        points: 1,
        options: null,
      },
    ];
    const optionOrder = { q1: ["C", "A", "D", "B"] };
    const base = {
      highlightMode: false,
      submitModalOpen: false,
      isSubmitted: false,
      questions,
      activeQuestionId: "q1",
      optionOrder,
    };

    // Case-insensitive A-D maps to displayed/shuffled option order
    expect(resolveExamShortcut({ ...base, key: "a" })).toEqual({
      type: "select_option",
      questionId: "q1",
      optionKey: "C",
    });
    expect(resolveExamShortcut({ ...base, key: "D" })).toEqual({
      type: "select_option",
      questionId: "q1",
      optionKey: "B",
    });

    // Arrow navigation and boundary clamps
    expect(resolveExamShortcut({ ...base, key: "ArrowRight" })).toEqual({
      type: "navigate",
      questionId: "q2",
    });
    expect(resolveExamShortcut({ ...base, key: "ArrowDown" })).toEqual({
      type: "navigate",
      questionId: "q2",
    });
    expect(resolveExamShortcut({ ...base, key: "ArrowLeft" })).toBeNull();
    expect(resolveExamShortcut({ ...base, activeQuestionId: "q2", key: "ArrowUp" })).toEqual({
      type: "navigate",
      questionId: "q1",
    });
    expect(resolveExamShortcut({ ...base, activeQuestionId: "q3", key: "ArrowRight" })).toBeNull();

    // Non-MCQ ignores A-D, fallback MCQ options work when options=null
    expect(resolveExamShortcut({ ...base, activeQuestionId: "q2", key: "b" })).toBeNull();
    expect(resolveExamShortcut({ ...base, activeQuestionId: "q3", key: "b" })).toEqual({
      type: "select_option",
      questionId: "q3",
      optionKey: "B",
    });

    // Guards: inputs, modifiers, highlightMode, submitModalOpen, isSubmitted
    expect(resolveExamShortcut({ ...base, key: "a", targetTagName: "INPUT" })).toBeNull();
    expect(
      resolveExamShortcut({ ...base, key: "a", targetTagName: "INPUT", targetInputType: "text" })
    ).toBeNull();
    expect(
      resolveExamShortcut({ ...base, key: "b", targetTagName: "INPUT", targetInputType: "radio" })
    ).toEqual({ type: "select_option", questionId: "q1", optionKey: "A" });
    expect(resolveExamShortcut({ ...base, key: "ArrowRight", targetTagName: "TEXTAREA" })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "a", targetTagName: "SELECT" })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "a", targetIsContentEditable: true })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "a", ctrlKey: true })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "a", metaKey: true })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "a", altKey: true })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "a", highlightMode: true })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "ArrowRight", submitModalOpen: true })).toBeNull();
    expect(resolveExamShortcut({ ...base, key: "a", isSubmitted: true })).toBeNull();
  });

  it("computes low-time warning thresholds and exposes A−/A+ font size controls", async () => {
    const {
      getTimeWarningLevel,
      EXAM_FONT_SCALES,
      EXAM_FONT_STORAGE_KEY,
    } = await import("@/components/exam/ExamRunner");

    expect(getTimeWarningLevel(600)).toBe("normal");
    expect(getTimeWarningLevel(301)).toBe("normal");
    expect(getTimeWarningLevel(300)).toBe("warn5");
    expect(getTimeWarningLevel(61)).toBe("warn5");
    expect(getTimeWarningLevel(60)).toBe("warn1");
    expect(getTimeWarningLevel(0)).toBe("warn1");

    expect(EXAM_FONT_SCALES).toEqual(["sm", "base", "lg", "xl"]);
    expect(EXAM_FONT_STORAGE_KEY).toBe("azuta_exam_font_scale");

    const runnerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamRunner.tsx"),
      "utf8"
    );
    expect(runnerSrc).toContain("Giảm cỡ chữ");
    expect(runnerSrc).toContain("Tăng cỡ chữ");
    expect(runnerSrc).toContain("A−");
    expect(runnerSrc).toContain("A+");
    expect(runnerSrc).toContain("animate-pulse");
  });

  it("supports delta auto-save, jittered auto-submit recovery, touch guard, and highlighter/supervision safety fixes", async () => {
    const {
      pickDirtyAnswers,
      getAutoSubmitJitterMs,
      AUTO_SAVE_DEBOUNCE_MS,
    } = await import("@/components/exam/ExamRunner");

    expect(AUTO_SAVE_DEBOUNCE_MS).toBe(1500);
    expect(
      pickDirtyAnswers({ q1: "A", q2: "B", q3: "C" }, ["q2", "missing"])
    ).toEqual({ q2: "B" });
    expect(getAutoSubmitJitterMs(() => 0)).toBe(0);
    expect(getAutoSubmitJitterMs(() => 0.9999)).toBe(4500);

    const runnerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamRunner.tsx"),
      "utf8"
    );
    expect(runnerSrc).toContain("Thử nộp lại");
    expect(runnerSrc).toContain("Đang tự động nộp bài...");
    expect(runnerSrc).toContain("saveSeqRef");
    expect(runnerSrc).toContain("dirtyQuestionIdsRef");
    expect(runnerSrc).toContain("lastTouchEndRef");
    expect(runnerSrc).toContain("data-section-id");

    const hlSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamHighlighter.tsx"),
      "utf8"
    );
    expect(hlSrc).toContain("extractHighlightMatchText");
    expect(hlSrc).toContain("skipInitialEmptySaveRef");
    expect(hlSrc).toContain("matchIndex");

    const guardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/SupervisionGuard.tsx"),
      "utf8"
    );
    expect(guardSrc).toContain("clearTimeout(toastTimerRef.current)");
  });

  it("wires Casio calculator button next to Đánh dấu and ignores shortcuts when IFRAME is active", async () => {
    const { resolveExamShortcut } = await import("@/components/exam/ExamRunner");

    const questions = [
      {
        id: "q1",
        sectionId: null,
        orderIndex: 0,
        type: "MCQ",
        promptHtml: "Câu 1",
        points: 1,
        options: [
          { key: "A", html: "1" },
          { key: "B", html: "2" },
        ],
      },
    ];
    expect(
      resolveExamShortcut({
        key: "a",
        targetTagName: "IFRAME",
        highlightMode: false,
        submitModalOpen: false,
        isSubmitted: false,
        questions,
        activeQuestionId: "q1",
        optionOrder: {},
      })
    ).toBeNull();

    const runnerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamRunner.tsx"),
      "utf8"
    );
    const hlIdx = runnerSrc.indexOf("<span>Đánh dấu</span>");
    const casioIdx = runnerSrc.indexOf("<span>Casio</span>");
    expect(hlIdx).toBeGreaterThan(-1);
    expect(casioIdx).toBeGreaterThan(hlIdx);
    expect(runnerSrc).toContain("Mở máy tính Casio fx-880BTG");
    expect(runnerSrc).toContain("<CasioDrawer");
    expect(runnerSrc).toContain('activeTag === "IFRAME"');
  });

  it("enforces dirty-only F5 draft merge, safe storage, partial TRUE_FALSE progress, PDF_SHEET no-shuffle, viewport shortcut guard, and timeout lock", async () => {
    const {
      mergeRestoredAttemptDraft,
      safeStorageGet,
      safeStorageSet,
      safeStorageRemove,
      getTrueFalseProgress,
      getQuestionStatus,
      getOrderedMcqOptions,
      isRectVisibleBelowHeader,
      resolveExamShortcut,
    } = await import("@/components/exam/ExamRunner");
    const { DEFAULT_SUPERVISION_GRACE_MS } = await import(
      "@/components/exam/SupervisionGuard"
    );

    expect(DEFAULT_SUPERVISION_GRACE_MS).toBe(3000);

    // 03: Dirty-only F5 merge keeps newer server answer on q1 while applying unsynced q2
    const merged = mergeRestoredAttemptDraft(
      { q1: "B", q2: "A" },
      ["q1"],
      {
        answers: { q1: "A", q2: "C" },
        dirtyQuestionIds: ["q2"],
        flaggedQuestionIds: ["q2"],
        flagsDirty: false,
      }
    );
    expect(merged.answers).toEqual({ q1: "B", q2: "C" });
    expect(merged.flaggedQuestionIds).toEqual(["q1"]);
    expect(merged.dirtyQuestionIds).toEqual(["q2"]);

    // 28: Throwing Storage (SecurityError / QuotaExceededError) never crashes
    const throwingStorage = {
      getItem: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      },
      removeItem: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
    };
    expect(safeStorageGet("k", throwingStorage)).toEqual({ ok: false, value: null });
    expect(safeStorageSet("k", "v", throwingStorage)).toBe(false);
    expect(safeStorageRemove("k", throwingStorage)).toBe(false);

    // 16: Partial TRUE_FALSE progress counts both true and false across actual sub-items
    const tfQuestion = {
      id: "tf1",
      sectionId: null,
      orderIndex: 0,
      type: "TRUE_FALSE",
      promptHtml: "Đúng/Sai",
      points: 1,
      options: [
        { key: "a", html: "Ý a" },
        { key: "b", html: "Ý b" },
        { key: "c", html: "Ý c" },
        { key: "d", html: "Ý d" },
      ],
    };
    expect(getTrueFalseProgress(tfQuestion, {})).toEqual({
      answeredCount: 0,
      totalCount: 4,
      missingKeys: ["a", "b", "c", "d"],
      status: "unanswered",
    });
    expect(getTrueFalseProgress(tfQuestion, { a: false })).toEqual({
      answeredCount: 1,
      totalCount: 4,
      missingKeys: ["b", "c", "d"],
      status: "partial",
    });
    expect(getQuestionStatus(tfQuestion, { a: true, b: false })).toBe("partial");
    expect(
      getQuestionStatus(tfQuestion, { a: true, b: false, c: true, d: false })
    ).toBe("complete");

    // 12: PDF_SHEET never remaps/shuffles option order
    const mcqQuestion = {
      id: "m1",
      sectionId: null,
      orderIndex: 0,
      type: "MCQ",
      promptHtml: "PDF Q1",
      points: 1,
      options: [
        { key: "A", html: "A" },
        { key: "B", html: "B" },
        { key: "C", html: "C" },
        { key: "D", html: "D" },
      ],
    };
    expect(
      getOrderedMcqOptions(mcqQuestion, { m1: ["D", "C", "B", "A"] }, "PDF_SHEET").map(
        (o) => o.key
      )
    ).toEqual(["A", "B", "C", "D"]);
    expect(
      resolveExamShortcut({
        key: "A",
        highlightMode: false,
        submitModalOpen: false,
        isSubmitted: false,
        questions: [mcqQuestion],
        activeQuestionId: "m1",
        optionOrder: { m1: ["D", "C", "B", "A"] },
        examMode: "PDF_SHEET",
      })
    ).toEqual({ type: "select_option", questionId: "m1", optionKey: "A" });

    // 27: Viewport visibility check below sticky header
    expect(isRectVisibleBelowHeader({ top: 10, bottom: 80 }, 96, 800)).toBe(false);
    expect(isRectVisibleBelowHeader({ top: 820, bottom: 950 }, 96, 800)).toBe(false);
    expect(isRectVisibleBelowHeader({ top: 120, bottom: 320 }, 96, 800)).toBe(true);

    // 02, 10, 15, 28 UI contracts
    const runnerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamRunner.tsx"),
      "utf8"
    );
    expect(runnerSrc).toContain("initialViolationCount={initialData.violationCount ?? 0}");
    expect(runnerSrc).toContain("Đã đồng bộ");
    expect(runnerSrc).toContain("Chỉ lưu trên máy");
    expect(runnerSrc).toContain("Chưa lưu được");
    expect(runnerSrc).toContain("scrollMarginTop");
    expect(runnerSrc).toContain("Công cụ");
    expect(runnerSrc).toContain("ignoredLateEdits");
    expect(runnerSrc).toContain("còn thiếu ý");
  });

  it("finds next incomplete question with wrap-around, guards shortcuts/supervision blur, and exposes progress bar & jump button", async () => {
    const {
      findNextUnansweredQuestionIndex,
      resolveExamShortcut,
    } = await import("@/components/exam/ExamRunner");
    const { shouldIgnoreCasioBlur } = await import(
      "@/components/exam/SupervisionGuard"
    );

    const questions = [
      {
        id: "q1",
        sectionId: null,
        orderIndex: 0,
        type: "MCQ",
        promptHtml: "Q1",
        points: 1,
        options: [
          { key: "A", html: "A" },
          { key: "B", html: "B" },
        ],
      },
      {
        id: "q2",
        sectionId: null,
        orderIndex: 1,
        type: "TRUE_FALSE",
        promptHtml: "Q2",
        points: 1,
        options: [
          { key: "a", html: "a" },
          { key: "b", html: "b" },
          { key: "c", html: "c" },
          { key: "d", html: "d" },
        ],
      },
      {
        id: "q3",
        sectionId: null,
        orderIndex: 2,
        type: "SHORT_ANSWER",
        promptHtml: "Q3",
        points: 1,
        options: [],
      },
      {
        id: "q4",
        sectionId: null,
        orderIndex: 3,
        type: "MCQ",
        promptHtml: "Q4",
        points: 1,
        options: [
          { key: "A", html: "A" },
          { key: "B", html: "B" },
        ],
      },
    ];

    const partialAnswers: Record<string, unknown> = {
      q1: "A",
      q2: { a: true, b: false }, // partial TRUE_FALSE still counts as incomplete
      q3: "   ", // whitespace-only SHORT_ANSWER still counts as unanswered
      q4: "B",
    };

    // From q2 (idx 1), skips nothing completed after it -> hits q3 (idx 2)
    expect(findNextUnansweredQuestionIndex(questions, partialAnswers, 1)).toBe(2);
    // From q3 (idx 2), wraps around q4 -> lands on partial TRUE_FALSE q2 (idx 1)
    expect(findNextUnansweredQuestionIndex(questions, partialAnswers, 2)).toBe(1);
    // From negative/unknown currentIndex, searches from index 0
    expect(findNextUnansweredQuestionIndex(questions, partialAnswers, -1)).toBe(1);

    const completeAnswers: Record<string, unknown> = {
      q1: "A",
      q2: { a: true, b: false, c: true, d: false },
      q3: "42",
      q4: "B",
    };
    expect(findNextUnansweredQuestionIndex(questions, completeAnswers, 0)).toBe(-1);
    expect(findNextUnansweredQuestionIndex([], completeAnswers, 0)).toBe(-1);

    // Keyboard shortcut safety guards
    const baseShortcut = {
      key: "a",
      highlightMode: false,
      submitModalOpen: false,
      isSubmitted: false,
      questions,
      activeQuestionId: "q1",
      optionOrder: {},
    };
    expect(resolveExamShortcut({ ...baseShortcut, isSubmitting: true })).toBeNull();
    expect(resolveExamShortcut({ ...baseShortcut, mobilePaletteOpen: true })).toBeNull();
    expect(resolveExamShortcut({ ...baseShortcut, inCasioDrawer: true })).toBeNull();
    expect(resolveExamShortcut({ ...baseShortcut, inMathPad: true })).toBeNull();
    expect(resolveExamShortcut({ ...baseShortcut, isReadOnly: true })).toBeNull();

    // SupervisionGuard Casio blur ignores blur only while window still has OS focus
    const casioIframe = {
      tagName: "IFRAME",
      getAttribute: (name: string) =>
        name === "data-casio-iframe" ? "true" : null,
    };
    expect(
      shouldIgnoreCasioBlur({
        hidden: false,
        activeElement: casioIframe,
        hasFocus: () => false,
      })
    ).toBe(false);
    expect(
      shouldIgnoreCasioBlur({
        hidden: false,
        activeElement: casioIframe,
        hasFocus: () => true,
      })
    ).toBe(true);

    // UI & bugfix source contracts
    const runnerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamRunner.tsx"),
      "utf8"
    );
    expect(runnerSrc).toContain('role="progressbar"');
    expect(runnerSrc).toContain("aria-valuemax={initialData.questions.length}");
    expect(runnerSrc).toContain("aria-valuenow={answeredCount}");
    expect(runnerSrc).toContain("bg-emerald-500");
    expect(runnerSrc).toContain("Câu chưa làm ({incompleteCount})");
    expect(runnerSrc).toContain("Đã hoàn thành 100%");
    expect(runnerSrc).toContain("min-h-11");
    expect(runnerSrc).toContain("submittedRef.current");
    expect(runnerSrc).toContain('[data-casio-drawer="true"]');
    expect(runnerSrc).toContain('[data-math-pad="true"]');

    const casioSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/CasioDrawer.tsx"),
      "utf8"
    );
    expect(casioSrc).toContain('data-casio-drawer="true"');

    const highlighterSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/exam/ExamHighlighter.tsx"),
      "utf8"
    );
    expect(highlighterSrc).toContain("border-slate-300 dark:border-slate-600");
  });

  it("composes question-bank exams cleanly (RANDOM/MANUAL), secures /api/exams/question-bank, and wires UI flows", async () => {
    const { composeFromQuestionBank } = await import(
      "@/components/exam/QuestionBankPicker"
    );
    const { GET: getQuestionBank } = await import(
      "@/app/api/exams/question-bank/route"
    );

    const pool = [
      {
        id: "q_s1",
        sourceExamId: "ex_1",
        sourceExamTitle: "Đề giữa kỳ 1",
        orderIndex: 2,
        type: "SHORT_ANSWER" as const,
        promptHtml: "Tính $2+3$",
        points: 1,
        options: null,
        correctAnswer: ["5"],
        explanationHtml: null,
      },
      {
        id: "q_m1",
        sourceExamId: "ex_1",
        sourceExamTitle: "Đề giữa kỳ 1",
        orderIndex: 0,
        type: "MCQ" as const,
        promptHtml: "Chọn A",
        points: 0.25,
        options: [
          { key: "A", html: "Đúng" },
          { key: "B", html: "Sai" },
        ],
        correctAnswer: "A",
        explanationHtml: null,
      },
      {
        id: "q_m2",
        sourceExamId: "ex_2",
        sourceExamTitle: "Đề cuối kỳ 1",
        orderIndex: 0,
        type: "MCQ" as const,
        promptHtml: "Chọn B",
        points: 0.25,
        options: [
          { key: "A", html: "1" },
          { key: "B", html: "2" },
        ],
        correctAnswer: "B",
        explanationHtml: "B = 2",
      },
      {
        id: "q_tf1",
        sourceExamId: "ex_2",
        sourceExamTitle: "Đề cuối kỳ 1",
        orderIndex: 1,
        type: "TRUE_FALSE" as const,
        promptHtml: "Mệnh đề",
        points: 1,
        options: [
          { key: "a", html: "Ý a", isTrue: true },
          { key: "b", html: "Ý b", isTrue: false },
        ],
        correctAnswer: { a: true, b: false },
        explanationHtml: null,
      },
    ];

    // 1. RANDOM mode with duplicate IDs in pool, oversized counts, and deterministic RNG
    const randomComposed = composeFromQuestionBank(
      [...pool, pool[1]],
      {
        mode: "RANDOM",
        counts: { MCQ: 99, TRUE_FALSE: 1, SHORT_ANSWER: 0 },
      },
      () => 0.4
    );
    expect(randomComposed.selectedCountByType).toEqual({
      MCQ: 2,
      TRUE_FALSE: 1,
      SHORT_ANSWER: 0,
    });
    expect(randomComposed.sections).toHaveLength(2);
    expect(randomComposed.sections.map((s) => s.title)).toEqual([
      "Phần I. Trắc nghiệm nhiều phương án lựa chọn",
      "Phần II. Trắc nghiệm Đúng/Sai",
    ]);
    expect(randomComposed.sections.every((s) => s.keepTogether === false)).toBe(true);
    expect(randomComposed.questions).toHaveLength(3);
    expect(randomComposed.questions.map((q) => q.type)).toEqual([
      "MCQ",
      "MCQ",
      "TRUE_FALSE",
    ]);
    expect(randomComposed.questions.map((q) => q.orderIndex)).toEqual([0, 1, 2]);
    expect(randomComposed.questions[0].sectionTempId).toBe(
      randomComposed.sections[0].tempId
    );
    expect(randomComposed.questions[2].sectionTempId).toBe(
      randomComposed.sections[1].tempId
    );
    // Cloned options never mutate source pool
    (randomComposed.questions[0].options as Array<{ html: string }>)[0].html = "MUTATED";
    expect(pool[1].options?.[0]).not.toMatchObject({ html: "MUTATED" });
    expect(pool[2].options?.[0]).not.toMatchObject({ html: "MUTATED" });

    // 2. MANUAL mode groups selected questions cleanly: MCQ -> TRUE_FALSE -> SHORT_ANSWER
    const manualComposed = composeFromQuestionBank(pool, {
      mode: "MANUAL",
      selectedIds: ["q_s1", "q_m2"],
    });
    expect(manualComposed.selectedCountByType).toEqual({
      MCQ: 1,
      TRUE_FALSE: 0,
      SHORT_ANSWER: 1,
    });
    expect(manualComposed.sections.map((s) => s.title)).toEqual([
      "Phần I. Trắc nghiệm nhiều phương án lựa chọn",
      "Phần III. Trả lời ngắn",
    ]);
    expect(manualComposed.questions.map((q) => q.type)).toEqual([
      "MCQ",
      "SHORT_ANSWER",
    ]);

    // 3. API auth & ownership filtering
    mockCookieStore.clear();
    const unauthRes = await getQuestionBank(
      new Request("http://localhost/api/exams/question-bank")
    );
    expect(unauthRes.status).toBe(401);

    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({
        userId: "stu_1",
        role: "STUDENT",
        fullName: "Học sinh",
      })
    );
    const studentRes = await getQuestionBank(
      new Request("http://localhost/api/exams/question-bank")
    );
    expect(studentRes.status).toBe(403);

    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({
        userId: "teacher_1",
        role: "TEACHER",
        fullName: "Thầy Nam",
      })
    );
    mockPrisma.exam.findMany.mockResolvedValueOnce([
      {
        id: "ex_owned",
        title: "Đề Toán 12",
        createdAt: new Date("2026-12-01T00:00:00Z"),
        questions: [
          { type: "MCQ" },
          { type: "MCQ" },
          { type: "TRUE_FALSE" },
        ],
      },
    ]);
    const listOnlyRes = await getQuestionBank(
      new Request("http://localhost/api/exams/question-bank")
    );
    expect(listOnlyRes.status).toBe(200);
    const listOnlyJson = await listOnlyRes.json();
    expect(listOnlyJson.exams).toEqual([
      {
        id: "ex_owned",
        title: "Đề Toán 12",
        createdAt: "2026-12-01T00:00:00.000Z",
        counts: { MCQ: 2, TRUE_FALSE: 1, SHORT_ANSWER: 0, total: 3 },
      },
    ]);
    expect(listOnlyJson.questions).toEqual([]);

    // Requests with mixed owned + unowned examIds only fetch owned IDs
    mockPrisma.exam.findMany.mockResolvedValueOnce([
      {
        id: "ex_owned",
        title: "Đề Toán 12",
        createdAt: new Date("2026-12-01T00:00:00Z"),
        questions: [{ type: "MCQ" }],
      },
    ]);
    mockPrisma.examQuestion.findMany.mockResolvedValueOnce([
      {
        id: "q_owned_1",
        examId: "ex_owned",
        orderIndex: 0,
        type: "MCQ",
        promptHtml: "Câu 1",
        points: 1,
        options: [{ key: "A", html: "A" }],
        correctAnswer: "A",
        explanationHtml: null,
      },
    ]);
    const withIdsRes = await getQuestionBank(
      new Request("http://localhost/api/exams/question-bank?examIds=ex_owned,ex_other")
    );
    expect(withIdsRes.status).toBe(200);
    expect(mockPrisma.examQuestion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          examId: { in: ["ex_owned"] },
        }),
      })
    );
    const withIdsJson = await withIdsRes.json();
    expect(withIdsJson.questions).toHaveLength(1);
    expect(withIdsJson.questions[0].sourceExamTitle).toBe("Đề Toán 12");

    // 4. UI wiring contracts
    const examsListSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(teacher)/teacher/exams/page.tsx"),
      "utf8"
    );
    expect(examsListSrc).toContain('/teacher/exams/new?flow=bank');
    expect(examsListSrc).toContain("Ghép từ đề cũ");

    const examsNewSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(teacher)/teacher/exams/new/page.tsx"),
      "utf8"
    );
    expect(examsNewSrc).toContain("QUESTION_BANK");
    expect(examsNewSrc).toContain("<QuestionBankPicker");
    expect(examsNewSrc).toContain('params.get("flow") === "bank"');
    expect(examsNewSrc).toContain("Ghép từ đề cũ");
  });
});
