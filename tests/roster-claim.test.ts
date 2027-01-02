import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import * as XLSX from "xlsx";

type RosterRecord = {
  id: string;
  classId: string;
  orderIndex: number;
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  note: string | null;
  studentId: string | null;
  boundAt: Date | null;
  reverifyRequestedAt: Date | null;
};

type ClassroomRecord = {
  id: string;
  name: string;
  grade: string | null;
  academicYear: string | null;
  classCode: string;
  teacherId: string;
  createdAt: Date;
};

type UserRecord = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  passwordHash: string;
  role: "TEACHER" | "STUDENT";
};

type ExamQuestionRecord = {
  id: string;
  examId: string;
  orderIndex: number;
  type: "MCQ" | "TRUE_FALSE" | "SHORT_ANSWER";
  promptHtml: string;
  points: number;
  options: unknown;
  correctAnswer: unknown;
};

type ExamAnswerRecord = {
  id: string;
  attemptId: string;
  questionId: string;
  answerData: unknown;
  isCorrect: boolean | null;
  pointsEarned: number | null;
};

type ExamRecord = {
  id: string;
  slug: string;
  title: string;
  teacherId: string;
  totalPoints: number;
  isPublished: boolean;
  durationMinutes: number;
  openAt: Date | null;
  closeAt: Date | null;
  classIds: string[];
  trueFalseScoringMode?: string;
  scoringConfig?: unknown;
};

type ExamAttemptRecord = {
  id: string;
  examId: string;
  rosterEntryId: string | null;
  studentId: string | null;
  status: "IN_PROGRESS" | "SUBMITTED" | "GRADED";
  attemptNumber: number;
  autoScore?: number | null;
  manualScore?: number | null;
  totalScore: number | null;
  expiresAt?: Date;
  submittedAt: Date | null;
  violationCount: number;
  logs: Array<{ details: string | null }>;
};

const mockState = {
  currentUser: null as { userId: string; role: "TEACHER" | "STUDENT"; fullName: string } | null,
  classrooms: new Map<string, ClassroomRecord>(),
  rosterEntries: new Map<string, RosterRecord>(),
  users: new Map<string, UserRecord>(),
  exams: new Map<string, ExamRecord>(),
  examQuestions: new Map<string, ExamQuestionRecord>(),
  examAttempts: new Map<string, ExamAttemptRecord>(),
  examAnswers: new Map<string, ExamAnswerRecord>(),
};

vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return {
    ...actual,
    getSessionUser: vi.fn(async () => mockState.currentUser),
    hashPassword: vi.fn(async (plain: string) => `hashed:${plain}`),
    verifyPassword: vi.fn(async (plain: string, hash: string) => hash === `hashed:${plain}`),
  };
});

