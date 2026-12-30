import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, hashPassword } from "@/lib/auth";
import {
  normalizeQuestionsShortAnswers,
  validateExamForPublish,
} from "@/lib/grading";
import type { ExamScoringConfig, QuestionType } from "@/lib/types/exam";

type Ctx = { params: Promise<{ id: string }> };

function stableJson(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  const keys = Object.keys(v as Record<string, unknown>).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

async function loadOwned(id: string, userId: string) {
  return prisma.exam.findFirst({ where: { id, teacherId: userId } });
}

export async function GET(_req: Request, ctx: Ctx) {
  const user = await getSessionUser();
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }
  const { id } = await ctx.params;
  const exam = await prisma.exam.findFirst({
    where: { id, teacherId: user.userId },
    include: {
      sections: { orderBy: { orderIndex: "asc" } },
      questions: { orderBy: { orderIndex: "asc" } },
      classes: true,
      _count: { select: { attempts: true } },
    },
  });
  if (!exam) return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });

  let mismatchedPdfAttempts: Array<{
    id: string;
    examCode: string;
    studentName: string | null;
    startedAt: Date;
  }> = [];
  if (exam.mode === "PDF_SHEET" && exam._count.attempts > 0) {
    const attempts = await prisma.examAttempt.findMany({
      where: { examId: id },
      select: {
        id: true,
        examCode: true,
        guestName: true,
        startedAt: true,
        questionOrder: true,
        optionOrder: true,
        student: { select: { fullName: true } },
        rosterEntry: { select: { fullName: true } },
      },
      orderBy: { startedAt: "desc" },
      take: 200,
    });
    const canonicalOrder = exam.questions.map((q) => q.id);
    for (const att of attempts) {
      const qOrder = Array.isArray(att.questionOrder) ? (att.questionOrder as string[]) : [];
      const qMismatch =
        qOrder.length !== canonicalOrder.length ||
        canonicalOrder.some((qid, idx) => qOrder[idx] !== qid);
      const optMap =
        att.optionOrder && typeof att.optionOrder === "object" && !Array.isArray(att.optionOrder)
          ? (att.optionOrder as Record<string, string[]>)
          : {};
      const optMismatch = exam.questions.some((q) => {
        if (q.type !== "MCQ" || !Array.isArray(q.options)) return false;
        const expected = (q.options as Array<{ key: string }>).map((o) => o.key);
        const actual = optMap[q.id];
        return Array.isArray(actual) && expected.some((k, idx) => actual[idx] !== k);
      });
      if (qMismatch || optMismatch) {
        mismatchedPdfAttempts.push({
          id: att.id,
          examCode: att.examCode,
          studentName: att.student?.fullName ?? att.rosterEntry?.fullName ?? att.guestName ?? null,
          startedAt: att.startedAt,
        });
      }
    }
  }

  const { passwordHash, ...rest } = exam;
  return NextResponse.json({
    exam: {
      ...rest,
      hasPassword: !!passwordHash,
      attemptCount: exam._count.attempts,
      mismatchedPdfAttempts,
    },
  });
}

const SIMPLE = [
  "title", "description", "folderId", "mode", "sourceFileKey", "requireLogin",
  "durationMinutes", "maxAttempts", "shuffleQuestions", "shuffleOptions",
  "trueFalseScoringMode", "scoringConfig", "showScoreMode", "showAnswerMode",
  "minScoreToViewAnswer", "hideWrongAnswers", "enableSupervision",
  "blockCopyPaste", "totalPoints", "isPublished",
];

