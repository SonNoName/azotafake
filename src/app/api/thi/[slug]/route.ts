import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const exam = await prisma.exam.findUnique({
    where: { slug },
    include: {
      teacher: { select: { fullName: true } },
      classes: {
        include: {
          classroom: {
            select: {
              id: true,
              name: true,
              rosterEntries: {
                orderBy: { orderIndex: "asc" },
                select: { id: true, classId: true, orderIndex: true, fullName: true, studentId: true },
              },
            },
          },
        },
      },
    },
  });
  if (!exam || !exam.isPublished) {
    return NextResponse.json({ error: "Không tìm thấy bài thi." }, { status: 404 });
  }

  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();
  const now = new Date();
  const status =
    exam.openAt && now < exam.openAt ? "NOT_OPEN" : exam.closeAt && now > exam.closeAt ? "CLOSED" : "OPEN";

  const info = {
    id: exam.id,
    slug: exam.slug,
    title: exam.title,
    description: exam.description,
    mode: exam.mode,
    teacherName: exam.teacher.fullName,
    durationMinutes: exam.durationMinutes,
    maxAttempts: exam.maxAttempts,
    openAt: exam.openAt,
    closeAt: exam.closeAt,
    requireLogin: exam.requireLogin,
    passwordRequired: !!exam.passwordHash,
    enableSupervision: exam.enableSupervision,
    blockCopyPaste: exam.blockCopyPaste,
    requireWebcam: exam.requireWebcam,
    totalPoints: exam.totalPoints,
    status,
  };

  if (exam.requireLogin && !session) {
    return NextResponse.json({ exam: info, requiresAuth: true, classes: [], activeAttempt: null, attemptsUsed: 0 });
  }

  const owner = session
    ? { studentId: session.userId }
    : guestId
      ? { guestToken: guestId }
      : null;
  let activeAttempt: { id: string; expiresAt: Date } | null = null;
  let attemptsUsed = 0;
  let finished: Array<{ id: string; attemptNumber: number; status: string }> = [];
  if (owner) {
    const attempts = await prisma.examAttempt.findMany({
      where: { examId: exam.id, ...owner },
      orderBy: { attemptNumber: "asc" },
      select: { id: true, attemptNumber: true, status: true, expiresAt: true },
    });
    attemptsUsed = attempts.length;
    const act = attempts.find((a) => a.status === "IN_PROGRESS" && a.expiresAt > now);
    activeAttempt = act ? { id: act.id, expiresAt: act.expiresAt } : null;
    finished = attempts.filter((a) => a.status !== "IN_PROGRESS" || a.expiresAt <= now);
  }

  return NextResponse.json({
    exam: info,
    requiresAuth: false,
    currentUser: session ? { userId: session.userId, role: session.role } : null,
    classes: exam.classes.map((c) => c.classroom),
    activeAttempt,
    attemptsUsed,
    finishedAttempts: finished,
  });
}