vi.mock("@/lib/db", () => {
  const prisma = {
    classroom: {
      findUnique: vi.fn(async ({ where, include }: { where: { id?: string; classCode?: string }; include?: Record<string, unknown> }) => {
        let found: ClassroomRecord | undefined;
        if (where.id) {
          found = mockState.classrooms.get(where.id);
        } else if (where.classCode) {
          for (const c of mockState.classrooms.values()) {
            if (c.classCode === where.classCode) {
              found = c;
              break;
            }
          }
        }
        if (!found) return null;
        if (include?.rosterEntries) {
          const entries = [...mockState.rosterEntries.values()]
            .filter((e) => e.classId === found!.id)
            .sort((a, b) => a.orderIndex - b.orderIndex)
            .map((e) => ({
              ...e,
              student: e.studentId ? mockState.users.get(e.studentId) ?? null : null,
            }));
          return {
            ...found,
            teacher: { id: found.teacherId, fullName: "Cô Lan" },
            rosterEntries: entries,
          };
        }
        return { ...found };
      }),
      findMany: vi.fn(async () => [...mockState.classrooms.values()]),
      create: vi.fn(async ({ data }: { data: Omit<ClassroomRecord, "id" | "createdAt"> }) => {
        const created: ClassroomRecord = {
          id: `cls_${mockState.classrooms.size + 1}`,
          name: data.name,
          grade: data.grade ?? null,
          academicYear: data.academicYear ?? null,
          classCode: data.classCode,
          teacherId: data.teacherId,
          createdAt: new Date(),
        };
        mockState.classrooms.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<ClassroomRecord> }) => {
        const existing = mockState.classrooms.get(where.id);
        if (!existing) throw new Error("Not found");
        const updated = { ...existing, ...data };
        mockState.classrooms.set(where.id, updated);
        return updated;
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const existing = mockState.classrooms.get(where.id);
        mockState.classrooms.delete(where.id);
        return existing;
      }),
    },
    classRosterEntry: {
      findFirst: vi.fn(async ({ where, orderBy }: { where: Partial<RosterRecord>; orderBy?: { orderIndex?: "asc" | "desc" } }) => {
        let items = [...mockState.rosterEntries.values()].filter((e) => {
          if (where.id !== undefined && e.id !== where.id) return false;
          if (where.classId !== undefined && e.classId !== where.classId) return false;
          if (where.studentId !== undefined && e.studentId !== where.studentId) return false;
          return true;
        });
        if (orderBy?.orderIndex === "desc") {
          items = items.sort((a, b) => b.orderIndex - a.orderIndex);
        } else {
          items = items.sort((a, b) => a.orderIndex - b.orderIndex);
        }
        return items[0] ?? null;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return mockState.rosterEntries.get(where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Omit<RosterRecord, "id" | "studentId" | "boundAt" | "reverifyRequestedAt"> }) => {
        const entry: RosterRecord = {
          id: `entry_${mockState.rosterEntries.size + 1}`,
          classId: data.classId,
          orderIndex: data.orderIndex,
          fullName: data.fullName,
          phone: data.phone ?? null,
          dateOfBirth: data.dateOfBirth ?? null,
          note: data.note ?? null,
          studentId: null,
          boundAt: null,
          reverifyRequestedAt: null,
        };
        mockState.rosterEntries.set(entry.id, entry);
        return entry;
      }),
      createMany: vi.fn(async ({ data }: { data: Array<Omit<RosterRecord, "id" | "boundAt" | "reverifyRequestedAt"> & { studentId?: string | null; boundAt?: Date | null }> }) => {
        for (const row of data) {
          const id = `entry_${mockState.rosterEntries.size + 1}`;
          mockState.rosterEntries.set(id, {
            id,
            classId: row.classId,
            orderIndex: row.orderIndex,
            fullName: row.fullName,
            phone: row.phone ?? null,
            dateOfBirth: row.dateOfBirth ?? null,
            note: row.note ?? null,
            studentId: row.studentId ?? null,
            boundAt: row.boundAt ?? null,
            reverifyRequestedAt: null,
          });
        }
        return { count: data.length };
      }),
      // Synchronous map mutation inside async mock simulates DB-level atomic row lock on studentId === null
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id?: string; classId?: string; studentId?: string | null };
          data: Partial<RosterRecord>;
        }) => {
          if (data.studentId) {
            for (const existing of mockState.rosterEntries.values()) {
              if (
                existing.classId === where.classId &&
                existing.studentId === data.studentId &&
                existing.id !== where.id
              ) {
                const err = new Error("Unique constraint failed on (classId, studentId)") as Error & {
                  code: string;
                };
                err.code = "P2002";
                throw err;
              }
            }
          }

          let count = 0;
          for (const entry of mockState.rosterEntries.values()) {
            if (where.id !== undefined && entry.id !== where.id) continue;
            if (where.classId !== undefined && entry.classId !== where.classId) continue;
            if (where.studentId !== undefined && entry.studentId !== where.studentId) continue;
            Object.assign(entry, data);
            count += 1;
          }
          return { count };
        }
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<RosterRecord> }) => {
        const entry = mockState.rosterEntries.get(where.id);
        if (!entry) throw new Error("Entry not found");
        Object.assign(entry, data);
        return { ...entry };
      }),
      findMany: vi.fn(async ({ where }: { where?: { classId?: string; studentId?: string | null } }) => {
        return [...mockState.rosterEntries.values()].filter((e) => {
          if (where?.classId !== undefined && e.classId !== where.classId) return false;
          if (where?.studentId !== undefined && e.studentId !== where.studentId) return false;
          return true;
        });
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const existing = mockState.rosterEntries.get(where.id);
        if (!existing) throw new Error("Entry not found");
        mockState.rosterEntries.delete(where.id);
        return existing;
      }),
    },
    user: {
      findMany: vi.fn(async ({ where }: { where?: { email?: { startsWith?: string; in?: string[] } } }) => {
        const list = [...mockState.users.values()];
        if (where?.email?.startsWith) {
          const prefix = where.email.startsWith;
          return list.filter((u) => (u.email ?? "").startsWith(prefix));
        }
        if (where?.email?.in) {
          const set = new Set(where.email.in);
          return list.filter((u) => u.email && set.has(u.email));
        }
        return list;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string; phone?: string } }) => {
        if (where.id) return mockState.users.get(where.id) ?? null;
        for (const u of mockState.users.values()) {
          if (where.email && u.email === where.email) return u;
          if (where.phone && u.phone === where.phone) return u;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Omit<UserRecord, "id"> & { id?: string } }) => {
        const created: UserRecord = {
          id: data.id ?? `usr_${mockState.users.size + 1}`,
          fullName: data.fullName,
          email: data.email ?? null,
          phone: data.phone ?? null,
          passwordHash: data.passwordHash,
          role: data.role,
        };
        mockState.users.set(created.id, created);
        return created;
      }),
      createMany: vi.fn(async ({ data }: { data: Array<Omit<UserRecord, "id"> & { id?: string }> }) => {
        for (const item of data) {
          const id = item.id ?? `usr_${mockState.users.size + 1}`;
          mockState.users.set(id, {
            id,
            fullName: item.fullName,
            email: item.email ?? null,
            phone: item.phone ?? null,
            passwordHash: item.passwordHash,
            role: item.role,
          });
        }
        return { count: data.length };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<UserRecord> }) => {
        const existing = mockState.users.get(where.id);
        if (!existing) throw new Error("User not found");
        const updated = { ...existing, ...data };
        mockState.users.set(where.id, updated);
        return updated;
      }),
    },
    exam: {
      findMany: vi.fn(async ({ where }: { where: { teacherId: string } }) => {
        return [...mockState.exams.values()].filter((ex) => ex.teacherId === where.teacherId);
      }),
      findUnique: vi.fn(async ({ where, select, include }: { where: { id: string }; select?: Record<string, unknown>; include?: Record<string, unknown> }) => {
        const found = mockState.exams.get(where.id);
        if (!found) return null;
        const needQuestions = Boolean(select?.questions || include?.questions);
        if (needQuestions) {
          const questions = [...mockState.examQuestions.values()]
            .filter((q) => q.examId === found.id)
            .sort((a, b) => a.orderIndex - b.orderIndex);
          return { ...found, questions };
        }
        return { ...found };
      }),
    },
    examAttempt: {
      findMany: vi.fn(
        async ({
          where,
          include,
        }: {
          where?: {
            examId?: string | { in?: string[] };
            status?: string | { in?: string[] };
            expiresAt?: { lte?: Date };
          };
          include?: { answers?: boolean };
        }) => {
          return [...mockState.examAttempts.values()]
            .filter((a) => {
              if (typeof where?.examId === "string" && a.examId !== where.examId) {
                return false;
              }
              if (
                where?.examId &&
                typeof where.examId === "object" &&
                where.examId.in &&
                !where.examId.in.includes(a.examId)
              ) {
                return false;
              }
              if (where?.expiresAt?.lte) {
                const expMs = a.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
                if (expMs > where.expiresAt.lte.getTime()) return false;
              }
              if (typeof where?.status === "string") {
                return a.status === where.status;
              }
              if (where?.status && typeof where.status === "object" && where.status.in) {
                return where.status.in.includes(a.status);
              }
              return a.status === "SUBMITTED" || a.status === "GRADED";
            })
            .map((a) =>
              include?.answers
                ? {
                    ...a,
                    answers: [...mockState.examAnswers.values()].filter(
                      (ans) => ans.attemptId === a.id
                    ),
                  }
                : { ...a }
            );
        }
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const found = mockState.examAttempts.get(where.id);
        return found ? { ...found } : null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<ExamAttemptRecord> }) => {
        const existing = mockState.examAttempts.get(where.id);
        if (!existing) throw new Error("Attempt not found");
        const updated = { ...existing, ...data };
        mockState.examAttempts.set(where.id, updated);
        return { ...updated };
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const existing = mockState.examAttempts.get(where.id);
        if (!existing) throw new Error("Attempt not found");
        mockState.examAttempts.delete(where.id);
        return existing;
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { rosterEntryId?: string };
          data: Partial<ExamAttemptRecord>;
        }) => {
          let count = 0;
          for (const attempt of mockState.examAttempts.values()) {
            if (
              where.rosterEntryId !== undefined &&
              attempt.rosterEntryId !== where.rosterEntryId
            ) {
              continue;
            }
            Object.assign(attempt, data);
            count += 1;
          }
          return { count };
        }
      ),
    },
    examAnswer: {
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { attemptId_questionId: { attemptId: string; questionId: string } };
          create: Omit<ExamAnswerRecord, "id">;
          update: Partial<ExamAnswerRecord>;
        }) => {
          const key = `${where.attemptId_questionId.attemptId}:${where.attemptId_questionId.questionId}`;
          const existing = mockState.examAnswers.get(key);
          if (existing) {
            const next = { ...existing, ...update };
            mockState.examAnswers.set(key, next);
            return next;
          }
          const created: ExamAnswerRecord = {
            id: `ans_${mockState.examAnswers.size + 1}`,
            ...create,
          };
          mockState.examAnswers.set(key, created);
          return created;
        }
      ),
    },
    $transaction: vi.fn(async (arg: ((tx: unknown) => Promise<unknown>) | Array<Promise<unknown>>) => {
      if (typeof arg === "function") return arg(prisma);
      return Promise.all(arg);
    }),
  };
  return { prisma };
});

import {
  buildQuickAccountsWorkbook,
  buildSampleRosterWorkbook,
  buildStudentCredentialsWorkbook,
  generateClassCode,
  generateUniqueFiveCharPasswords,
  parseQuickAccountNamesWorkbook,
  parseRosterWorkbook,
  parseRosterWorkbookWithMeta,
} from "@/lib/parsers/roster-xlsx";
import { verifySessionToken } from "@/lib/auth";
import { PATCH as mePatch } from "@/app/api/auth/me/route";
import { POST as quickAccountsPost } from "@/app/api/classes/quick-accounts/route";
import { POST as claimPost } from "@/app/api/classes/[id]/roster/[entryId]/claim/route";
import {
  DELETE as rosterEntryDelete,
  PATCH as rosterEntryPatch,
} from "@/app/api/classes/[id]/roster/[entryId]/route";
import { POST as unverifyPost } from "@/app/api/classes/[id]/roster/[entryId]/unverify/route";
import { POST as importRosterPost } from "@/app/api/classes/[id]/roster/import/route";
import { POST as syncNamesPost } from "@/app/api/classes/[id]/roster/sync-names/route";
import { POST as generatePasswordsPost } from "@/app/api/classes/[id]/roster/generate-passwords/route";
import { POST as resetPasswordPost } from "@/app/api/classes/[id]/roster/[entryId]/reset-password/route";
import { POST as regradePost } from "@/app/api/exams/[id]/regrade/route";
import {
  DELETE as examAttemptDelete,
  PATCH as examAttemptPatch,
} from "@/app/api/exams/[id]/attempts/[attemptId]/route";
import { GET as examReportGet } from "@/app/api/classes/[id]/exam-report/route";
import { GET as templateGet } from "@/app/api/classes/[id]/roster/template/route";
import { GET as globalTemplateGet } from "@/app/api/classes/roster-template/route";
import { POST as importCreatePost } from "@/app/api/classes/import-create/route";
import { POST as createClassPost } from "@/app/api/classes/route";
import { GET as joinLookupGet } from "@/app/api/classes/join/route";