export async function PUT(req: Request, ctx: Ctx) {
  const user = await getSessionUser();
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }
  const { id } = await ctx.params;
  if (!(await loadOwned(id, user.userId))) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }
  try {
    const b = await req.json();
    const normalizedIncomingQuestions = Array.isArray(b.questions)
      ? normalizeQuestionsShortAnswers(b.questions)
      : null;

    if (normalizedIncomingQuestions) {
      const ALLOWED_TYPES = new Set(["MCQ", "TRUE_FALSE", "SHORT_ANSWER"]);
      if (normalizedIncomingQuestions.some((q: any) => !ALLOWED_TYPES.has(q?.type))) {
        return NextResponse.json(
          { error: "Đề thi chỉ hỗ trợ 3 dạng: Trắc nghiệm, Đúng/Sai và Trả lời ngắn (không hỗ trợ Tự luận)." },
          { status: 400 }
        );
      }
    }
    if ("folderId" in b) {
      const folderId =
        typeof b.folderId === "string" && b.folderId.trim()
          ? b.folderId.trim()
          : null;
      if (folderId) {
        const ownedFolder = await prisma.folder.findFirst({
          where: { id: folderId, teacherId: user.userId, type: "EXAM" },
          select: { id: true },
        });
        if (!ownedFolder) {
          return NextResponse.json(
            { error: "Thư mục không hợp lệ hoặc không thuộc quyền sở hữu." },
            { status: 403 }
          );
        }
      }
      b.folderId = folderId;
    }

    const passwordHash =
      "password" in b
        ? b.password
          ? await hashPassword(String(b.password))
          : null
        : undefined;

    await prisma.$transaction(async (tx) => {
      try {
        await tx.$queryRaw`SELECT id FROM "Exam" WHERE id = ${id} FOR UPDATE`;
      } catch {
        // Fallback for unit-test mocks without $queryRaw
      }

      const existing = await tx.exam.findFirst({
        where: { id, teacherId: user.userId },
        include: {
          questions: { orderBy: { orderIndex: "asc" } },
          _count: { select: { attempts: true } },
        },
      });
      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      const attemptCount = existing._count.attempts;
      const requestedStructuralChange =
        Array.isArray(b.sections) ||
        Array.isArray(b.questions) ||
        ("mode" in b && b.mode !== existing.mode) ||
        ("sourceFileKey" in b && (b.sourceFileKey ?? null) !== (existing.sourceFileKey ?? null)) ||
        ("trueFalseScoringMode" in b &&
          b.trueFalseScoringMode !== existing.trueFalseScoringMode) ||
        ("scoringConfig" in b &&
          stableJson(b.scoringConfig ?? null) !== stableJson(existing.scoringConfig ?? null));

      if (attemptCount > 0 && requestedStructuralChange) {
        throw new Error("HAS_ATTEMPTS");
      }

      const effectiveMode =
        attemptCount > 0
          ? existing.mode
          : b.mode === "PDF_SHEET"
            ? "PDF_SHEET"
            : b.mode === "PARSED"
              ? "PARSED"
              : existing.mode;
      const effectiveSourceFileKey =
        attemptCount > 0
          ? existing.sourceFileKey
          : "sourceFileKey" in b
            ? (b.sourceFileKey ?? null)
            : existing.sourceFileKey;
      const effectiveScoringConfig = (
        attemptCount > 0
          ? existing.scoringConfig
          : "scoringConfig" in b
            ? b.scoringConfig
            : existing.scoringConfig
      ) as ExamScoringConfig | null;
      const effectiveTfMode =
        attemptCount > 0
          ? existing.trueFalseScoringMode
          : b.trueFalseScoringMode ??
            effectiveScoringConfig?.trueFalseMode ??
            existing.trueFalseScoringMode;
      const effectiveDuration =
        "durationMinutes" in b
          ? b.durationMinutes === "" || b.durationMinutes === null || b.durationMinutes === undefined
            ? existing.durationMinutes
            : Number(b.durationMinutes)
          : existing.durationMinutes;
      const effectiveOpenAt = "openAt" in b ? (b.openAt ? new Date(b.openAt) : null) : existing.openAt;
      const effectiveCloseAt = "closeAt" in b ? (b.closeAt ? new Date(b.closeAt) : null) : existing.closeAt;
      const effectiveShowScoreMode = "showScoreMode" in b ? b.showScoreMode : existing.showScoreMode;
      const effectiveShowAnswerMode = "showAnswerMode" in b ? b.showAnswerMode : existing.showAnswerMode;
      const effectivePublished = "isPublished" in b ? !!b.isPublished : existing.isPublished;
      const effectiveTitle = "title" in b ? b.title : existing.title;
      const effectiveQuestions =
        normalizedIncomingQuestions ??
        existing.questions.map((q) => ({
          type: q.type as QuestionType,
          points: q.points,
          options: q.options,
          correctAnswer: q.correctAnswer,
        }));

      const validation = validateExamForPublish({
        title: effectiveTitle,
        mode: effectiveMode,
        sourceFileKey: effectiveSourceFileKey,
        durationMinutes: effectiveDuration,
        openAt: effectiveOpenAt,
        closeAt: effectiveCloseAt,
        showScoreMode: effectiveShowScoreMode,
        showAnswerMode: effectiveShowAnswerMode,
        isPublished: effectivePublished,
        scoringConfig: effectiveScoringConfig,
        trueFalseScoringMode: effectiveTfMode,
        questions: effectiveQuestions,
      });
      if (!validation.ok) {
        const err = new Error(validation.error ?? "Dữ liệu đề thi không hợp lệ.");
        (err as Error & { statusCode?: number }).statusCode = 400;
        throw err;
      }

      const data: Record<string, unknown> = { requireWebcam: false };
      for (const k of SIMPLE) {
        if (k in b) data[k] = b[k];
      }
      if (typeof data.title === "string") {
        data.title = data.title.trim();
      }
      if (effectiveMode === "PDF_SHEET") {
        data.shuffleQuestions = false;
        data.shuffleOptions = false;
      }
      if (attemptCount > 0) {
        delete data.mode;
        delete data.sourceFileKey;
        delete data.trueFalseScoringMode;
        delete data.scoringConfig;
        delete data.totalPoints;
      }
      if ("maxAttempts" in b && b.maxAttempts !== undefined && b.maxAttempts !== null) {
        data.maxAttempts = Number.isFinite(Number(b.maxAttempts))
          ? Math.max(0, Math.floor(Number(b.maxAttempts)))
          : 1;
      }
      if ("durationMinutes" in b && Number.isFinite(effectiveDuration) && effectiveDuration >= 1) {
        data.durationMinutes = Math.floor(effectiveDuration);
      }
      if ("openAt" in b) data.openAt = effectiveOpenAt;
      if ("closeAt" in b) data.closeAt = effectiveCloseAt;
      if (passwordHash !== undefined) data.passwordHash = passwordHash;
      if (data.scoringConfig === null) data.scoringConfig = undefined;

      await tx.exam.update({ where: { id }, data });

      if (attemptCount === 0 && (Array.isArray(b.sections) || normalizedIncomingQuestions)) {
        await tx.examQuestion.deleteMany({ where: { examId: id } });
        await tx.examSection.deleteMany({ where: { examId: id } });
        const idMap = new Map<string, string>();
        const incomingSections = effectiveMode === "PDF_SHEET" ? [] : (b.sections ?? []);
        for (const s of incomingSections) {
          const sec = await tx.examSection.create({
            data: {
              examId: id,
              title: s.title ?? "",
              passageHtml: s.passageHtml ?? null,
              keepTogether: s.keepTogether ?? true,
              orderIndex: s.orderIndex ?? 0,
            },
          });
          if (s.tempId) idMap.set(s.tempId, sec.id);
          if (s.id) idMap.set(s.id, sec.id);
        }
        const qs: any[] = normalizedIncomingQuestions ?? [];
        if (qs.length) {
          await tx.examQuestion.createMany({
            data: qs.map((q, i) => ({
              examId: id,
              sectionId: q.sectionTempId
                ? idMap.get(q.sectionTempId) ?? null
                : q.sectionId
                  ? idMap.get(q.sectionId) ?? null
                  : null,
              orderIndex: q.orderIndex ?? i,
              type: q.type,
              promptHtml: q.promptHtml ?? "",
              points: Number(q.points) || 0,
              options: q.options ?? undefined,
              correctAnswer: q.correctAnswer ?? undefined,
              explanationHtml: q.explanationHtml ?? null,
            })),
          });
        }
      }
      if (Array.isArray(b.classIds)) {
        await tx.examClass.deleteMany({ where: { examId: id } });
        const owned = await tx.classroom.findMany({
          where: { id: { in: b.classIds }, teacherId: user.userId },
          select: { id: true },
        });
        if (owned.length) {
          await tx.examClass.createMany({
            data: owned.map((c) => ({ examId: id, classId: c.id })),
          });
        }
      }
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
    }
    if (err instanceof Error && err.message === "HAS_ATTEMPTS") {
      return NextResponse.json(
        {
          error:
            "Đề đã có bài làm, không thể thay đổi câu hỏi, đáp án, tệp đề hoặc cấu hình điểm. Vui lòng tạo bản sao để chỉnh sửa.",
          code: "HAS_ATTEMPTS",
        },
        { status: 409 }
      );
    }
    if (err instanceof Error && (err as Error & { statusCode?: number }).statusCode === 400) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error(err);
    return NextResponse.json({ error: "Không thể cập nhật đề thi." }, { status: 500 });
  }
}

export const PATCH = PUT;

export async function DELETE(_req: Request, ctx: Ctx) {
  const user = await getSessionUser();
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }
  const { id } = await ctx.params;
  if (!(await loadOwned(id, user.userId))) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }
  await prisma.exam.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
