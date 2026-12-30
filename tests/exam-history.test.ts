import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookieStore, mockPrisma } = vi.hoisted(() => {
  const cookieStore = new Map<string, string>();
  const prismaObj = {
    exam: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    examAttempt: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    homeworkSubmission: {
      findMany: vi.fn(),
    },
    classRosterEntry: {
      findMany: vi.fn(),
    },
    homework: {
      findMany: vi.fn(),
    },
  };
  return {
    mockCookieStore: cookieStore,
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

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

import {
  GUEST_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signGuestToken,
  signSessionToken,
} from "@/lib/auth";
import { canStudentViewScore, filterAttemptResultForViewer } from "@/lib/exam-visibility";
import { GET as getAttemptDetail } from "@/app/api/attempts/[id]/route";
import { GET as getStudentDashboard } from "@/app/api/student/dashboard/route";
import { GET as getStudentHistory } from "@/app/api/student/history/route";
import { GET as getExamLobby } from "@/app/api/thi/[slug]/route";
import { GET as getLeaderboard } from "@/app/api/thi/[slug]/leaderboard/route";

const sampleQuestions = [
  {
    id: "q1",
    sectionId: null,
    orderIndex: 1,
    type: "MCQ",
    promptHtml: "<p>Tính $1+1$</p>",
    points: 4,
    options: [
      { key: "A", html: "$1$" },
      { key: "B", html: "$2$" },
      { key: "C", html: "$3$" },
    ],
    correctAnswer: "B",
    explanationHtml: "<p>$1+1=2$</p>",
  },
  {
    id: "q2",
    sectionId: null,
    orderIndex: 2,
    type: "TRUE_FALSE",
    promptHtml: "<p>Xét các mệnh đề</p>",
    points: 4,
    options: [
      { key: "a", html: "$2$ là số chẵn", isTrue: true },
      { key: "b", html: "$3$ là số chẵn", isTrue: false },
    ],
    correctAnswer: { a: true, b: false },
    explanationHtml: "<p>Giải thích Đúng/Sai</p>",
  },
  {
    id: "q3",
    sectionId: null,
    orderIndex: 3,
    type: "SHORT_ANSWER",
    promptHtml: "<p>Viết $-5/4$ dưới dạng thập phân</p>",
    points: 2,
    options: null,
    correctAnswer: ["-1,25", "-5/4"],
    explanationHtml: "<p>$-5/4 = -1{,}25$</p>",
  },
];

describe("GET /api/attempts/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore.clear();
  });

  it("returns 401 when unauthenticated and no guest cookie is present", async () => {
    const res = await getAttemptDetail(new Request("http://localhost/api/attempts/att-1"), {
      params: Promise.resolve({ id: "att-1" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 404 when attempt does not exist", async () => {
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "HS A" })
    );
    mockPrisma.examAttempt.findUnique.mockResolvedValue(null);

    const res = await getAttemptDetail(new Request("http://localhost/api/attempts/missing"), {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(res.status).toBe(404);
  });

  it("returns 403 when viewer does not own the attempt (wrong student or wrong guest)", async () => {
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-other", role: "STUDENT", fullName: "HS Khác" })
    );
    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-1",
      studentId: "stu-1",
      guestToken: "guest-1",
      status: "GRADED",
      expiresAt: new Date(Date.now() - 60_000),
      exam: { questions: sampleQuestions },
      answers: [],
    });

    const wrongStudentRes = await getAttemptDetail(
      new Request("http://localhost/api/attempts/att-1"),
      { params: Promise.resolve({ id: "att-1" }) }
    );
    expect(wrongStudentRes.status).toBe(403);

    mockCookieStore.clear();
    mockCookieStore.set(GUEST_COOKIE_NAME, await signGuestToken("guest-other"));
    const wrongGuestRes = await getAttemptDetail(
      new Request("http://localhost/api/attempts/att-1"),
      { params: Promise.resolve({ id: "att-1" }) }
    );
    expect(wrongGuestRes.status).toBe(403);
  });

  it("rejects active IN_PROGRESS attempts and masks secrets for expired IN_PROGRESS attempts", async () => {
    mockCookieStore.set(GUEST_COOKIE_NAME, await signGuestToken("guest-1"));

    // Active IN_PROGRESS -> 403
    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-active",
      studentId: null,
      guestToken: "guest-1",
      examCode: "101",
      attemptNumber: 1,
      status: "IN_PROGRESS",
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
      submittedAt: null,
      exam: {
        id: "ex-1",
        slug: "de-1",
        title: "Đề 1",
        mode: "PARSED",
        totalPoints: 10,
        closeAt: null,
        showScoreMode: "AFTER_SUBMIT",
        showAnswerMode: "AFTER_SUBMIT",
        minScoreToViewAnswer: null,
        hideWrongAnswers: false,
        scoringConfig: null,
        questions: sampleQuestions,
      },
      answers: [],
    });

    const activeRes = await getAttemptDetail(
      new Request("http://localhost/api/attempts/att-active"),
      { params: Promise.resolve({ id: "att-active" }) }
    );
    expect(activeRes.status).toBe(403);

    // Expired IN_PROGRESS -> allowed to open review modal, but score & answers remain hidden
    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-expired",
      studentId: null,
      guestToken: "guest-1",
      examCode: "101",
      attemptNumber: 1,
      status: "IN_PROGRESS",
      startedAt: new Date(Date.now() - 3_600_000),
      expiresAt: new Date(Date.now() - 60_000),
      submittedAt: null,
      questionOrder: ["q1", "q2", "q3"],
      optionOrder: {},
      flaggedQuestionIds: [],
      autoScore: null,
      manualScore: null,
      totalScore: null,
      violationCount: 0,
      exam: {
        id: "ex-1",
        slug: "de-1",
        title: "Đề 1",
        mode: "PARSED",
        totalPoints: 10,
        closeAt: null,
        showScoreMode: "AFTER_SUBMIT",
        showAnswerMode: "AFTER_SUBMIT",
        minScoreToViewAnswer: null,
        hideWrongAnswers: false,
        scoringConfig: null,
        questions: sampleQuestions,
      },
      answers: [{ questionId: "q1", answerData: "B" }],
    });

    const expiredRes = await getAttemptDetail(
      new Request("http://localhost/api/attempts/att-expired"),
      { params: Promise.resolve({ id: "att-expired" }) }
    );
    expect(expiredRes.status).toBe(200);
    const expiredJson = (await expiredRes.json()) as {
      result: {
        canViewScore: boolean;
        canViewAnswers: boolean;
        questions: Array<{ correctAnswer?: unknown; explanationHtml?: unknown; options?: unknown }>;
      };
    };
    expect(expiredJson.result.canViewScore).toBe(false);
    expect(expiredJson.result.canViewAnswers).toBe(false);
    for (const q of expiredJson.result.questions) {
      expect(q.correctAnswer).toBeUndefined();
      expect(q.explanationHtml).toBeUndefined();
    }
    const tfOpts = expiredJson.result.questions[1].options as Array<Record<string, unknown>>;
    expect("isTrue" in tfOpts[0]).toBe(false);
  });

  it("applies questionOrder, MCQ optionOrder, and visibility rules for owning student/guest", async () => {
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "HS A" })
    );

    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-graded",
      studentId: "stu-1",
      guestToken: null,
      examCode: "305",
      attemptNumber: 2,
      status: "GRADED",
      startedAt: new Date("2026-12-17T08:00:00Z"),
      expiresAt: new Date("2026-12-17T08:45:00Z"),
      submittedAt: new Date("2026-12-17T08:25:00Z"),
      questionOrder: ["q3", "q1", "q2"],
      optionOrder: { q1: ["C", "B", "A"] },
      flaggedQuestionIds: [],
      autoScore: 8,
      manualScore: 0,
      totalScore: 8,
      violationCount: 1,
      exam: {
        id: "ex-1",
        slug: "toan-12",
        title: "Toán 12",
        mode: "PARSED",
        totalPoints: 10,
        closeAt: null,
        showScoreMode: "AFTER_SUBMIT",
        showAnswerMode: "AFTER_SUBMIT",
        minScoreToViewAnswer: null,
        hideWrongAnswers: false,
        scoringConfig: { targetScale: 10 },
        questions: sampleQuestions,
      },
      answers: [
        { questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 4, teacherFeedback: null },
        { questionId: "q2", answerData: { a: true, b: true }, isCorrect: false, pointsEarned: 2, teacherFeedback: null },
        { questionId: "q3", answerData: "-1,25", isCorrect: true, pointsEarned: 2, teacherFeedback: null },
      ],
    });

    const res = await getAttemptDetail(new Request("http://localhost/api/attempts/att-graded"), {
      params: Promise.resolve({ id: "att-graded" }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      exam: { slug: string; targetScale: number | null };
      result: {
        totalScore: number | null;
        canViewScore: boolean;
        canViewAnswers: boolean;
        questions: Array<{ id: string; options: Array<{ key: string }> | null }>;
      };
    };

    expect(json.exam.slug).toBe("toan-12");
    expect(json.exam.targetScale).toBe(10);
    expect(json.result.canViewScore).toBe(true);
    expect(json.result.canViewAnswers).toBe(true);
    expect(json.result.totalScore).toBe(8);
    expect(json.result.questions.map((q) => q.id)).toEqual(["q3", "q1", "q2"]);
    expect(json.result.questions[1].options?.map((o) => o.key)).toEqual(["C", "B", "A"]);
  });

  it("enforces hideWrongAnswers and AFTER_CLOSE visibility in GET /api/attempts/[id]", async () => {
    mockCookieStore.set(GUEST_COOKIE_NAME, await signGuestToken("guest-1"));
    const futureClose = new Date(Date.now() + 3_600_000);

    mockPrisma.examAttempt.findUnique.mockResolvedValue({
      id: "att-hidden",
      studentId: null,
      guestToken: "guest-1",
      examCode: "101",
      attemptNumber: 1,
      status: "GRADED",
      startedAt: new Date(),
      expiresAt: new Date(),
      submittedAt: new Date(),
      questionOrder: null,
      optionOrder: null,
      flaggedQuestionIds: [],
      autoScore: 4,
      manualScore: 0,
      totalScore: 4,
      violationCount: 0,
      exam: {
        id: "ex-2",
        slug: "de-an",
        title: "Đề ẩn",
        mode: "PARSED",
        totalPoints: 10,
        closeAt: futureClose,
        showScoreMode: "AFTER_CLOSE",
        showAnswerMode: "AFTER_CLOSE",
        minScoreToViewAnswer: null,
        hideWrongAnswers: true,
        scoringConfig: null,
        questions: sampleQuestions,
      },
      answers: [
        { questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 4 },
        { questionId: "q2", answerData: { a: false }, isCorrect: false, pointsEarned: 0 },
        { questionId: "q3", answerData: "99", isCorrect: false, pointsEarned: 0 },
      ],
    });

    const res = await getAttemptDetail(new Request("http://localhost/api/attempts/att-hidden"), {
      params: Promise.resolve({ id: "att-hidden" }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      result: {
        canViewScore: boolean;
        canViewAnswers: boolean;
        totalScore: number | null;
        hiddenWrongCount: number;
        questions: Array<{ id: string; correctAnswer?: unknown }>;
      };
    };
    expect(json.result.canViewScore).toBe(false);
    expect(json.result.canViewAnswers).toBe(false);
    expect(json.result.totalScore).toBeNull();
    expect(json.result.hiddenWrongCount).toBe(2);
    expect(json.result.questions).toHaveLength(1);
    expect(json.result.questions[0].correctAnswer).toBeUndefined();
  });
});

