import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { lockAttemptRowTx, NETWORK_GRACE_MS } from "@/lib/attempt-finalize";

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();

  const body = (await req.json().catch(() => ({}))) as {
    answers?: Record<string, unknown>;
    flaggedQuestionIds?: string[];
  };

  const result = await prisma.$transaction(async (tx) => {
    await lockAttemptRowTx(tx, id);

    const attempt = await tx.examAttempt.findUnique({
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
    if (!attempt) {
      return { error: "Không tìm thấy bài làm.", status: 404 as const };
    }

    const owns =
      (session && attempt.studentId === session.userId) ||
      (guestId && attempt.guestToken === guestId);
    if (!owns) {
      return { error: "Không có quyền.", status: 403 as const };
    }

    if (attempt.status !== "IN_PROGRESS") {
      return { error: "Bài làm đã được nộp.", status: 409 as const };
    }
    if (Date.now() > attempt.expiresAt.getTime() + NETWORK_GRACE_MS) {
      return {
        error: "Đã hết thời gian làm bài.",
        expired: true,
        status: 403 as const,
      };
    }

    const answers = body.answers ?? {};
    const ids = Object.keys(answers);
    if (ids.length > 0) {
      const valid = await tx.examQuestion.findMany({
        where: { examId: attempt.examId, id: { in: ids } },
        select: { id: true },
      });
      const validIds = new Set(valid.map((q) => q.id));
      const filteredIds = ids.filter((qid) => validIds.has(qid));
      if (filteredIds.length > 0) {
        await Promise.all(
          filteredIds.map((qid) =>
            tx.examAnswer.upsert({
              where: { attemptId_questionId: { attemptId: id, questionId: qid } },
              create: {
                attemptId: id,
                questionId: qid,
                answerData: answers[qid] as never,
              },
              update: { answerData: answers[qid] as never },
            })
          )
        );
      }
    }

    if (Array.isArray(body.flaggedQuestionIds)) {
      await tx.examAttempt.update({
        where: { id },
        data: {
          flaggedQuestionIds: body.flaggedQuestionIds.filter(
            (x) => typeof x === "string"
          ),
        },
      });
    }

    const savedAt = new Date().toISOString();
    return {
      ok: true as const,
      savedAt,
      serverVersion: savedAt,
      expiresAt: attempt.expiresAt,
      status: 200 as const,
    };
  });

  if ("error" in result) {
    return NextResponse.json(
      { error: result.error, ...(result.expired ? { expired: true } : {}) },
      { status: result.status }
    );
  }

  return NextResponse.json({
    ok: true,
    savedAt: result.savedAt,
    serverVersion: result.serverVersion,
    expiresAt: result.expiresAt,
  });
}
