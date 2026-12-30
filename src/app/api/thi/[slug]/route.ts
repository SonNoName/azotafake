import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { filterAttemptResultForViewer } from "@/lib/exam-visibility";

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
    return NextResponse.json({
      exam: info,
      serverNow: now.toISOString(),
      requiresAuth: true,
      classes: [],
      activeAttempt: null,
      attemptsUsed: 0,
      finishedAttempts: [],
    });
  }

  const owner = session
    ? { studentId: session.userId }
    : guestId
      ? { guestToken: guestId }
      : null;
  let activeAttempt: { id: string; expiresAt: Date } | null = null;
  let attemptsUsed = 0;
  let finished: Array<{
    id: string;
    attemptNumber: number;
    status: string;
    startedAt: Date;
    submittedAt: Date | null;
    canViewScore: boolean;
    totalScore: number | null;
    maxPoints: number;
    scoreHiddenReason: string | null;
  }> = [];
  if (owner) {
    await finalizeExpiredAttempts({ examId: exam.id, ...owner }, now);
    const attempts = await prisma.examAttempt.findMany({
      where: { examId: exam.id, ...owner },
      orderBy: { attemptNumber: "asc" },
      select: {
        id: true,
        examCode: true,
        attemptNumber: true,
        status: true,
        startedAt: true,
        expiresAt: true,
        submittedAt: true,
        autoScore: true,
        manualScore: true,
        totalScore: true,
        violationCount: true,
      },
    });
    attemptsUsed = attempts.length;
    const act = attempts.find((a) => a.status === "IN_PROGRESS" && a.expiresAt > now);
    activeAttempt = act ? { id: act.id, expiresAt: act.expiresAt } : null;
    if (session) {
      finished = attempts
        .filter((a) => a.status !== "IN_PROGRESS" || a.expiresAt <= now)
        .sort((a, b) => {
          const tA = (a.submittedAt ?? a.startedAt).getTime();
          const tB = (b.submittedAt ?? b.startedAt).getTime();
          if (tB !== tA) return tB - tA;
          return b.attemptNumber - a.attemptNumber;
        })
        .map((a) => {
          const vis = filterAttemptResultForViewer(
            {
              id: exam.id,
              title: exam.title,
              mode: exam.mode,
              totalPoints: exam.totalPoints,
              closeAt: exam.closeAt,
              showScoreMode: exam.showScoreMode,
              showAnswerMode: exam.showAnswerMode,
              minScoreToViewAnswer: exam.minScoreToViewAnswer,
              hideWrongAnswers: exam.hideWrongAnswers,
              questions: [],
            },
            {
              id: a.id,
              examCode: a.examCode,
              attemptNumber: a.attemptNumber,
              status: a.status,
              startedAt: a.startedAt,
              expiresAt: a.expiresAt,
              submittedAt: a.submittedAt,
              autoScore: a.autoScore,
              manualScore: a.manualScore,
              totalScore: a.totalScore,
              violationCount: a.violationCount,
              answers: [],
            },
            now
          );
          return {
            id: a.id,
            attemptNumber: a.attemptNumber,
            status: a.status,
            startedAt: a.startedAt,
            submittedAt: a.submittedAt,
            canViewScore: vis.canViewScore,
            totalScore: vis.totalScore,
            maxPoints: vis.maxPoints,
            scoreHiddenReason: vis.scoreHiddenReason,
          };
        });
    }
  }

  const classIds = exam.classes.map((c) => c.classroom.id);
  const rosterByClassId = new Map<
    string,
    Array<{ id: string; classId: string; orderIndex: number; fullName: string; studentId: string | null }>
  >();

  if (classIds.length > 0) {
    let entriesToUse: Array<{
      id: string;
      classId: string;
      orderIndex: number;
      fullName: string;
      studentId: string | null;
    }> | null = null;

    if (session) {
      const boundEntries = await prisma.classRosterEntry.findMany({
        where: { classId: { in: classIds }, studentId: session.userId },
        orderBy: { orderIndex: "asc" },
        select: { id: true, classId: true, orderIndex: true, fullName: true, studentId: true },
      });
      if (boundEntries.length > 0) {
        entriesToUse = boundEntries;
      }
    }

    if (!entriesToUse) {
      entriesToUse = await prisma.classRosterEntry.findMany({
        where: { classId: { in: classIds } },
        orderBy: { orderIndex: "asc" },
        select: { id: true, classId: true, orderIndex: true, fullName: true, studentId: true },
      });
    }

    for (const entry of entriesToUse) {
      const list = rosterByClassId.get(entry.classId);
      if (list) list.push(entry);
      else rosterByClassId.set(entry.classId, [entry]);
    }
  }

  return NextResponse.json({
    exam: info,
    serverNow: now.toISOString(),
    requiresAuth: false,
    currentUser: session ? { userId: session.userId, role: session.role } : null,
    classes: exam.classes.map((c) => ({
      id: c.classroom.id,
      name: c.classroom.name,
      rosterEntries: rosterByClassId.get(c.classroom.id) ?? [],
    })),
    activeAttempt,
    attemptsUsed,
    finishedAttempts: finished,
  });
}