describe("GET /api/student/history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore.clear();
  });

  it("requires STUDENT session (401 if unauthenticated, 403 for TEACHER)", async () => {
    const noAuth = await getStudentHistory();
    expect(noAuth.status).toBe(401);

    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "tea-1", role: "TEACHER", fullName: "Cô Lan" })
    );
    const teacherRes = await getStudentHistory();
    expect(teacherRes.status).toBe(403);
  });

  it("returns bound-class and direct-link exam attempts + homework submissions, newest first, with visibility masking", async () => {
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "Nguyễn Văn An" })
    );

    const futureClose = new Date(Date.now() + 3_600_000);
    mockPrisma.examAttempt.findMany.mockResolvedValue([
      {
        id: "att-old-direct",
        examCode: "101",
        attemptNumber: 1,
        status: "GRADED",
        startedAt: new Date("2026-12-16T08:00:00Z"),
        expiresAt: new Date("2026-12-16T08:45:00Z"),
        submittedAt: new Date("2026-12-16T08:30:00Z"),
        autoScore: 9,
        manualScore: 0,
        totalScore: 9,
        violationCount: 0,
        rosterEntry: null,
        exam: {
          id: "ex-direct",
          slug: "de-tu-do",
          title: "Đề tự do",
          mode: "PARSED",
          totalPoints: 10,
          closeAt: null,
          showScoreMode: "AFTER_SUBMIT",
          showAnswerMode: "AFTER_SUBMIT",
          minScoreToViewAnswer: null,
          hideWrongAnswers: false,
          scoringConfig: null,
          classes: [],
        },
      },
      {
        id: "att-new-class",
        examCode: "204",
        attemptNumber: 1,
        status: "GRADED",
        startedAt: new Date("2026-12-17T08:00:00Z"),
        expiresAt: new Date("2026-12-17T08:45:00Z"),
        submittedAt: new Date("2026-12-17T08:40:00Z"),
        autoScore: 7,
        manualScore: 0,
        totalScore: 7,
        violationCount: 1,
        rosterEntry: { id: "re-1", classroom: { id: "cls-1", name: "12A1" } },
        exam: {
          id: "ex-class",
          slug: "kiem-tra-12a1",
          title: "Kiểm tra 12A1",
          mode: "PARSED",
          totalPoints: 10,
          closeAt: futureClose,
          showScoreMode: "AFTER_CLOSE",
          showAnswerMode: "AFTER_CLOSE",
          minScoreToViewAnswer: null,
          hideWrongAnswers: false,
          scoringConfig: null,
          classes: [{ classroom: { id: "cls-1", name: "12A1" } }],
        },
      },
    ]);

    mockPrisma.homeworkSubmission.findMany.mockResolvedValue([
      {
        id: "sub-1",
        status: "GRADED",
        isLate: false,
        resubmitRequested: false,
        submittedAt: new Date("2026-12-17T09:00:00Z"),
        gradedAt: new Date("2026-12-17T10:00:00Z"),
        score: 9.5,
        teacherComment: "Làm tốt",
        rosterEntry: { id: "re-1", classroom: { id: "cls-1", name: "12A1" } },
        homework: {
          id: "hw-1",
          slug: "bt-1",
          title: "Bài tập Chương 1",
          deadline: null,
          maxScore: 10,
          classes: [{ classroom: { id: "cls-1", name: "12A1" } }],
        },
        _count: { files: 2 },
      },
    ]);

    const res = await getStudentHistory();
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      examAttempts: Array<{
        id: string;
        className: string | null;
        canViewScore: boolean;
        totalScore: number | null;
        scoreHiddenReason: string | null;
      }>;
      homeworkSubmissions: Array<{
        id: string;
        score: number | null;
        fileCount: number;
        className: string | null;
      }>;
    };

    // Query filters out active IN_PROGRESS attempts
    expect(mockPrisma.examAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          studentId: "stu-1",
          OR: expect.arrayContaining([
            { status: { not: "IN_PROGRESS" } },
            { expiresAt: { lte: expect.any(Date) } },
          ]),
        }),
      })
    );

    // Ordered newest first
    expect(json.examAttempts.map((a) => a.id)).toEqual(["att-new-class", "att-old-direct"]);

    // Bound-class exam has AFTER_CLOSE hidden score
    expect(json.examAttempts[0].className).toBe("12A1");
    expect(json.examAttempts[0].canViewScore).toBe(false);
    expect(json.examAttempts[0].totalScore).toBeNull();
    expect(json.examAttempts[0].scoreHiddenReason).toBeTruthy();

    // Direct-link exam has className=null and visible score
    expect(json.examAttempts[1].className).toBeNull();
    expect(json.examAttempts[1].canViewScore).toBe(true);
    expect(json.examAttempts[1].totalScore).toBe(9);

    // Homework submission
    expect(json.homeworkSubmissions).toHaveLength(1);
    expect(json.homeworkSubmissions[0].score).toBe(9.5);
    expect(json.homeworkSubmissions[0].fileCount).toBe(2);
    expect(json.homeworkSubmissions[0].className).toBe("12A1");
  });
});