describe("roster-xlsx parser & classCode generator", () => {
  it("generates 6-char uppercase alphanumeric classCode without ambiguous 0/O/1/I/L chars", () => {
    for (let i = 0; i < 30; i++) {
      const code = generateClassCode();
      expect(code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
    }
  });

  it("parses .xlsx buffer keeping header row, requiring Họ và tên, and normalizing phone to digits-only", () => {
    const aoa = [
      ["Họ và tên", "Số điện thoại", "Ngày sinh", "Ghi chú"],
      ["  Nguyễn Văn An  ", "0912-345-678", "15/05/2008", "Lớp trưởng"],
      ["Trần Thị Bình", "(+84) 987 654 321", "20/11/2008", ""],
      ["   ", "0900000000", "01/01/2008", "Dòng trống tên bị bỏ qua"],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "DanhSach");
    const buffer = Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

    const rows = parseRosterWorkbook(buffer);
    expect(rows).toEqual([
      {
        fullName: "Nguyễn Văn An",
        phone: "0912345678",
        dateOfBirth: "15/05/2008",
        note: "Lớp trưởng",
      },
      {
        fullName: "Trần Thị Bình",
        phone: "84987654321",
        dateOfBirth: "20/11/2008",
        note: null,
      },
    ]);
  });

  it("rejects workbooks missing Họ và tên column", () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["Mã HS", "Số điện thoại"],
      ["HS01", "0912345678"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    const buffer = Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

    expect(() => parseRosterWorkbook(buffer)).toThrow(/Họ và tên/i);
  });

  it("builds a formatted ExcelJS sample roster workbook with 50 framed rows, leading-zero phones, and metadata", async () => {
    const buf = await buildSampleRosterWorkbook({
      className: "11A3 Hóa",
      grade: "11",
      academicYear: "2025-2026",
    });
    expect(buf.byteLength).toBeGreaterThan(500);

    const parsedMeta = parseRosterWorkbookWithMeta(buf);
    expect(parsedMeta.className).toBe("11A3 Hóa");
    expect(parsedMeta.grade).toBe("11");
    expect(parsedMeta.academicYear).toBe("2025-2026");
    // Skips empty framed rows 4..50, keeps 3 sample students with leading zero phone preserved
    expect(parsedMeta.rows).toHaveLength(3);
    expect(parsedMeta.rows[0].phone).toBe("0912345678");

    // Inspect formatting directly via ExcelJS
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["DanhSachLop", "Hướng dẫn"]);
    const ws = wb.getWorksheet("DanhSachLop")!;
    expect(ws.getCell("A1").value).toBe("DANH SÁCH HỌC SINH LỚP");
    expect(ws.getCell("C6").numFmt).toBe("@");
    expect(ws.getCell("A55").value).toBe(50);
    expect(ws.getCell("B55").border?.top?.style).toBe("thin");

    // Placeholder className is ignored by parseRosterWorkbookWithMeta, and blank=1 omits sample rows
    const blankBuf = await buildSampleRosterWorkbook({ includeSampleRows: false });
    const blankMeta = parseRosterWorkbookWithMeta(blankBuf);
    expect(blankMeta.className).toBeNull();
    expect(blankMeta.rows).toHaveLength(0);

    const res = await templateGet(new Request("http://localhost/api/classes/cls_1/roster/template"), {
      params: Promise.resolve({ id: "cls_1" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml.sheet");

    const globalRes = await globalTemplateGet(
      new Request("http://localhost/api/classes/roster-template?blank=1")
    );
    expect(globalRes.status).toBe(200);
    expect(globalRes.headers.get("Content-Type")).toContain("spreadsheetml.sheet");
  });
});

describe("Class creation, .xlsx import, atomic 'Đây là tôi' claim, and teacher unverify", () => {
  beforeEach(() => {
    mockState.classrooms.clear();
    mockState.rosterEntries.clear();
    mockState.users.clear();
    mockState.exams.clear();
    mockState.examQuestions.clear();
    mockState.examAttempts.clear();
    mockState.examAnswers.clear();
    mockState.currentUser = {
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    };

    mockState.classrooms.set("cls_1", {
      id: "cls_1",
      name: "12A1 Toán",
      grade: "12",
      academicYear: "2025-2026",
      classCode: "AZ8K2P",
      teacherId: "teacher_1",
      createdAt: new Date(),
    });

    mockState.rosterEntries.set("entry_1", {
      id: "entry_1",
      classId: "cls_1",
      orderIndex: 1,
      fullName: "Lê Minh Hoàng",
      phone: "0911222333",
      dateOfBirth: "10/03/2008",
      note: null,
      studentId: null,
      boundAt: null,
      reverifyRequestedAt: null,
    });

    mockState.rosterEntries.set("entry_2", {
      id: "entry_2",
      classId: "cls_1",
      orderIndex: 2,
      fullName: "Phạm Thu Hà",
      phone: "0944555666",
      dateOfBirth: "22/08/2008",
      note: null,
      studentId: null,
      boundAt: null,
      reverifyRequestedAt: null,
    });
  });

  it("creates a class with a unique 6-char classCode and imports .xlsx roster entries", async () => {
    const createRes = await createClassPost(
      new Request("http://localhost/api/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "10A2 Lý", grade: "10", academicYear: "2025-2026" }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    expect(createdBody.classroom.classCode).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);

    const sampleBuf = await buildSampleRosterWorkbook();
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([new Uint8Array(sampleBuf)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      "danh-sach.xlsx"
    );

    const importRes = await importRosterPost(
      new Request("http://localhost/api/classes/cls_1/roster/import", {
        method: "POST",
        body: formData,
      }),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(importRes.status).toBe(201);
    const importBody = await importRes.json();
    expect(importBody.importedCount).toBeGreaterThanOrEqual(2);
  });

  it("looks up class and roster entries by classCode for student join flow", async () => {
    mockState.currentUser = {
      userId: "student_1",
      role: "STUDENT",
      fullName: "Lê Minh Hoàng",
    };

    const res = await joinLookupGet(
      new Request("http://localhost/api/classes/join?classCode=az8k2p")
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.classroom.name).toBe("12A1 Toán");
    expect(data.rosterEntries).toHaveLength(2);
  });

  it("atomically resolves concurrent 'Đây là tôi' claims: exactly one 200 and one 409 Conflict", async () => {
    const authMod = await import("@/lib/auth");
    const getSessionMock = vi.mocked(authMod.getSessionUser);

    getSessionMock
      .mockResolvedValueOnce({
        userId: "student_A",
        role: "STUDENT",
        fullName: "Lê Minh Hoàng",
      })
      .mockResolvedValueOnce({
        userId: "student_B",
        role: "STUDENT",
        fullName: "Lê Minh Hoàng (trùng)",
      });

    const [resA, resB] = await Promise.all([
      claimPost(new Request("http://localhost/api/classes/cls_1/roster/entry_1/claim", { method: "POST" }), {
        params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }),
      }),
      claimPost(new Request("http://localhost/api/classes/cls_1/roster/entry_1/claim", { method: "POST" }), {
        params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }),
      }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);

    const entry = mockState.rosterEntries.get("entry_1")!;
    expect(entry.studentId).toBe("student_A");
    expect(entry.boundAt).toBeInstanceOf(Date);
  });

  it("returns 409 Conflict if the same student tries to claim a second row in the same class", async () => {
    mockState.currentUser = {
      userId: "student_A",
      role: "STUDENT",
      fullName: "Lê Minh Hoàng",
    };

    const first = await claimPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/claim", { method: "POST" }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(first.status).toBe(200);

    const second = await claimPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_2/claim", { method: "POST" }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_2" }) }
    );
    expect(second.status).toBe(409);
  });

  it("allows teacher owner to 'Yêu cầu xác thực lại' (unverify), clearing studentId and setting reverifyRequestedAt", async () => {
    // Bind first
    mockState.currentUser = {
      userId: "student_A",
      role: "STUDENT",
      fullName: "Lê Minh Hoàng",
    };
    const claimRes = await claimPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/claim", { method: "POST" }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(claimRes.status).toBe(200);

    // Non-owner teacher gets 403
    mockState.currentUser = {
      userId: "teacher_other",
      role: "TEACHER",
      fullName: "Thầy Khác",
    };
    const forbiddenRes = await unverifyPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/unverify", { method: "POST" }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(forbiddenRes.status).toBe(403);

    // Owner teacher succeeds
    mockState.currentUser = {
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    };
    const unverifyRes = await unverifyPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/unverify", { method: "POST" }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(unverifyRes.status).toBe(200);

    const entry = mockState.rosterEntries.get("entry_1")!;
    expect(entry.studentId).toBeNull();
    expect(entry.boundAt).toBeNull();
    expect(entry.reverifyRequestedAt).toBeInstanceOf(Date);
  });

  it("creates a class + roster in one click from formatted .xlsx via /api/classes/import-create", async () => {
    mockState.currentUser = {
      userId: "teacher_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    };

    // Placeholder className without form override -> 400
    const placeholderBuf = await buildSampleRosterWorkbook();
    const badFd = new FormData();
    badFd.append(
      "file",
      new Blob([new Uint8Array(placeholderBuf)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      "chua-dien-ten-lop.xlsx"
    );
    const badRes = await importCreatePost(
      new Request("http://localhost/api/classes/import-create", { method: "POST", body: badFd })
    );
    expect(badRes.status).toBe(400);

    // Filled className in Excel -> 201 and creates Classroom + ClassRosterEntry rows
    const filledBuf = await buildSampleRosterWorkbook({
      className: "12A9 Văn",
      grade: "12",
      academicYear: "2025-2026",
    });
    const okFd = new FormData();
    okFd.append(
      "file",
      new Blob([new Uint8Array(filledBuf)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      "12a9.xlsx"
    );
    const okRes = await importCreatePost(
      new Request("http://localhost/api/classes/import-create", { method: "POST", body: okFd })
    );
    expect(okRes.status).toBe(201);
    const body = await okRes.json();
    expect(body.classroom.name).toBe("12A9 Văn");
    expect(body.classroom.grade).toBe("12");
    expect(body.classroom.classCode).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
    expect(body.importedCount).toBe(3);
  });

  it("generates 200 unique 5-char passwords and builds formatted credentials workbook", async () => {
    const pwds = generateUniqueFiveCharPasswords(200);
    expect(pwds).toHaveLength(200);
    expect(new Set(pwds).size).toBe(200);
    for (const p of pwds) {
      expect(p).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    }

    const buf = await buildStudentCredentialsWorkbook({
      className: "12A1 Toán",
      classCode: "AZ8K2P",
      entries: [
        {
          orderIndex: 1,
          fullName: "Lê Minh Hoàng",
          loginId: "az8k2p-01",
          password: pwds[0],
          status: "Tạo mới",
          note: "Lớp trưởng",
        },
      ],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("TaiKhoanHocSinh")!;
    expect(String(ws.getCell("A1").value)).toContain("12A1 TOÁN");
    expect((ws.views[0] as { ySplit?: number } | undefined)?.ySplit).toBe(4);
    expect(ws.getCell("C5").numFmt).toBe("@");
    expect(ws.getCell("D5").numFmt).toBe("@");
    expect(ws.getCell("D5").value).toBe(pwds[0]);
    expect(ws.getCell("D5").font?.bold).toBe(true);
    expect(ws.getCell("D5").border?.top?.style).toBe("thin");
  });

  it("generates 5-char passwords via POST /api/classes/[id]/roster/generate-passwords (unbound_only & all)", async () => {
    // Pre-bind entry_1 to an existing student
    mockState.users.set("student_existing", {
      id: "student_existing",
      fullName: "Lê Minh Hoàng",
      email: "hoang@student.local",
      phone: "0911222333",
      passwordHash: "old_hash",
      role: "STUDENT",
    });
    const e1 = mockState.rosterEntries.get("entry_1")!;
    e1.studentId = "student_existing";
    e1.boundAt = new Date();

    // Non-owner teacher gets 403
    mockState.currentUser = { userId: "teacher_other", role: "TEACHER", fullName: "Thầy Khác" };
    const forbiddenRes = await generatePasswordsPost(
      new Request("http://localhost/api/classes/cls_1/roster/generate-passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "unbound_only" }),
      }),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(forbiddenRes.status).toBe(403);

    // Owner teacher in unbound_only mode creates account only for entry_2
    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    const unboundRes = await generatePasswordsPost(
      new Request("http://localhost/api/classes/cls_1/roster/generate-passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "unbound_only" }),
      }),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(unboundRes.status).toBe(200);
    expect(unboundRes.headers.get("X-Generated-Count")).toBe("1");
    expect(unboundRes.headers.get("Content-Type")).toContain("spreadsheetml.sheet");
    expect(mockState.users.get("student_existing")!.passwordHash).toBe("old_hash");
    expect(mockState.rosterEntries.get("entry_2")!.studentId).toBeTruthy();

    const wb1 = new ExcelJS.Workbook();
    await wb1.xlsx.load(await unboundRes.arrayBuffer());
    const ws1 = wb1.getWorksheet("TaiKhoanHocSinh")!;
    expect(ws1.getCell("D5").value).toBe("(Giữ nguyên)");
    expect(ws1.getCell("E5").value).toBe("Đã có tài khoản");
    expect(ws1.getCell("C6").value).toBe("az8k2p-02");
    expect(String(ws1.getCell("D6").value)).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);

    // Owner teacher in all mode regenerates password for both entries
    const allRes = await generatePasswordsPost(
      new Request("http://localhost/api/classes/cls_1/roster/generate-passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "all" }),
      }),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(allRes.status).toBe(200);
    expect(allRes.headers.get("X-Generated-Count")).toBe("2");
    expect(mockState.users.get("student_existing")!.passwordHash).toMatch(/^hashed:[A-HJ-NP-Z2-9]{5}$/);

    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(await allRes.arrayBuffer());
    const ws2 = wb2.getWorksheet("TaiKhoanHocSinh")!;
    expect(String(ws2.getCell("D5").value)).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(String(ws2.getCell("D6").value)).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(ws2.getCell("D5").value).not.toBe(ws2.getCell("D6").value);
  });

  it("parses split Họ đệm + Tên columns, multi-sheet workbooks, and skips summary footer rows", () => {
    const coverWs = XLSX.utils.aoa_to_sheet([["BÌA HỒ SƠ LỚP HỌC"], ["Không có danh sách ở trang này"]]);
    const rosterWs = XLSX.utils.aoa_to_sheet([
      ["SỞ GD&ĐT HÀ NỘI"],
      ["TRƯỜNG THPT CHUYÊN"],
      ["Tên lớp:", "11A5 Sinh"],
      ["STT", "Họ và tên đệm", "Tên HS", "SĐT", "Ngày sinh"],
      [1, "Nguyễn Thị", "Mai", "0912000111", "01/02/2009"],
      [2, "Trần Văn", "Hùng", "0988777666", "12/08/2009"],
      ["", "Tổng số học sinh:", "2", "", ""],
      ["", "Giáo viên chủ nhiệm", "", "", ""],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, coverWs, "Bia");
    XLSX.utils.book_append_sheet(wb, rosterWs, "DanhSach");
    const buf = Buffer.from(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));

    const meta = parseRosterWorkbookWithMeta(buf);
    expect(meta.className).toBe("11A5 Sinh");
    expect(meta.rows).toEqual([
      { fullName: "Nguyễn Thị Mai", phone: "0912000111", dateOfBirth: "01/02/2009", note: null },
      { fullName: "Trần Văn Hùng", phone: "0988777666", dateOfBirth: "12/08/2009", note: null },
    ]);
  });

  it("creates an empty class via /api/classes/import-create when Tên lớp is provided in blank 50-row frame", async () => {
    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    const blankWithNameBuf = await buildSampleRosterWorkbook({
      className: "10A8 Tin",
      grade: "10",
      includeSampleRows: false,
    });
    const fd = new FormData();
    fd.append(
      "file",
      new Blob([new Uint8Array(blankWithNameBuf)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      "khung-trong-10a8.xlsx"
    );

    const res = await importCreatePost(
      new Request("http://localhost/api/classes/import-create", { method: "POST", body: fd })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.classroom.name).toBe("10A8 Tin");
    expect(body.classroom.grade).toBe("10");
    expect(body.importedCount).toBe(0);
  });

  it("returns completed vs missing exam report in JSON and 2-sheet Excel via /api/classes/[id]/exam-report", async () => {
    mockState.exams.set("exam_1", {
      id: "exam_1",
      slug: "de-toan-1",
      title: "Kiểm tra Chương 1",
      teacherId: "teacher_1",
      totalPoints: 10,
      isPublished: true,
      durationMinutes: 45,
      openAt: null,
      closeAt: null,
      classIds: ["cls_1"],
    });
    mockState.exams.set("exam_2", {
      id: "exam_2",
      slug: "de-toan-2",
      title: "Đề giữa kỳ 1",
      teacherId: "teacher_1",
      totalPoints: 10,
      isPublished: true,
      durationMinutes: 60,
      openAt: null,
      closeAt: null,
      classIds: ["cls_1"],
    });

    // entry_1 completed exam_1 (kicked) and missed exam_2; entry_2 completed none
    mockState.examAttempts.set("att_1", {
      id: "att_1",
      examId: "exam_1",
      rosterEntryId: "entry_1",
      studentId: null,
      status: "GRADED",
      attemptNumber: 1,
      totalScore: 8.5,
      submittedAt: new Date("2026-12-17T10:00:00Z"),
      violationCount: 1,
      logs: [{ details: "[BỊ KICK] Thoát toàn màn hình" }],
    });

    // Non-owner teacher gets 403
    mockState.currentUser = { userId: "teacher_other", role: "TEACHER", fullName: "Thầy Khác" };
    const forbidden = await examReportGet(
      new Request("http://localhost/api/classes/cls_1/exam-report"),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(forbidden.status).toBe(403);

    // Owner gets JSON report
    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    const jsonRes = await examReportGet(
      new Request("http://localhost/api/classes/cls_1/exam-report"),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(jsonRes.status).toBe(200);
    const data = await jsonRes.json();
    expect(data.classroom.name).toBe("12A1 Toán");
    expect(data.exams).toHaveLength(2);
    expect(data.students).toHaveLength(2);
    expect(data.students[0].completedCount).toBe(1);
    expect(data.students[0].completedExams[0].score).toBe(8.5);
    expect(data.students[0].completedExams[0].wasKicked).toBe(true);
    expect(data.students[0].missingExams.map((m: { title: string }) => m.title)).toEqual(["Đề giữa kỳ 1"]);
    expect(data.students[1].completedCount).toBe(0);
    expect(data.students[1].missingExams).toHaveLength(2);

    // Owner gets 2-sheet Excel report
    const xlsxRes = await examReportGet(
      new Request("http://localhost/api/classes/cls_1/exam-report?format=xlsx"),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get("Content-Type")).toContain("spreadsheetml.sheet");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await xlsxRes.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(["TongHopTheoHocSinh", "MaTranDiem"]);
    const ws1 = wb.getWorksheet("TongHopTheoHocSinh")!;
    expect(String(ws1.getCell("D5").value)).toContain("Kiểm tra Chương 1: 8.5/10 (Bị kick)");
    expect(String(ws1.getCell("E5").value)).toContain("Đề giữa kỳ 1");
    const ws2 = wb.getWorksheet("MaTranDiem")!;
    expect(ws2.getCell("C5").value).toBe(8.5);
    expect(ws2.getCell("D5").value).toBe("Chưa làm");
  });

  it("builds blank-name/blank-score Excel via buildQuickAccountsWorkbook and creates quick accounts via POST /api/classes/quick-accounts", async () => {
    const wbBuf = await buildQuickAccountsWorkbook({
      className: "11A1",
      classCode: "K9P3M2",
      entries: [
        { orderIndex: 1, loginId: "11a1_01", password: "ABC23" },
        { orderIndex: 2, loginId: "11a1_02", password: "XYZ89" },
      ],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(wbBuf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("TaiKhoanVaDiem")!;
    expect(ws).toBeTruthy();
    expect(ws.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    expect(ws.getCell("A4").value).toBe("STT");
    expect(ws.getCell("B4").value).toBe("Họ và tên");
    expect(ws.getCell("C4").value).toBe("Tài khoản");
    expect(ws.getCell("D4").value).toBe("Mật khẩu");
    expect(ws.getCell("E4").value).toBe("Điểm");
    expect(ws.getCell("F4").value).toBe("Ghi chú");
    expect(ws.getCell("A5").value).toBe(1);
    expect(ws.getCell("B5").value).toBe("");
    expect(ws.getCell("C5").value).toBe("11a1_01");
    expect(ws.getCell("C5").numFmt).toBe("@");
    expect(ws.getCell("D5").value).toBe("ABC23");
    expect(ws.getCell("D5").numFmt).toBe("@");
    expect(ws.getCell("E5").value).toBe("");
    expect(ws.getCell("F5").value).toBe("");

    // Student forbidden -> 403
    mockState.currentUser = { userId: "student_1", role: "STUDENT", fullName: "HS" };
    const forbidden = await quickAccountsPost(
      new Request("http://localhost/api/classes/quick-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className: "11A1", count: 5 }),
      })
    );
    expect(forbidden.status).toBe(403);

    // Invalid count -> 400
    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    const badCount = await quickAccountsPost(
      new Request("http://localhost/api/classes/quick-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className: "11A1", count: 121 }),
      })
    );
    expect(badCount.status).toBe(400);

    // Create new class + 5 quick accounts
    const createRes = await quickAccountsPost(
      new Request("http://localhost/api/classes/quick-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className: "11A1 Toán", count: 5 }),
      })
    );
    expect(createRes.status).toBe(200);
    expect(createRes.headers.get("Content-Type")).toContain("spreadsheetml.sheet");
    const newClassId = createRes.headers.get("X-Class-Id")!;
    expect(newClassId).toBeTruthy();
    expect(createRes.headers.get("X-Class-Code")).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
    expect(createRes.headers.get("X-Generated-Count")).toBe("5");

    const wbCreated = new ExcelJS.Workbook();
    await wbCreated.xlsx.load(await createRes.arrayBuffer());
    const wsCreated = wbCreated.getWorksheet("TaiKhoanVaDiem")!;
    expect(wsCreated.getCell("B5").value).toBe("");
    expect(wsCreated.getCell("E5").value).toBe("");
    expect(wsCreated.getCell("C5").value).toBe("11a1toan_01");
    expect(String(wsCreated.getCell("D5").value)).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(wsCreated.getCell("C9").value).toBe("11a1toan_05");

    // Append 3 more accounts onto the existing classId -> starts at STT 6
    const appendRes = await quickAccountsPost(
      new Request("http://localhost/api/classes/quick-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId: newClassId, count: 3 }),
      })
    );
    expect(appendRes.status).toBe(200);
    expect(appendRes.headers.get("X-Generated-Count")).toBe("3");
    const wbAppend = new ExcelJS.Workbook();
    await wbAppend.xlsx.load(await appendRes.arrayBuffer());
    const wsAppend = wbAppend.getWorksheet("TaiKhoanVaDiem")!;
    expect(wsAppend.getCell("A5").value).toBe(6);
    expect(wsAppend.getCell("C5").value).toBe("11a1toan_06");
    expect(wsAppend.getCell("B5").value).toBe("");
    expect(wsAppend.getCell("E5").value).toBe("");
  });

  it("parses quick-account names workbook skipping blank/placeholder/summary rows and throwing on missing headers", async () => {
    const wbBuf = await buildQuickAccountsWorkbook({
      className: "11A1",
      classCode: "K9P3M2",
      entries: [
        { orderIndex: 1, loginId: "11a1_01", password: "ABC23" },
        { orderIndex: 2, loginId: "11a1_02", password: "XYZ89" },
        { orderIndex: 3, loginId: "11a1_03", password: "QWE45" },
        { orderIndex: 4, loginId: "11a1_04", password: "RTY67" },
      ],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(wbBuf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("TaiKhoanVaDiem")!;
    ws.getCell("B5").value = "Nguyễn Văn An";
    ws.getCell("F5").value = "Lớp trưởng";
    ws.getCell("B6").value = "  Trần Thị Bình  ";
    ws.getCell("B7").value = "<Điền họ và tên>";
    ws.getCell("B8").value = "";
    const summaryRow = ws.getRow(9);
    summaryRow.getCell(2).value = "Tổng số: 4";
    summaryRow.getCell(3).value = "summary_row";
    const editedOut = await wb.xlsx.writeBuffer();
    const parsed = parseQuickAccountNamesWorkbook(
      Buffer.isBuffer(editedOut) ? editedOut : Buffer.from(editedOut)
    );
    expect(parsed).toEqual([
      { loginId: "11a1_01", fullName: "Nguyễn Văn An", note: "Lớp trưởng" },
      { loginId: "11a1_02", fullName: "Trần Thị Bình", note: null },
    ]);

    const badWs = XLSX.utils.aoa_to_sheet([["STT", "Ghi chú"], [1, "Không có cột"]]);
    const badWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(badWb, badWs, "Sheet1");
    const badBuf = Buffer.from(XLSX.write(badWb, { type: "buffer", bookType: "xlsx" }));
    expect(() => parseQuickAccountNamesWorkbook(badBuf)).toThrow(/Tài khoản/);
  });

  it("PATCH /api/auth/me validates input, syncs student roster name, updates password, and re-signs cookie", async () => {
    mockState.currentUser = null;
    const unauthRes = await mePatch(
      new Request("http://localhost/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Nguyễn Văn A" }),
      })
    );
    expect(unauthRes.status).toBe(401);

    mockState.users.set("stu_1", {
      id: "stu_1",
      fullName: "Học sinh 01",
      email: "11a1_01",
      phone: null,
      passwordHash: "hashed:OLD23",
      role: "STUDENT",
    });
    mockState.rosterEntries.set("entry_1", {
      id: "entry_1",
      classId: "cls_1",
      orderIndex: 1,
      fullName: "Học sinh 01",
      phone: null,
      dateOfBirth: null,
      note: null,
      studentId: "stu_1",
      boundAt: new Date(),
      reverifyRequestedAt: null,
    });
    mockState.currentUser = { userId: "stu_1", role: "STUDENT", fullName: "Học sinh 01" };

    const emptyRes = await mePatch(
      new Request("http://localhost/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    );
    expect(emptyRes.status).toBe(400);

    const badNameRes = await mePatch(
      new Request("http://localhost/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "A" }),
      })
    );
    expect(badNameRes.status).toBe(400);

    const wrongPwdRes = await mePatch(
      new Request("http://localhost/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: "WRONG", newPassword: "NewPass99" }),
      })
    );
    expect(wrongPwdRes.status).toBe(400);

    const shortPwdRes = await mePatch(
      new Request("http://localhost/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: "OLD23", newPassword: "123" }),
      })
    );
    expect(shortPwdRes.status).toBe(400);

    const updateRes = await mePatch(
      new Request("http://localhost/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: "  Nguyễn Minh Anh  ",
          currentPassword: "OLD23",
          newPassword: "NewPass99",
        }),
      })
    );
    expect(updateRes.status).toBe(200);
    const updateBody = await updateRes.json();
    expect(updateBody.user.fullName).toBe("Nguyễn Minh Anh");
    expect(updateBody.message).toBe("Đã cập nhật thông tin tài khoản.");
    expect(mockState.users.get("stu_1")?.passwordHash).toBe("hashed:NewPass99");
    expect(mockState.rosterEntries.get("entry_1")?.fullName).toBe("Nguyễn Minh Anh");

    const sessionCookie = updateRes.cookies.get("azota_session")?.value;
    expect(sessionCookie).toBeTruthy();
    const verifiedToken = await verifySessionToken(sessionCookie!);
    expect(verifiedToken).toMatchObject({
      userId: "stu_1",
      role: "STUDENT",
      fullName: "Nguyễn Minh Anh",
    });
  });

  it("PATCH and DELETE /api/classes/[id]/roster/[entryId] syncs bound User name and unlinks ExamAttempt", async () => {
    mockState.classrooms.set("cls_1", {
      id: "cls_1",
      name: "11A1",
      grade: "11",
      academicYear: "2025-2026",
      classCode: "ABC123",
      teacherId: "teacher_1",
      createdAt: new Date(),
    });
    mockState.users.set("stu_1", {
      id: "stu_1",
      fullName: "Học sinh 01",
      email: "11a1_01",
      phone: null,
      passwordHash: "hashed:ABC23",
      role: "STUDENT",
    });
    mockState.rosterEntries.set("entry_1", {
      id: "entry_1",
      classId: "cls_1",
      orderIndex: 1,
      fullName: "Học sinh 01",
      phone: null,
      dateOfBirth: null,
      note: null,
      studentId: "stu_1",
      boundAt: new Date(),
      reverifyRequestedAt: null,
    });
    mockState.examAttempts.set("att_1", {
      id: "att_1",
      examId: "ex_1",
      rosterEntryId: "entry_1",
      studentId: "stu_1",
      status: "GRADED",
      attemptNumber: 1,
      totalScore: 9,
      submittedAt: new Date(),
      violationCount: 0,
      logs: [],
    });

    mockState.currentUser = { userId: "teacher_other", role: "TEACHER", fullName: "Thầy B" };
    const forbidden = await rosterEntryPatch(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "Lê Hoàng Nam" }),
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(forbidden.status).toBe(403);

    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    const patched = await rosterEntryPatch(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: "  Lê Hoàng Nam  ", note: "Tổ trưởng" }),
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(patched.status).toBe(200);
    const patchBody = await patched.json();
    expect(patchBody.entry).toMatchObject({
      id: "entry_1",
      fullName: "Lê Hoàng Nam",
      note: "Tổ trưởng",
      studentId: "stu_1",
    });
    expect(mockState.users.get("stu_1")?.fullName).toBe("Lê Hoàng Nam");

    const deleted = await rosterEntryDelete(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ ok: true });
    expect(mockState.rosterEntries.has("entry_1")).toBe(false);
    expect(mockState.examAttempts.get("att_1")?.rosterEntryId).toBeNull();
  });

  it("POST /api/classes/[id]/roster/sync-names batch-syncs matched loginIds and reports skipped/unmatched", async () => {
    mockState.classrooms.set("cls_1", {
      id: "cls_1",
      name: "11A1",
      grade: "11",
      academicYear: "2025-2026",
      classCode: "ABC123",
      teacherId: "teacher_1",
      createdAt: new Date(),
    });
    mockState.users.set("stu_1", {
      id: "stu_1",
      fullName: "Học sinh 01 (11A1)",
      email: "11a1_01",
      phone: null,
      passwordHash: "hashed:ABC23",
      role: "STUDENT",
    });
    mockState.users.set("stu_2", {
      id: "stu_2",
      fullName: "Trần Thị Bình",
      email: "11a1_02",
      phone: null,
      passwordHash: "hashed:XYZ89",
      role: "STUDENT",
    });
    mockState.rosterEntries.set("entry_1", {
      id: "entry_1",
      classId: "cls_1",
      orderIndex: 1,
      fullName: "Học sinh 01 (11A1)",
      phone: null,
      dateOfBirth: null,
      note: null,
      studentId: "stu_1",
      boundAt: new Date(),
      reverifyRequestedAt: null,
    });
    mockState.rosterEntries.set("entry_2", {
      id: "entry_2",
      classId: "cls_1",
      orderIndex: 2,
      fullName: "Trần Thị Bình",
      phone: null,
      dateOfBirth: null,
      note: null,
      studentId: "stu_2",
      boundAt: new Date(),
      reverifyRequestedAt: null,
    });

    mockState.currentUser = { userId: "student_1", role: "STUDENT", fullName: "HS" };
    const badForm = new FormData();
    badForm.append("file", new File([Buffer.from("not xlsx")], "bad.csv", { type: "text/csv" }));
    const studentRes = await syncNamesPost(
      new Request("http://localhost/api/classes/cls_1/roster/sync-names", {
        method: "POST",
        body: badForm,
      }),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(studentRes.status).toBe(403);

    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    const badExtRes = await syncNamesPost(
      new Request("http://localhost/api/classes/cls_1/roster/sync-names", {
        method: "POST",
        body: badForm,
      }),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(badExtRes.status).toBe(400);

    const wbBuf = await buildQuickAccountsWorkbook({
      className: "11A1",
      classCode: "ABC123",
      entries: [
        { orderIndex: 1, loginId: "11a1_01", password: "ABC23" },
        { orderIndex: 2, loginId: "11a1_02", password: "XYZ89" },
        { orderIndex: 3, loginId: "unknown_99", password: "QWE45" },
      ],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(wbBuf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("TaiKhoanVaDiem")!;
    ws.getCell("B5").value = "Nguyễn Văn An";
    ws.getCell("F5").value = "Bí thư";
    ws.getCell("B6").value = "Trần Thị Bình";
    ws.getCell("B7").value = "Học sinh lạ";
    const editedBuf = await wb.xlsx.writeBuffer();

    const fd = new FormData();
    fd.append(
      "file",
      new File(
        [Buffer.isBuffer(editedBuf) ? new Uint8Array(editedBuf) : new Uint8Array(editedBuf)],
        "tai-khoan-nhanh-ABC123.xlsx",
        { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
      )
    );
    const syncRes = await syncNamesPost(
      new Request("http://localhost/api/classes/cls_1/roster/sync-names", {
        method: "POST",
        body: fd,
      }),
      { params: Promise.resolve({ id: "cls_1" }) }
    );
    expect(syncRes.status).toBe(200);
    expect(await syncRes.json()).toEqual({
      updatedCount: 1,
      skippedCount: 2,
      unmatchedLogins: ["unknown_99"],
    });
    expect(mockState.rosterEntries.get("entry_1")?.fullName).toBe("Nguyễn Văn An");
    expect(mockState.rosterEntries.get("entry_1")?.note).toBe("Bí thư");
    expect(mockState.users.get("stu_1")?.fullName).toBe("Nguyễn Văn An");
  });

  it("resets or issues 1-click 5-char student password via POST /api/classes/[id]/roster/[entryId]/reset-password", async () => {
    mockState.currentUser = null;
    const unauth = await resetPasswordPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/reset-password", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(unauth.status).toBe(401);

    mockState.currentUser = { userId: "teacher_other", role: "TEACHER", fullName: "GV khác" };
    const forbidden = await resetPasswordPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/reset-password", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(forbidden.status).toBe(403);

    // Bound teacher guard -> 400
    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    mockState.users.set("teacher_bound", {
      id: "teacher_bound",
      fullName: "Thầy B",
      email: "gv@example.com",
      phone: null,
      passwordHash: "hashed:secret",
      role: "TEACHER",
    });
    mockState.rosterEntries.set("entry_teacher", {
      id: "entry_teacher",
      classId: "cls_1",
      orderIndex: 3,
      fullName: "Thầy B",
      phone: null,
      dateOfBirth: null,
      note: null,
      studentId: "teacher_bound",
      boundAt: new Date(),
      reverifyRequestedAt: null,
    });
    const teacherGuard = await resetPasswordPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_teacher/reset-password", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_teacher" }) }
    );
    expect(teacherGuard.status).toBe(400);

    // Unbound entry -> creates STUDENT user, assigns az8k2p-01 + 5-char password, binds entry
    const createRes = await resetPasswordPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/reset-password", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(createRes.status).toBe(200);
    const createBody = await createRes.json();
    expect(createBody.entryId).toBe("entry_1");
    expect(createBody.loginId).toBe("az8k2p-01");
    expect(createBody.password).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(mockState.rosterEntries.get("entry_1")?.studentId).toBe(createBody.studentId);
    expect(mockState.users.get(createBody.studentId)?.passwordHash).toBe(
      `hashed:${createBody.password}`
    );

    // Reset again on bound student -> reuses loginId and rotates passwordHash
    const resetAgainRes = await resetPasswordPost(
      new Request("http://localhost/api/classes/cls_1/roster/entry_1/reset-password", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "cls_1", entryId: "entry_1" }) }
    );
    expect(resetAgainRes.status).toBe(200);
    const resetAgainBody = await resetAgainRes.json();
    expect(resetAgainBody.studentId).toBe(createBody.studentId);
    expect(resetAgainBody.loginId).toBe("az8k2p-01");
    expect(resetAgainBody.password).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(mockState.users.get(createBody.studentId)?.passwordHash).toBe(
      `hashed:${resetAgainBody.password}`
    );
  });

  it("regrades all completed exam attempts with targetScale scaling via POST /api/exams/[id]/regrade", async () => {
    mockState.exams.set("ex_regrade", {
      id: "ex_regrade",
      slug: "de-regrade",
      title: "Đề Toán",
      teacherId: "teacher_1",
      totalPoints: 4,
      isPublished: true,
      durationMinutes: 45,
      openAt: null,
      closeAt: null,
      classIds: ["cls_1"],
      trueFalseScoringMode: "GRADUATED",
      scoringConfig: { targetScale: 10 },
    });
    mockState.examQuestions.set("q1", {
      id: "q1",
      examId: "ex_regrade",
      orderIndex: 1,
      type: "MCQ",
      promptHtml: "Câu 1",
      points: 2,
      options: [{ key: "A" }, { key: "B" }],
      correctAnswer: "B", // Answer key updated from A to B
    });
    mockState.examQuestions.set("q2", {
      id: "q2",
      examId: "ex_regrade",
      orderIndex: 2,
      type: "MCQ",
      promptHtml: "Câu 2",
      points: 2,
      options: [{ key: "C" }, { key: "D" }],
      correctAnswer: "C",
    });

    const future = new Date(Date.now() + 30 * 60_000);
    mockState.examAttempts.set("att_1", {
      id: "att_1",
      examId: "ex_regrade",
      rosterEntryId: "entry_1",
      studentId: "stu_1",
      status: "GRADED",
      attemptNumber: 1,
      autoScore: 5,
      manualScore: 0,
      totalScore: 5,
      submittedAt: new Date(),
      violationCount: 0,
      logs: [],
    });
    mockState.examAnswers.set("att_1:q1", {
      id: "ans_1",
      attemptId: "att_1",
      questionId: "q1",
      answerData: "B",
      isCorrect: false,
      pointsEarned: 0,
    });
    mockState.examAnswers.set("att_1:q2", {
      id: "ans_2",
      attemptId: "att_1",
      questionId: "q2",
      answerData: "C",
      isCorrect: true,
      pointsEarned: 2,
    });

    mockState.examAttempts.set("att_2", {
      id: "att_2",
      examId: "ex_regrade",
      rosterEntryId: "entry_2",
      studentId: "stu_2",
      status: "SUBMITTED",
      attemptNumber: 1,
      autoScore: 10,
      manualScore: 0,
      totalScore: 10,
      submittedAt: new Date(),
      violationCount: 0,
      logs: [],
    });
    mockState.examAnswers.set("att_2:q1", {
      id: "ans_3",
      attemptId: "att_2",
      questionId: "q1",
      answerData: "A",
      isCorrect: true,
      pointsEarned: 2,
    });
    mockState.examAnswers.set("att_2:q2", {
      id: "ans_4",
      attemptId: "att_2",
      questionId: "q2",
      answerData: "C",
      isCorrect: true,
      pointsEarned: 2,
    });

    mockState.examAttempts.set("att_3", {
      id: "att_3",
      examId: "ex_regrade",
      rosterEntryId: null,
      studentId: "stu_3",
      status: "GRADED",
      attemptNumber: 1,
      autoScore: 0,
      manualScore: 0,
      totalScore: 0,
      submittedAt: new Date(),
      violationCount: 0,
      logs: [],
    });
    mockState.examAnswers.set("att_3:q1", {
      id: "ans_5",
      attemptId: "att_3",
      questionId: "q1",
      answerData: "A",
      isCorrect: false,
      pointsEarned: 0,
    });
    mockState.examAnswers.set("att_3:q2", {
      id: "ans_6",
      attemptId: "att_3",
      questionId: "q2",
      answerData: "D",
      isCorrect: false,
      pointsEarned: 0,
    });

    // Active IN_PROGRESS attempt must not be touched by regrade
    mockState.examAttempts.set("att_live", {
      id: "att_live",
      examId: "ex_regrade",
      rosterEntryId: null,
      studentId: "stu_4",
      status: "IN_PROGRESS",
      attemptNumber: 1,
      autoScore: null,
      manualScore: null,
      totalScore: null,
      expiresAt: future,
      submittedAt: null,
      violationCount: 0,
      logs: [],
    });

    mockState.currentUser = { userId: "teacher_other", role: "TEACHER", fullName: "GV khác" };
    const forbidden = await regradePost(
      new Request("http://localhost/api/exams/ex_regrade/regrade", { method: "POST" }),
      { params: Promise.resolve({ id: "ex_regrade" }) }
    );
    expect(forbidden.status).toBe(403);

    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };
    const res = await regradePost(
      new Request("http://localhost/api/exams/ex_regrade/regrade", { method: "POST" }),
      { params: Promise.resolve({ id: "ex_regrade" }) }
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ regradedCount: 3, changedScoreCount: 2 });
    expect(mockState.examAttempts.get("att_1")?.totalScore).toBe(10);
    expect(mockState.examAttempts.get("att_2")?.totalScore).toBe(5);
    expect(mockState.examAttempts.get("att_2")?.status).toBe("GRADED");
    expect(mockState.examAttempts.get("att_3")?.totalScore).toBe(0);
    expect(mockState.examAttempts.get("att_live")?.status).toBe("IN_PROGRESS");
    expect(mockState.examAnswers.get("att_1:q1")?.isCorrect).toBe(true);
    expect(mockState.examAnswers.get("att_2:q1")?.isCorrect).toBe(false);
  });

  it("extends, reopens, and deletes an exam attempt via PATCH/DELETE /api/exams/[id]/attempts/[attemptId]", async () => {
    mockState.exams.set("ex_1", {
      id: "ex_1",
      slug: "de-1",
      title: "Đề 1",
      teacherId: "teacher_1",
      totalPoints: 10,
      isPublished: true,
      durationMinutes: 45,
      openAt: null,
      closeAt: null,
      classIds: ["cls_1"],
    });

    const initialExpires = new Date(Date.now() + 10 * 60_000);
    mockState.examAttempts.set("att_live", {
      id: "att_live",
      examId: "ex_1",
      rosterEntryId: "entry_1",
      studentId: "stu_1",
      status: "IN_PROGRESS",
      attemptNumber: 1,
      totalScore: null,
      expiresAt: initialExpires,
      submittedAt: null,
      violationCount: 0,
      logs: [],
    });
    mockState.examAttempts.set("att_done", {
      id: "att_done",
      examId: "ex_1",
      rosterEntryId: "entry_2",
      studentId: "stu_2",
      status: "GRADED",
      attemptNumber: 1,
      autoScore: 8,
      manualScore: 0,
      totalScore: 8,
      expiresAt: new Date(Date.now() - 5 * 60_000),
      submittedAt: new Date(Date.now() - 6 * 60_000),
      violationCount: 1,
      logs: [],
    });

    mockState.currentUser = { userId: "teacher_1", role: "TEACHER", fullName: "Cô Lan" };

    // Out-of-range minutes -> 400
    const badMinRes = await examAttemptPatch(
      new Request("http://localhost/api/exams/ex_1/attempts/att_live", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addMinutes: 181 }),
      }),
      { params: Promise.resolve({ id: "ex_1", attemptId: "att_live" }) }
    );
    expect(badMinRes.status).toBe(400);

    // Extend IN_PROGRESS attempt by 15 mins
    const extendRes = await examAttemptPatch(
      new Request("http://localhost/api/exams/ex_1/attempts/att_live", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addMinutes: 15 }),
      }),
      { params: Promise.resolve({ id: "ex_1", attemptId: "att_live" }) }
    );
    expect(extendRes.status).toBe(200);
    const extendBody = await extendRes.json();
    expect(extendBody.attempt.status).toBe("IN_PROGRESS");
    expect(new Date(extendBody.attempt.expiresAt).getTime()).toBe(
      initialExpires.getTime() + 15 * 60_000
    );

    // Completed attempt without reopen: true -> 400
    const blockedReopen = await examAttemptPatch(
      new Request("http://localhost/api/exams/ex_1/attempts/att_done", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addMinutes: 15 }),
      }),
      { params: Promise.resolve({ id: "ex_1", attemptId: "att_done" }) }
    );
    expect(blockedReopen.status).toBe(400);

    // Reopen completed attempt with +15 mins -> clears scores/submittedAt & sets IN_PROGRESS
    const reopenRes = await examAttemptPatch(
      new Request("http://localhost/api/exams/ex_1/attempts/att_done", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addMinutes: 15, reopen: true }),
      }),
      { params: Promise.resolve({ id: "ex_1", attemptId: "att_done" }) }
    );
    expect(reopenRes.status).toBe(200);
    const reopenBody = await reopenRes.json();
    expect(reopenBody.attempt.status).toBe("IN_PROGRESS");
    expect(reopenBody.attempt.submittedAt).toBeNull();
    expect(new Date(reopenBody.attempt.expiresAt).getTime()).toBeGreaterThan(
      Date.now() + 14 * 60_000
    );
    expect(mockState.examAttempts.get("att_done")?.totalScore).toBeNull();
    expect(mockState.examAttempts.get("att_done")?.autoScore).toBeNull();

    // Delete attempt
    const deleteRes = await examAttemptDelete(
      new Request("http://localhost/api/exams/ex_1/attempts/att_done", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "ex_1", attemptId: "att_done" }) }
    );
    expect(deleteRes.status).toBe(200);
    expect(await deleteRes.json()).toEqual({ ok: true, deletedAttemptId: "att_done" });
    expect(mockState.examAttempts.has("att_done")).toBe(false);
  });
});
