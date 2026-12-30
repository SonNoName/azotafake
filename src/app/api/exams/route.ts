import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser, hashPassword } from "@/lib/auth";
import {
  applyTypeScoringConfig,
  normalizeQuestionsShortAnswers,
  validateExamForPublish,
} from "@/lib/grading";
import type { ExamScoringConfig } from "@/lib/types/exam";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }
  const exams = await prisma.exam.findMany({
    where: { teacherId: user.userId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { questions: true, attempts: true } } },
  });
  return NextResponse.json({
    exams: exams.map((e) => ({ ...e, passwordHash: undefined, hasPassword: !!e.passwordHash })),
  });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }
  try {
    const b = await req.json();
    if (!b.title || typeof b.title !== "string") {
      return NextResponse.json({ error: "Thiếu tiêu đề đề thi." }, { status: 400 });
    }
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
    const mode = b.mode === "PDF_SHEET" ? "PDF_SHEET" : "PARSED";
    const scoringConfig: ExamScoringConfig | null = b.scoringConfig ?? null;
    let questions: any[] = normalizeQuestionsShortAnswers(
      Array.isArray(b.questions) ? b.questions : []
    );
    const ALLOWED_TYPES = new Set(["MCQ", "TRUE_FALSE", "SHORT_ANSWER"]);
    if (questions.some((q) => !ALLOWED_TYPES.has(q?.type))) {
      return NextResponse.json(
        { error: "Đề thi chỉ hỗ trợ 3 dạng: Trắc nghiệm, Đúng/Sai và Trả lời ngắn (không hỗ trợ Tự luận)." },
        { status: 400 }
      );
    }
    if (scoringConfig?.byType && b.applyScoring) {
      questions = applyTypeScoringConfig(questions, scoringConfig);
    }
    const rawDuration =
      b.durationMinutes === undefined || b.durationMinutes === null || b.durationMinutes === ""
        ? 45
        : Number(b.durationMinutes);
    const trueFalseScoringMode = b.trueFalseScoringMode ?? scoringConfig?.trueFalseMode ?? "GRADUATED";
    const isPublished = !!b.isPublished;
    const validation = validateExamForPublish({
      title: b.title,
      mode,
      sourceFileKey: b.sourceFileKey ?? null,
      durationMinutes: rawDuration,
      openAt: b.openAt ?? null,
      closeAt: b.closeAt ?? null,
      showScoreMode: b.showScoreMode ?? "AFTER_SUBMIT",
      showAnswerMode: b.showAnswerMode ?? "AFTER_SUBMIT",
      isPublished,
      scoringConfig,
      trueFalseScoringMode,
      questions,
    });
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error, details: validation.fieldErrors },
        { status: 400 }
      );
    }

    const shuffleQuestions = mode === "PDF_SHEET" ? false : !!b.shuffleQuestions;
    const shuffleOptions = mode === "PDF_SHEET" ? false : !!b.shuffleOptions;
    const sections: any[] = mode === "PDF_SHEET" ? [] : Array.isArray(b.sections) ? b.sections : [];
    const passwordHash = b.password ? await hashPassword(String(b.password)) : null;
    const slug = crypto.randomBytes(5).toString("hex");

    const exam = await prisma.$transaction(async (tx) => {
      const created = await tx.exam.create({
        data: {
          slug,
          title: b.title.trim(),
          description: b.description ?? null,
          teacherId: user.userId,
          folderId,
          mode,
          sourceFileKey: b.sourceFileKey ?? null,
          requireLogin: b.requireLogin ?? true,
          passwordHash,
          openAt: b.openAt ? new Date(b.openAt) : null,
          closeAt: b.closeAt ? new Date(b.closeAt) : null,
          durationMinutes: Math.max(1, Math.floor(rawDuration)),
          maxAttempts:
            b.maxAttempts !== undefined && b.maxAttempts !== null && Number.isFinite(Number(b.maxAttempts))
              ? Math.max(0, Math.floor(Number(b.maxAttempts)))
              : 1,
          shuffleQuestions,
          shuffleOptions,
          trueFalseScoringMode,
          scoringConfig: (scoringConfig as any) ?? undefined,
          showScoreMode: b.showScoreMode ?? "AFTER_SUBMIT",
          showAnswerMode: b.showAnswerMode ?? "AFTER_SUBMIT",
          minScoreToViewAnswer: b.minScoreToViewAnswer ?? null,
          hideWrongAnswers: !!b.hideWrongAnswers,
          enableSupervision: b.enableSupervision ?? true,
          blockCopyPaste: b.blockCopyPaste ?? true,
          requireWebcam: false,
          totalPoints: Number(b.totalPoints) || 10,
          isPublished,
        },
      });
      const idMap = new Map<string, string>();
      for (const s of sections) {
        const sec = await tx.examSection.create({
          data: {
            examId: created.id,
            title: s.title ?? "",
            passageHtml: s.passageHtml ?? null,
            keepTogether: s.keepTogether ?? true,
            orderIndex: s.orderIndex ?? 0,
          },
        });
        if (s.tempId) idMap.set(s.tempId, sec.id);
      }
      if (questions.length) {
        await tx.examQuestion.createMany({
          data: questions.map((q, i) => ({
            examId: created.id,
            sectionId: q.sectionTempId ? idMap.get(q.sectionTempId) ?? null : null,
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
      if (Array.isArray(b.classIds) && b.classIds.length) {
        const owned = await tx.classroom.findMany({
          where: { id: { in: b.classIds }, teacherId: user.userId },
          select: { id: true },
        });
        await tx.examClass.createMany({
          data: owned.map((c) => ({ examId: created.id, classId: c.id })),
        });
      }
      return created;
    });
    return NextResponse.json({ id: exam.id, slug: exam.slug }, { status: 201 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Không thể tạo đề thi." }, { status: 500 });
  }
}