describe("GET /api/thi/[slug] finishedAttempts enrichment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore.clear();
  });

  it("hides finishedAttempts for unauthenticated guests and returns sorted finishedAttempts only when logged in", async () => {
    mockCookieStore.set(GUEST_COOKIE_NAME, await signGuestToken("guest-1"));

    mockPrisma.exam.findUnique.mockResolvedValue({
      id: "ex-1",
      slug: "de-mau-toan-12",
      title: "Đề mẫu Toán 12",
      description: null,
      mode: "PARSED",
      durationMinutes: 45,
      maxAttempts: 0,
      openAt: null,
      closeAt: null,
      requireLogin: false,
      passwordHash: null,
      enableSupervision: false,
      blockCopyPaste: false,
      requireWebcam: false,
      totalPoints: 10,
      showScoreMode: "NEVER",
      showAnswerMode: "NEVER",
      minScoreToViewAnswer: null,
      hideWrongAnswers: false,
      isPublished: true,
      teacher: { fullName: "Cô Giáo" },
      classes: [],
    });

    mockPrisma.examAttempt.findMany.mockResolvedValue([
      {
        id: "att-1",
        examCode: "101",
        attemptNumber: 1,
        status: "GRADED",
        startedAt: new Date("2026-12-17T07:00:00Z"),
        expiresAt: new Date("2026-12-17T07:45:00Z"),
        submittedAt: new Date("2026-12-17T07:20:00Z"),
        autoScore: 8,
        manualScore: 0,
        totalScore: 8,
        violationCount: 0,
      },
      {
        id: "att-2",
        examCode: "102",
        attemptNumber: 2,
        status: "GRADED",
        startedAt: new Date("2026-12-17T08:00:00Z"),
        expiresAt: new Date("2026-12-17T08:45:00Z"),
        submittedAt: new Date("2026-12-17T08:30:00Z"),
        autoScore: 10,
        manualScore: 0,
        totalScore: 10,
        violationCount: 0,
      },
      {
        id: "att-active",
        examCode: "103",
        attemptNumber: 3,
        status: "IN_PROGRESS",
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 600_000),
        submittedAt: null,
        autoScore: null,
        manualScore: null,
        totalScore: null,
        violationCount: 0,
      },
    ]);

    // Unauthenticated guest -> can still resume activeAttempt, but finishedAttempts is hidden ([])
    const guestRes = await getExamLobby(new Request("http://localhost/api/thi/de-mau-toan-12"), {
      params: Promise.resolve({ slug: "de-mau-toan-12" }),
    });
    expect(guestRes.status).toBe(200);
    const guestJson = (await guestRes.json()) as {
      activeAttempt: { id: string } | null;
      attemptsUsed: number;
      finishedAttempts: unknown[];
    };
    expect(guestJson.attemptsUsed).toBe(3);
    expect(guestJson.activeAttempt?.id).toBe("att-active");
    expect(guestJson.finishedAttempts).toEqual([]);

    // Logged-in student -> sees sorted enriched finishedAttempts
    mockCookieStore.clear();
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "HS A" })
    );

    const res = await getExamLobby(new Request("http://localhost/api/thi/de-mau-toan-12"), {
      params: Promise.resolve({ slug: "de-mau-toan-12" }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      activeAttempt: { id: string } | null;
      attemptsUsed: number;
      finishedAttempts: Array<{
        id: string;
        attemptNumber: number;
        canViewScore: boolean;
        totalScore: number | null;
        maxPoints: number;
        scoreHiddenReason: string | null;
      }>;
    };

    expect(json.attemptsUsed).toBe(3);
    expect(json.activeAttempt?.id).toBe("att-active");
    expect(json.finishedAttempts.map((a) => a.id)).toEqual(["att-2", "att-1"]);
    expect(json.finishedAttempts[0].canViewScore).toBe(false);
    expect(json.finishedAttempts[0].totalScore).toBeNull();
    expect(json.finishedAttempts[0].maxPoints).toBe(10);
    expect(json.finishedAttempts[0].scoreHiddenReason).toBeTruthy();
  });
});

