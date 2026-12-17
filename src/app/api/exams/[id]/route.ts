import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, hashPassword } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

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
    },
  });
  if (!exam) return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  const { passwordHash, ...rest } = exam;
  return NextResponse.json({ exam: { ...rest, hasPassword: !!passwordHash } });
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
    if (Array.isArray(b.questions)) {
      const ALLOWED_TYPES = new Set(["MCQ", "TRUE_FALSE", "SHORT_ANSWER"]);
      if (b.questions.some((q: any) => !ALLOWED_TYPES.has(q?.type))) {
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
    const data: Record<string, unknown> = { requireWebcam: false };
    for (const k of SIMPLE) if (k in b) data[k] = b[k];
    if ("maxAttempts" in b && b.maxAttempts !== undefined && b.maxAttempts !== null) {
      data.maxAttempts = Number.isFinite(Number(b.maxAttempts))
        ? Math.max(0, Math.floor(Number(b.maxAttempts)))
        : 1;
    }
    if ("openAt" in b) data.openAt = b.openAt ? new Date(b.openAt) : null;
    if ("closeAt" in b) data.closeAt = b.closeAt ? new Date(b.closeAt) : null;
    if ("password" in b) data.passwordHash = b.password ? await hashPassword(String(b.password)) : null;
    if (data.scoringConfig === null) data.scoringConfig = undefined;

    await prisma.$transaction(async (tx) => {
      await tx.exam.update({ where: { id }, data });
      if (Array.isArray(b.sections) || Array.isArray(b.questions)) {
        const hasAttempts = await tx.examAttempt.count({ where: { examId: id } });
        if (hasAttempts > 0 && b.forceReplace !== true) {
          throw new Error("HAS_ATTEMPTS");
        }
        await tx.examQuestion.deleteMany({ where: { examId: id } });
        await tx.examSection.deleteMany({ where: { examId: id } });
        const idMap = new Map<string, string>();
        for (const s of b.sections ?? []) {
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
        const qs: any[] = b.questions ?? [];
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
    if (err instanceof Error && err.message === "HAS_ATTEMPTS") {
      return NextResponse.json(
        { error: "Đề đã có bài làm, không thể thay đổi câu hỏi." },
        { status: 409 }
      );
    }
    console.error(err);
    return NextResponse.json({ error: "Không thể cập nhật đề thi." }, { status: 500 });
  }
}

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
