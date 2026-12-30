import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  GUEST_COOKIE_NAME,
  getGuestIdFromCookies,
  getSessionUser,
  signGuestToken,
  verifyPassword,
} from "@/lib/auth";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { prisma } from "@/lib/db";
import { buildAttemptOrder } from "@/lib/exam-shuffle";
import { stripSecretsForInProgress } from "@/lib/exam-visibility";
import type { QuestionType } from "@/lib/types/exam";

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = (await req.json().catch(() => ({}))) as {
    password?: string;
    rosterEntryId?: string;
    guestName?: string;
  };

  const exam = await prisma.exam.findUnique({
    where: { slug },
    include: {
      sections: { orderBy: { orderIndex: "asc" } },
      questions: { orderBy: { orderIndex: "asc" } },
      classes: { select: { classId: true } },
    },
  });
  if (!exam || !exam.isPublished) {
    return NextResponse.json({ error: "Không tìm thấy bài thi." }, { status: 404 });
  }

  const session = await getSessionUser();
  let guestId = await getGuestIdFromCookies();
  let issueCookie = false;
  if (exam.requireLogin && !session) {
    return NextResponse.json({ error: "Vui lòng đăng nhập để làm bài." }, { status: 401 });
  }
  if (!session && !guestId) {
    guestId = crypto.randomUUID();
    issueCookie = true;
  }
  const owner = session ? { studentId: session.userId } : { guestToken: guestId! };
  const actorKey = session ? `stu:${session.userId}` : `gst:${guestId!}`;

  const now = new Date();
  const respond = async (payload: unknown, status = 200) => {
    const res = NextResponse.json(payload, { status });
    if (issueCookie && guestId) {
      res.cookies.set(GUEST_COOKIE_NAME, await signGuestToken(guestId), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return res;
  };

  const buildPayload = (a: {
    id: string;
    examCode: string;
    expiresAt: Date;
    startedAt: Date;
    questionOrder: unknown;
    optionOrder: unknown;
    flaggedQuestionIds: unknown;
    attemptNumber: number;
    violationCount?: number;
    answers: Array<{ questionId: string; answerData: unknown }>;
  }) => {
    const safe = stripSecretsForInProgress(exam.questions);
    const byId = new Map(safe.map((q) => [q.id, q]));
    const order = (a.questionOrder as string[]).filter((id) => byId.has(id));
    return {
      attemptId: a.id,
      attemptNumber: a.attemptNumber,
      examCode: a.examCode,
      expiresAt: a.expiresAt,
      serverNow: new Date().toISOString(),
      questionOrder: order,
      optionOrder: a.optionOrder,
      flaggedQuestionIds: a.flaggedQuestionIds,
      violationCount: a.violationCount ?? 0,
      answers: Object.fromEntries(a.answers.map((x) => [x.questionId, x.answerData])),
      exam: {
        id: exam.id,
        title: exam.title,
        mode: exam.mode,
        sourceFileUrl: exam.sourceFileKey
          ? `/api/files/${exam.sourceFileKey.split("/").map(encodeURIComponent).join("/")}`
          : null,
        enableSupervision: exam.enableSupervision,
        blockCopyPaste: exam.blockCopyPaste,
        requireWebcam: exam.requireWebcam,
      },
      sections: exam.sections.map((s) => ({
        id: s.id,
        title: s.title,
        passageHtml: s.passageHtml,
        orderIndex: s.orderIndex,
      })),
      questions: order.map((id) => byId.get(id)!),
    };
  };

  // Lazily finalize any expired in-progress attempts before counting maxAttempts
  await finalizeExpiredAttempts({ examId: exam.id, ...owner }, now);

  const txResult = await prisma.$transaction(async (tx) => {
    const rawClient = tx as unknown as {
      $queryRaw?: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
    };
    if (typeof rawClient?.$queryRaw === "function") {
      await rawClient.$queryRaw`SELECT id FROM "Exam" WHERE id = ${exam.id} FOR SHARE`;
      await rawClient.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`start:${exam.id}:${actorKey}`}))`;
    }

    const attempts = await tx.examAttempt.findMany({
      where: { examId: exam.id, ...owner },
      orderBy: { attemptNumber: "asc" },
      include: { answers: { select: { questionId: true, answerData: true } } },
    });
    const active = attempts.find((a) => a.status === "IN_PROGRESS" && a.expiresAt > now);
    if (active) {
      return { kind: "resumed" as const, attempt: active };
    }

    if (exam.openAt && now < exam.openAt) {
      return { kind: "error" as const, error: "Bài thi chưa mở.", status: 403 };
    }
    if (exam.closeAt && now > exam.closeAt) {
      return { kind: "error" as const, error: "Bài thi đã đóng.", status: 403 };
    }
    if (exam.passwordHash) {
      const ok = body.password ? await verifyPassword(body.password, exam.passwordHash) : false;
      if (!ok) {
        return { kind: "error" as const, error: "Mật khẩu bài thi không đúng.", status: 403 };
      }
    }
    if (exam.maxAttempts > 0 && attempts.length >= exam.maxAttempts) {
      return { kind: "error" as const, error: "Bạn đã hết số lần làm bài.", status: 403 };
    }

    let rosterEntryId: string | null = null;
    if (body.rosterEntryId) {
      const classIds = exam.classes.map((c) => c.classId);
      const entry = await tx.classRosterEntry.findUnique({ where: { id: body.rosterEntryId } });
      if (!entry || !classIds.includes(entry.classId)) {
        return { kind: "error" as const, error: "Học sinh không thuộc lớp được giao.", status: 400 };
      }
      if (entry.studentId && entry.studentId !== session?.userId) {
        return {
          kind: "error" as const,
          error: "Mục danh sách này đã được liên kết với tài khoản khác.",
          status: 403,
        };
      }
      rosterEntryId = entry.id;
    } else if (session) {
      const classIds = exam.classes.map((c) => c.classId);
      const bound = await tx.classRosterEntry.findFirst({
        where: { studentId: session.userId, classId: { in: classIds } },
      });
      rosterEntryId = bound?.id ?? null;
    }
    const guestName = session ? null : (body.guestName ?? "").trim().slice(0, 100) || null;
    if (!session && !rosterEntryId && !guestName) {
      return {
        kind: "error" as const,
        error: "Vui lòng nhập họ tên hoặc chọn tên trong danh sách lớp.",
        status: 400,
      };
    }

    const isPdfSheet = exam.mode === "PDF_SHEET";
    const order = buildAttemptOrder(
      exam.sections.map((s) => ({ id: s.id, orderIndex: s.orderIndex, keepTogether: s.keepTogether })),
      exam.questions.map((q) => ({
        id: q.id,
        sectionId: q.sectionId,
        orderIndex: q.orderIndex,
        type: q.type as QuestionType,
        options: q.options,
      })),
      isPdfSheet ? false : exam.shuffleQuestions,
      isPdfSheet ? false : exam.shuffleOptions
    );

    let expiresAt = new Date(now.getTime() + exam.durationMinutes * 60_000);
    if (exam.closeAt && exam.closeAt < expiresAt) expiresAt = exam.closeAt;

    const created = await tx.examAttempt.create({
      data: {
        examId: exam.id,
        ...owner,
        rosterEntryId,
        guestName,
        attemptNumber: attempts.length + 1,
        examCode: isPdfSheet ? "101" : order.examCode,
        startedAt: now,
        expiresAt,
        questionOrder: order.questionOrder,
        optionOrder: order.optionOrder,
        flaggedQuestionIds: [],
      },
      include: { answers: { select: { questionId: true, answerData: true } } },
    });
    return { kind: "created" as const, attempt: created };
  });

  if (txResult.kind === "error") {
    return respond({ error: txResult.error }, txResult.status);
  }
  if (txResult.kind === "resumed") {
    return respond({ resumed: true, ...buildPayload(txResult.attempt) });
  }
  return respond({ resumed: false, ...buildPayload(txResult.attempt) }, 201);
}
