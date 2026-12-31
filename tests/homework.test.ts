import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCookieStore = new Map<string, string>();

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

const mockPrisma = {
  homework: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  homeworkClass: {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
  homeworkAttachment: {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
  homeworkSubmission: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  submissionFile: {
    deleteMany: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  classroom: {
    findMany: vi.fn(),
  },
  classRosterEntry: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    updateMany: vi.fn(),
  },
  folder: {
    findFirst: vi.fn(),
  },
  $transaction: vi.fn(async (fnOrOps: unknown) => {
    if (typeof fnOrOps === "function") {
      return (fnOrOps as (tx: typeof mockPrisma) => Promise<unknown>)(mockPrisma);
    }
    if (Array.isArray(fnOrOps)) {
      return Promise.all(fnOrOps);
    }
    return null;
  }),
};

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

import {
  GUEST_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signGuestToken,
  signSessionToken,
} from "@/lib/auth";
import {
  type AnnotationItem,
  canSubmitHomework,
  getVietnameseSubmissionStatus,
  normalizeAnnotations,
  normalizeRotationDeg,
  suggestHomeworkScore,
} from "@/lib/homework-grading";

describe("homework-grading domain logic", () => {
  it("enforces deadline, allowLateSubmission, and resubmitRequested in canSubmitHomework", () => {
    const deadline = new Date("2026-12-20T12:00:00Z");
    const before = new Date("2026-12-20T10:00:00Z");
    const after = new Date("2026-12-20T14:00:00Z");

    // Before deadline -> allowed, not late
    expect(
      canSubmitHomework({ deadline, allowLateSubmission: false }, null, before)
    ).toEqual({ allowed: true, isLate: false });

    // Past deadline, allowLateSubmission = false, no resubmit -> blocked
    expect(
      canSubmitHomework(
        { deadline, allowLateSubmission: false },
        { resubmitRequested: false },
        after
      )
    ).toEqual({ allowed: false, isLate: true });

    // Past deadline, allowLateSubmission = false, resubmitRequested = true -> allowed!
    expect(
      canSubmitHomework(
        { deadline, allowLateSubmission: false },
        { resubmitRequested: true },
        after
      )
    ).toEqual({ allowed: true, isLate: true });

    // Past deadline, allowLateSubmission = true -> allowed & marked late
    expect(
      canSubmitHomework({ deadline, allowLateSubmission: true }, null, after)
    ).toEqual({ allowed: true, isLate: true });

    // No deadline -> always allowed and not late
    expect(
      canSubmitHomework({ deadline: null, allowLateSubmission: false }, null, after)
    ).toEqual({ allowed: true, isLate: false });
  });

  it("computes suggestHomeworkScore from CHECK and CROSS tally rounded to 2 decimals", () => {
    const empty: AnnotationItem[] = [
      {
        id: "p1",
        type: "PATH",
        page: 1,
        x: 0.1,
        y: 0.2,
        points: [
          { x: 0.1, y: 0.2 },
          { x: 0.3, y: 0.4 },
        ],
      },
      {
        id: "t1",
        type: "TEXT",
        page: 1,
        x: 0.5,
        y: 0.5,
        text: "Cần trình bày rõ hơn",
      },
    ];
    expect(suggestHomeworkScore(empty, 10)).toBeNull();

    const marks: AnnotationItem[] = [
      { id: "c1", type: "CHECK", page: 1, x: 0.2, y: 0.3 },
      { id: "c2", type: "CHECK", page: 1, x: 0.4, y: 0.5 },
      { id: "x1", type: "CROSS", page: 1, x: 0.6, y: 0.7 },
    ];
    // 2 / 3 * 10 = 6.67
    expect(suggestHomeworkScore(marks, 10)).toBe(6.67);

    // 3 / 4 * 8 = 6
    expect(
      suggestHomeworkScore(
        [...marks, { id: "c3", type: "CHECK", page: 2, x: 0.5, y: 0.2 }],
        8
      )
    ).toBe(6);
  });

  it("clamps normalized [0..1] annotation coordinates and normalizes 90-deg rotations", () => {
    const normalized = normalizeAnnotations([
      { id: "a1", type: "CHECK", page: 1, x: 1.4, y: -0.2 },
      {
        id: "a2",
        type: "PATH",
        page: 2,
        x: 0.2,
        y: 0.3,
        points: [
          { x: -0.5, y: 0.5 },
          { x: 0.8, y: 1.9 },
        ],
        color: "#dc2626",
      },
      { id: "bad", type: "INVALID", x: 0.5, y: 0.5 },
    ]);

    expect(normalized).toHaveLength(2);
    expect(normalized[0]).toMatchObject({
      id: "a1",
      type: "CHECK",
      page: 1,
      x: 1,
      y: 0,
    });
    expect(normalized[1]).toMatchObject({
      id: "a2",
      type: "PATH",
      page: 2,
      points: [
        { x: 0, y: 0.5 },
        { x: 0.8, y: 1 },
      ],
    });

    expect(normalizeRotationDeg(0)).toBe(0);
    expect(normalizeRotationDeg(90)).toBe(90);
    expect(normalizeRotationDeg(270)).toBe(270);
    expect(normalizeRotationDeg(360)).toBe(0);
    expect(normalizeRotationDeg(-90)).toBe(270);
  });

  it("maps submission states to Azota Vietnamese status labels", () => {
    expect(getVietnameseSubmissionStatus(null)).toBe("Chưa nộp");
    expect(
      getVietnameseSubmissionStatus({
        status: "SUBMITTED",
        isLate: false,
        resubmitRequested: false,
      })
    ).toBe("Đã nộp");
    expect(
      getVietnameseSubmissionStatus({
        status: "LATE",
        isLate: true,
        resubmitRequested: false,
      })
    ).toBe("Nộp muộn");
    expect(
      getVietnameseSubmissionStatus({
        status: "GRADED",
        isLate: false,
        resubmitRequested: false,
      })
    ).toBe("Đã chấm");
    expect(
      getVietnameseSubmissionStatus({
        status: "RESUBMIT_REQUESTED",
        isLate: false,
        resubmitRequested: true,
      })
    ).toBe("Yêu cầu nộp lại");
  });
});

describe("Homework submission & grading API routes", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "test-secret-at-least-32-bytes-long-123456";
    mockCookieStore.clear();
    vi.clearAllMocks();
  });

  it("blocks guest submission with 401 when requireLogin is true, and allows guest with signed cookie when requireLogin is false", async () => {
    const { POST } = await import("@/app/api/bt/[slug]/submit/route");

    // Case 1: requireLogin = true -> 401 for unauthenticated user
    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_login_only",
      slug: "bt-toan-1",
      requireLogin: true,
      deadline: null,
      allowLateSubmission: false,
      classes: [],
    });

    const unauthRes = await POST(
      new Request("http://localhost/api/bt/bt-toan-1/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestName: "Nguyễn Văn A",
          files: [
            {
              fileName: "bai-lam.png",
              mimeType: "image/png",
              sizeBytes: 12000,
              storageKey: "submissions/123-bai-lam.png",
              sourceType: "CAMERA",
            },
          ],
        }),
      }),
      { params: Promise.resolve({ slug: "bt-toan-1" }) }
    );
    expect(unauthRes.status).toBe(401);

    // Case 2: requireLogin = false -> 201 for guest and sets azota_guest cookie
    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_guest_ok",
      slug: "bt-open-2",
      requireLogin: false,
      deadline: null,
      allowLateSubmission: false,
      classes: [],
    });
    mockPrisma.homeworkSubmission.findFirst.mockResolvedValueOnce(null);
    mockPrisma.homeworkSubmission.create.mockImplementationOnce(async ({ data }) => ({
      id: "sub_guest_1",
      ...data,
      files: data.files?.create ?? [],
    }));

    const guestRes = await POST(
      new Request("http://localhost/api/bt/bt-open-2/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestName: "Trần Thị B",
          files: [
            {
              fileName: "bai-ve.png",
              mimeType: "image/png",
              sizeBytes: 24500,
              storageKey: "submissions/456-bai-ve.png",
              sourceType: "CANVAS",
            },
          ],
        }),
      }),
      { params: Promise.resolve({ slug: "bt-open-2" }) }
    );

    expect(guestRes.status).toBe(201);
    const setCookieHeader = guestRes.headers.get("set-cookie") || "";
    expect(setCookieHeader).toContain(GUEST_COOKIE_NAME);
    const body = await guestRes.json();
    expect(body.submission.guestName).toBe("Trần Thị B");
    expect(body.submission.guestToken).toBeTruthy();
  });

  it("blocks past-deadline submission with 403 unless teacher requested resubmission", async () => {
    const studentJwt = await signSessionToken({
      userId: "stu_1",
      role: "STUDENT",
      fullName: "Lê Minh",
    });
    mockCookieStore.set(SESSION_COOKIE_NAME, studentJwt);

    const { POST } = await import("@/app/api/bt/[slug]/submit/route");
    const pastDeadline = new Date(Date.now() - 3600_000);

    // Blocked when allowLateSubmission = false and no resubmitRequested
    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_closed",
      slug: "bt-closed",
      requireLogin: true,
      deadline: pastDeadline,
      allowLateSubmission: false,
      classes: [],
    });
    mockPrisma.homeworkSubmission.findFirst.mockResolvedValueOnce(null);

    const blockedRes = await POST(
      new Request("http://localhost/api/bt/bt-closed/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: [
            {
              fileName: "ans.pdf",
              mimeType: "application/pdf",
              sizeBytes: 50000,
              storageKey: "submissions/ans.pdf",
            },
          ],
        }),
      }),
      { params: Promise.resolve({ slug: "bt-closed" }) }
    );
    expect(blockedRes.status).toBe(403);

    // Allowed when existing submission has resubmitRequested = true
    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_closed",
      slug: "bt-closed",
      requireLogin: true,
      deadline: pastDeadline,
      allowLateSubmission: false,
      classes: [],
    });
    mockPrisma.homeworkSubmission.findFirst.mockResolvedValueOnce({
      id: "sub_existing_1",
      homeworkId: "hw_closed",
      studentId: "stu_1",
      resubmitRequested: true,
      status: "RESUBMIT_REQUESTED",
    });
    mockPrisma.submissionFile.deleteMany.mockResolvedValueOnce({ count: 1 });
    mockPrisma.homeworkSubmission.update.mockImplementationOnce(async ({ data }) => ({
      id: "sub_existing_1",
      ...data,
    }));

    const resubmitRes = await POST(
      new Request("http://localhost/api/bt/bt-closed/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: [
            {
              fileName: "ans-v2.pdf",
              mimeType: "application/pdf",
              sizeBytes: 51000,
              storageKey: "submissions/ans-v2.pdf",
            },
          ],
        }),
      }),
      { params: Promise.resolve({ slug: "bt-closed" }) }
    );
    expect(resubmitRes.status).toBe(200);
    const updatedBody = await resubmitRes.json();
    expect(updatedBody.submission.resubmitRequested).toBe(false);
    expect(updatedBody.submission.isLate).toBe(true);
  });

  it("persists normalized annotations, rotationDeg, score, Lời phê, and GRADED status for teacher owner", async () => {
    const teacherJwt = await signSessionToken({
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    });
    mockCookieStore.set(SESSION_COOKIE_NAME, teacherJwt);

    mockPrisma.homeworkSubmission.findUnique.mockResolvedValueOnce({
      id: "sub_1",
      homeworkId: "hw_1",
      homework: {
        id: "hw_1",
        teacherId: "teacher_1",
        maxScore: 10,
      },
      files: [
        {
          id: "file_1",
          submissionId: "sub_1",
          rotationDeg: 0,
          annotations: null,
        },
      ],
    });
    mockPrisma.submissionFile.update.mockResolvedValueOnce({
      id: "file_1",
      rotationDeg: 90,
    });
    mockPrisma.homeworkSubmission.update.mockImplementationOnce(async ({ data }) => ({
      id: "sub_1",
      ...data,
      files: [
        {
          id: "file_1",
          rotationDeg: 90,
          annotations: [
            { id: "m1", type: "CHECK", page: 1, x: 0.25, y: 0.4 },
            { id: "m2", type: "CROSS", page: 1, x: 1, y: 0.75 },
          ],
        },
      ],
    }));

    const { POST } = await import("@/app/api/submissions/[id]/grade/route");
    const res = await POST(
      new Request("http://localhost/api/submissions/sub_1/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          score: 8.5,
          teacherComment: "Bài làm tốt, chú ý câu 2.",
          feedbackFileKey: "feedback/co-lan-note.pdf",
          files: [
            {
              id: "file_1",
              rotationDeg: 450, // normalizes to 90
              annotations: [
                { id: "m1", type: "CHECK", page: 1, x: 0.25, y: 0.4 },
                { id: "m2", type: "CROSS", page: 1, x: 1.2, y: 0.75 }, // clamps x to 1
              ],
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: "sub_1" }) }
    );

    expect(res.status).toBe(200);
    expect(mockPrisma.submissionFile.update).toHaveBeenCalledWith({
      where: { id: "file_1" },
      data: {
        rotationDeg: 90,
        annotations: [
          { id: "m1", type: "CHECK", page: 1, x: 0.25, y: 0.4 },
          { id: "m2", type: "CROSS", page: 1, x: 1, y: 0.75 },
        ],
      },
    });

    const data = await res.json();
    expect(data.submission.status).toBe("GRADED");
    expect(data.submission.resubmitRequested).toBe(false);
    expect(data.submission.score).toBe(8.5);
    expect(data.submission.teacherComment).toBe("Bài làm tốt, chú ý câu 2.");
  });

  it("supports Yêu cầu nộp lại bài and merges class roster with 5 Vietnamese submission statuses", async () => {
    const teacherJwt = await signSessionToken({
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    });
    mockCookieStore.set(SESSION_COOKIE_NAME, teacherJwt);

    // 1. Test POST /api/submissions/[id]/resubmit
    mockPrisma.homeworkSubmission.findUnique.mockResolvedValueOnce({
      id: "sub_2",
      homeworkId: "hw_1",
      teacherComment: "Ảnh bị mờ",
      homework: { id: "hw_1", teacherId: "teacher_1" },
    });
    mockPrisma.homeworkSubmission.update.mockImplementationOnce(async ({ data }) => ({
      id: "sub_2",
      ...data,
    }));

    const { POST: requestResubmit } = await import(
      "@/app/api/submissions/[id]/resubmit/route"
    );
    const resubmitRes = await requestResubmit(
      new Request("http://localhost/api/submissions/sub_2/resubmit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherComment: "Chụp lại trang 2 rõ nét hơn em nhé" }),
      }),
      { params: Promise.resolve({ id: "sub_2" }) }
    );
    expect(resubmitRes.status).toBe(200);
    const resubmitJson = await resubmitRes.json();
    expect(resubmitJson.submission.resubmitRequested).toBe(true);
    expect(resubmitJson.submission.status).toBe("RESUBMIT_REQUESTED");

    // 2. Test GET /api/homeworks/[id]/submissions merging full class roster
    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_1",
      slug: "bt-1",
      title: "Bài tập Đại số",
      teacherId: "teacher_1",
      maxScore: 10,
      deadline: null,
      allowLateSubmission: true,
      requireLogin: false,
      classes: [
        {
          classId: "cls_10a1",
          classroom: {
            id: "cls_10a1",
            name: "10A1",
            classCode: "AZ10A1",
            rosterEntries: [
              { id: "r1", classId: "cls_10a1", orderIndex: 1, fullName: "HS Đã nộp", studentId: "u1" },
              { id: "r2", classId: "cls_10a1", orderIndex: 2, fullName: "HS Chưa nộp", studentId: null },
              { id: "r3", classId: "cls_10a1", orderIndex: 3, fullName: "HS Đã chấm", studentId: "u3" },
            ],
          },
        },
      ],
      submissions: [
        {
          id: "s1",
          rosterEntryId: "r1",
          studentId: "u1",
          status: "SUBMITTED",
          isLate: false,
          resubmitRequested: false,
          submittedAt: new Date(),
          files: [],
        },
        {
          id: "s3",
          rosterEntryId: "r3",
          studentId: "u3",
          status: "GRADED",
          isLate: false,
          resubmitRequested: false,
          score: 9.5,
          submittedAt: new Date(),
          files: [],
        },
      ],
    });

    const { GET: getSubmissions } = await import(
      "@/app/api/homeworks/[id]/submissions/route"
    );
    const listRes = await getSubmissions(
      new Request("http://localhost/api/homeworks/hw_1/submissions"),
      { params: Promise.resolve({ id: "hw_1" }) }
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.rows).toHaveLength(3);
    expect(listJson.rows.map((r: { statusLabel: string }) => r.statusLabel)).toEqual([
      "Đã nộp",
      "Chưa nộp",
      "Đã chấm",
    ]);
  });

  it("restores guest's existing submission via signed guest cookie on GET /api/bt/[slug]", async () => {
    const guestJwt = await signGuestToken("guest_xyz_99");
    mockCookieStore.set(GUEST_COOKIE_NAME, guestJwt);

    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_open",
      slug: "bt-vat-ly",
      title: "Bài tập Dao động cơ",
      description: "Giải bài 1-5 SGK",
      deadline: null,
      allowLateSubmission: true,
      requireLogin: false,
      maxScore: 10,
      teacher: { fullName: "Thầy Hùng" },
      attachments: [],
      classes: [],
    });
    mockPrisma.homeworkSubmission.findFirst.mockResolvedValueOnce({
      id: "sub_guest_xyz",
      homeworkId: "hw_open",
      guestName: "Phạm Quốc Bảo",
      guestToken: "guest_xyz_99",
      status: "GRADED",
      isLate: false,
      resubmitRequested: false,
      score: 9,
      teacherComment: "Xuất sắc!",
      files: [],
    });

    const { GET } = await import("@/app/api/bt/[slug]/route");
    const res = await GET(new Request("http://localhost/api/bt/bt-vat-ly"), {
      params: Promise.resolve({ slug: "bt-vat-ly" }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.submission?.id).toBe("sub_guest_xyz");
    expect(json.submission?.score).toBe(9);
  });

  it("validates deadline, maxScore (0..1000], owned classIds, and attachments in POST/PATCH /api/homeworks", async () => {
    const teacherJwt = await signSessionToken({
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    });
    mockCookieStore.set(SESSION_COOKIE_NAME, teacherJwt);

    const { POST } = await import("@/app/api/homeworks/route");
    const { PATCH } = await import("@/app/api/homeworks/[id]/route");

    const badDeadline = await POST(
      new Request("http://localhost/api/homeworks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "BT 1", deadline: "not-a-date" }),
      })
    );
    expect(badDeadline.status).toBe(400);

    for (const badMax of [0, -5, 1001, "abc"]) {
      const badScoreRes = await POST(
        new Request("http://localhost/api/homeworks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "BT 1", maxScore: badMax }),
        })
      );
      expect(badScoreRes.status).toBe(400);
    }

    mockPrisma.classroom.findMany.mockResolvedValueOnce([{ id: "cls_owned" }]);
    const idorClassRes = await POST(
      new Request("http://localhost/api/homeworks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "BT 1",
          classIds: ["cls_owned", "cls_foreign"],
        }),
      })
    );
    expect(idorClassRes.status).toBe(403);

    const badAttRes = await POST(
      new Request("http://localhost/api/homeworks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "BT 1",
          attachments: [
            {
              fileName: "de.pdf",
              mimeType: "application/pdf",
              sizeBytes: "not-a-number",
              storageKey: "homework/de.pdf",
            },
          ],
        }),
      })
    );
    expect(badAttRes.status).toBe(400);

    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_1",
      teacherId: "teacher_1",
      maxScore: 10,
    });
    const patchBadScore = await PATCH(
      new Request("http://localhost/api/homeworks/hw_1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxScore: 1500 }),
      }),
      { params: Promise.resolve({ id: "hw_1" }) }
    );
    expect(patchBadScore.status).toBe(400);

    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_1",
      teacherId: "teacher_1",
      maxScore: 10,
    });
    mockPrisma.classroom.findMany.mockResolvedValueOnce([]);
    const patchForeignClass = await PATCH(
      new Request("http://localhost/api/homeworks/hw_1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classIds: ["cls_other_teacher"] }),
      }),
      { params: Promise.resolve({ id: "hw_1" }) }
    );
    expect(patchForeignClass.status).toBe(403);

    mockPrisma.homework.findUnique.mockResolvedValueOnce({
      id: "hw_1",
      teacherId: "teacher_1",
      maxScore: 10,
    });
    const patchNullAttachment = await PATCH(
      new Request("http://localhost/api/homeworks/hw_1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attachments: [null] }),
      }),
      { params: Promise.resolve({ id: "hw_1" }) }
    );
    expect(patchNullAttachment.status).toBe(400);
  });

  it("caps submitted files at 20 and rejects non-integer or non-finite sizeBytes on POST /api/bt/[slug]/submit", async () => {
    const { POST } = await import("@/app/api/bt/[slug]/submit/route");

    const openHomework = {
      id: "hw_open",
      slug: "bt-open",
      requireLogin: false,
      deadline: null,
      allowLateSubmission: true,
      classes: [],
    };

    mockPrisma.homework.findUnique.mockResolvedValueOnce(openHomework);
    const tooManyFiles = Array.from({ length: 21 }, (_, idx) => ({
      fileName: `f${idx}.png`,
      mimeType: "image/png",
      sizeBytes: 1024,
      storageKey: `submissions/f${idx}.png`,
    }));
    const overLimitRes = await POST(
      new Request("http://localhost/api/bt/bt-open/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestName: "HS", files: tooManyFiles }),
      }),
      { params: Promise.resolve({ slug: "bt-open" }) }
    );
    expect(overLimitRes.status).toBe(400);

    for (const badSize of ["abc", 1.5, -10, 0]) {
      mockPrisma.homework.findUnique.mockResolvedValueOnce(openHomework);
      const badSizeRes = await POST(
        new Request("http://localhost/api/bt/bt-open/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            guestName: "HS",
            files: [
              {
                fileName: "ans.png",
                mimeType: "image/png",
                sizeBytes: badSize,
                storageKey: "submissions/ans.png",
              },
            ],
          }),
        }),
        { params: Promise.resolve({ slug: "bt-open" }) }
      );
      expect(badSizeRes.status).toBe(400);
    }
  });

  it("rejects negative, oversized, NaN, and non-numeric scores on POST /api/submissions/[id]/grade", async () => {
    const teacherJwt = await signSessionToken({
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    });
    mockCookieStore.set(SESSION_COOKIE_NAME, teacherJwt);

    const { POST } = await import("@/app/api/submissions/[id]/grade/route");

    for (const badScore of [-0.5, 10.1, "NaN", "Infinity", true]) {
      mockPrisma.homeworkSubmission.findUnique.mockResolvedValueOnce({
        id: "sub_1",
        homeworkId: "hw_1",
        homework: { id: "hw_1", teacherId: "teacher_1", maxScore: 10 },
        files: [],
      });
      const res = await POST(
        new Request("http://localhost/api/submissions/sub_1/grade", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ score: badScore }),
        }),
        { params: Promise.resolve({ id: "sub_1" }) }
      );
      expect(res.status).toBe(400);
    }
  });
});
