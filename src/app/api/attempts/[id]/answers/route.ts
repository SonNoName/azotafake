import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const NETWORK_GRACE_MS = 30_000;

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    select: {
      id: true,
      examId: true,
      studentId: true,
      guestToken: true,
      status: true,
      expiresAt: true,
    },
  });
  if (!attempt) return NextResponse.json({ error: "Không tìm thấy bài làm." }, { status: 404 });

  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();
  const owns =
    (session && attempt.studentId === session.userId) ||
    (guestId && attempt.guestToken === guestId);
  if (!owns) return NextResponse.json({ error: "Không có quyền." }, { status: 403 });

  if (attempt.status !== "IN_PROGRESS") {
    return NextResponse.json({ error: "Bài làm đã được nộp." }, { status: 409 });
  }
  if (Date.now() > attempt.expiresAt.getTime() + NETWORK_GRACE_MS) {
    return NextResponse.json({ error: "Đã hết thời gian làm bài.", expired: true }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    answers?: Record<string, unknown>;
    flaggedQuestionIds?: string[];
  };

  const answers = body.answers ?? {};
  const ids = Object.keys(answers);
  if (ids.length > 0) {
    const valid = await prisma.examQuestion.findMany({
      where: { examId: attempt.examId, id: { in: ids } },
      select: { id: true },
    });
    const validIds = new Set(valid.map((q) => q.id));
    const filteredIds = ids.filter((qid) => validIds.has(qid));
    if (filteredIds.length === 1) {
      const qid = filteredIds[0];
      await prisma.examAnswer.upsert({
        where: { attemptId_questionId: { attemptId: id, questionId: qid } },
        create: { attemptId: id, questionId: qid, answerData: answers[qid] as never },
        update: { answerData: answers[qid] as never },
      });
    } else if (filteredIds.length > 1) {
      await prisma.$transaction(
        filteredIds.map((qid) =>
          prisma.examAnswer.upsert({
            where: { attemptId_questionId: { attemptId: id, questionId: qid } },
            create: { attemptId: id, questionId: qid, answerData: answers[qid] as never },
            update: { answerData: answers[qid] as never },
          })
        )
      );
    }
  }
  if (Array.isArray(body.flaggedQuestionIds)) {
    await prisma.examAttempt.update({
      where: { id },
      data: { flaggedQuestionIds: body.flaggedQuestionIds.filter((x) => typeof x === "string") },
    });
  }
  return NextResponse.json({ ok: true, savedAt: new Date().toISOString(), expiresAt: attempt.expiresAt });
}
