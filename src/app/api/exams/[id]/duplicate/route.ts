import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  const user = await getSessionUser();
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  const { id } = await ctx.params;
  const source = await prisma.exam.findFirst({
    where: { id, teacherId: user.userId },
    include: {
      sections: { orderBy: { orderIndex: "asc" } },
      questions: { orderBy: { orderIndex: "asc" } },
      classes: true,
    },
  });

  if (!source) {
    return NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 });
  }

  try {
    const duplicated = await prisma.$transaction(async (tx) => {
      const slug = crypto.randomBytes(5).toString("hex");
      const created = await tx.exam.create({
        data: {
          slug,
          title: `${source.title} (Bản sao)`,
          description: source.description,
          teacherId: user.userId,
          folderId: source.folderId,
          mode: source.mode,
          sourceFileKey: source.sourceFileKey,
          requireLogin: source.requireLogin,
          passwordHash: source.passwordHash,
          openAt: source.openAt,
          closeAt: source.closeAt,
          durationMinutes: source.durationMinutes,
          maxAttempts: source.maxAttempts,
          shuffleQuestions: source.mode === "PDF_SHEET" ? false : source.shuffleQuestions,
          shuffleOptions: source.mode === "PDF_SHEET" ? false : source.shuffleOptions,
          trueFalseScoringMode: source.trueFalseScoringMode,
          scoringConfig: source.scoringConfig ?? undefined,
          showScoreMode: source.showScoreMode,
          showAnswerMode: source.showAnswerMode,
          minScoreToViewAnswer: source.minScoreToViewAnswer,
          hideWrongAnswers: source.hideWrongAnswers,
          enableSupervision: source.enableSupervision,
          blockCopyPaste: source.blockCopyPaste,
          requireWebcam: false,
          totalPoints: source.totalPoints,
          isPublished: false,
        },
      });

      const sectionMap = new Map<string, string>();
      for (const sec of source.sections) {
        const clonedSec = await tx.examSection.create({
          data: {
            examId: created.id,
            title: sec.title,
            passageHtml: sec.passageHtml,
            keepTogether: sec.keepTogether,
            orderIndex: sec.orderIndex,
          },
        });
        sectionMap.set(sec.id, clonedSec.id);
      }

      if (source.questions.length > 0) {
        await tx.examQuestion.createMany({
          data: source.questions.map((q) => ({
            examId: created.id,
            sectionId: q.sectionId ? sectionMap.get(q.sectionId) ?? null : null,
            orderIndex: q.orderIndex,
            type: q.type,
            promptHtml: q.promptHtml,
            points: q.points,
            options: q.options ?? undefined,
            correctAnswer: q.correctAnswer ?? undefined,
            explanationHtml: q.explanationHtml,
          })),
        });
      }

      if (source.classes.length > 0) {
        await tx.examClass.createMany({
          data: source.classes.map((c) => ({
            examId: created.id,
            classId: c.classId,
          })),
        });
      }

      return created;
    });

    return NextResponse.json(
      { id: duplicated.id, slug: duplicated.slug },
      { status: 201 }
    );
  } catch (err) {
    console.error("Duplicate exam error:", err);
    return NextResponse.json(
      { error: "Không thể tạo bản sao đề thi." },
      { status: 500 }
    );
  }
}