describe("Planfix 06, 08, 32 regression tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore.clear();
  });

  it("06: AFTER_CLOSE with closeAt=null stays hidden across canStudentViewScore, dashboard, and detail", async () => {
    const now = new Date("2026-12-30T10:00:00Z");
    expect(canStudentViewScore({ showScoreMode: "AFTER_CLOSE", closeAt: null }, now).canViewScore).toBe(false);

    const detail = filterAttemptResultForViewer(
      {
        showScoreMode: "AFTER_CLOSE",
        showAnswerMode: "AFTER_CLOSE",
        closeAt: null,
        totalPoints: 10,
        questions: sampleQuestions,
      },
      {
        id: "att-null-close",
        status: "GRADED",
        totalScore: 8,
        submittedAt: now,
        answers: [{ questionId: "q1", answerData: "B", isCorrect: true, pointsEarned: 4 }],
      },
      now
    );
    expect(detail.canViewScore).toBe(false);
    expect(detail.totalScore).toBeNull();

    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-1", role: "STUDENT", fullName: "HS A" })
    );
    mockPrisma.classRosterEntry.findMany.mockResolvedValueOnce([
      {
        id: "re-1",
        classId: "cls-1",
        fullName: "HS A",
        classroom: { id: "cls-1", name: "12A1", grade: "12", academicYear: "2026", classCode: "ABC123", teacher: { id: "t1", fullName: "Cô Lan" } },
      },
    ]);
    mockPrisma.homework.findMany.mockResolvedValueOnce([]);
    mockPrisma.exam.findMany.mockResolvedValueOnce([
      {
        id: "ex-null-close",
        slug: "de-no-close",
        title: "Đề chưa đặt giờ đóng",
        durationMinutes: 45,
        totalPoints: 10,
        openAt: null,
        closeAt: null,
        showScoreMode: "AFTER_CLOSE",
        classes: [{ classroom: { id: "cls-1", name: "12A1" } }],
        attempts: [
          {
            id: "att-null-close",
            status: "GRADED",
            attemptNumber: 1,
            totalScore: 8,
            startedAt: now,
            submittedAt: now,
          },
        ],
      },
    ]);

    const dashRes = await getStudentDashboard();
    expect(dashRes.status).toBe(200);
    const dashJson = (await dashRes.json()) as { exams: Array<{ totalScore: number | null }> };
    expect(dashJson.exams[0].totalScore).toBeNull();
  });

  it("08: leaderboard ranks all 251 participants before slicing top 50, returning rank 251 for last participant", async () => {
    mockCookieStore.set(
      SESSION_COOKIE_NAME,
      await signSessionToken({ userId: "stu-251", role: "STUDENT", fullName: "Thí sinh 251" })
    );

    mockPrisma.exam.findUnique.mockResolvedValueOnce({
      id: "ex-251",
      isPublished: true,
      requireLogin: false,
      showScoreMode: "AFTER_SUBMIT",
      closeAt: null,
      totalPoints: 10,
      teacherId: "tea-1",
    });

    const baseMs = new Date("2026-12-30T08:00:00Z").getTime();
    const all251 = Array.from({ length: 251 }, (_, i) => ({
      id: `att-${i + 1}`,
      studentId: `stu-${i + 1}`,
      rosterEntryId: null,
      guestToken: null,
      guestName: null,
      examCode: "101",
      attemptNumber: 1,
      status: "GRADED",
      startedAt: new Date(baseMs),
      submittedAt: new Date(baseMs + (i + 10) * 1000),
      autoScore: i === 250 ? 1 : 9 - i * 0.01,
      totalScore: i === 250 ? 1 : Math.round((9 - i * 0.01) * 100) / 100,
      student: { fullName: `Thí sinh ${i + 1}` },
      rosterEntry: null,
    }));

    mockPrisma.examAttempt.findMany.mockResolvedValueOnce(all251);

    const res = await getLeaderboard(new Request("http://localhost/api/thi/de-251/leaderboard"), {
      params: Promise.resolve({ slug: "de-251" }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      totalParticipants: number;
      entries: Array<{ rank: number }>;
      currentUserEntry: { rank: number; score: number } | null;
    };
    expect(json.totalParticipants).toBe(251);
    expect(json.entries).toHaveLength(50);
    expect(json.currentUserEntry?.rank).toBe(251);
    expect(json.currentUserEntry?.score).toBe(1);
    expect(mockPrisma.examAttempt.findMany).toHaveBeenCalledWith(
      expect.not.objectContaining({ take: 250 })
    );
  });

  it("32: preserves original 1-based attempt displayIndex on VisibleQuestionResult when hideWrongAnswers is enabled", () => {
    const questions10 = Array.from({ length: 10 }, (_, idx) => ({
      id: `q${idx + 1}`,
      sectionId: null,
      orderIndex: idx,
      type: "MCQ",
      promptHtml: `<p>Câu gốc ${idx + 1}</p>`,
      points: 1,
      options: [
        { key: "A", html: "1" },
        { key: "B", html: "2" },
      ],
      correctAnswer: "B",
      explanationHtml: null,
    }));

    const result = filterAttemptResultForViewer(
      {
        showScoreMode: "AFTER_SUBMIT",
        showAnswerMode: "AFTER_SUBMIT",
        hideWrongAnswers: true,
        totalPoints: 10,
        questions: questions10,
      },
      {
        id: "att-hide-wrong",
        status: "GRADED",
        totalScore: 1,
        submittedAt: new Date(),
        // Reverse order in student's attempt: q10 is 1st, q5 is 6th!
        questionOrder: ["q10", "q9", "q8", "q7", "q6", "q5", "q4", "q3", "q2", "q1"],
        answers: [{ questionId: "q5", answerData: "B", isCorrect: true, pointsEarned: 1 }],
      }
    );

    expect(result.hiddenWrongCount).toBe(9);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].id).toBe("q5");
    expect(result.questions[0].displayIndex).toBe(6);
  });
});
