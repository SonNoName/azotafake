import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  GUEST_COOKIE_NAME,
  getGuestIdFromCookies,
  getSessionUser,
  signGuestToken,
} from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  canSubmitHomework,
  getVietnameseSubmissionStatus,
} from "@/lib/homework-grading";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const homework = await prisma.homework.findUnique({
    where: { slug },
    include: {
      teacher: { select: { fullName: true } },
      attachments: { orderBy: { orderIndex: "asc" } },
      classes: {
        include: {
          classroom: {
            select: {
              id: true,
              name: true,
              classCode: true,
              rosterEntries: {
                orderBy: { orderIndex: "asc" },
                select: {
                  id: true,
                  classId: true,
                  orderIndex: true,
                  fullName: true,
                  dateOfBirth: true,
                  note: true,
                  studentId: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!homework) {
    return NextResponse.json(
      { error: "Không tìm thấy bài tập." },
      { status: 404 }
    );
  }

  const session = await getSessionUser();
  let guestId = await getGuestIdFromCookies();
  let shouldIssueGuestCookie = false;

  if (homework.requireLogin && !session) {
    return NextResponse.json({
      homework: {
        id: homework.id,
        slug: homework.slug,
        title: homework.title,
        description: homework.description,
        deadline: homework.deadline,
        allowLateSubmission: homework.allowLateSubmission,
        requireLogin: homework.requireLogin,
        maxScore: homework.maxScore,
        teacherName: homework.teacher.fullName,
        attachments: [],
      },
      requiresAuth: true,
      currentUser: null,
      classes: [],
      boundRosterEntryId: null,
      submission: null,
      statusLabel: "Chưa nộp",
      canSubmit: { allowed: false, isLate: false },
    });
  }

  if (!session && !homework.requireLogin && !guestId) {
    guestId = crypto.randomUUID();
    shouldIssueGuestCookie = true;
  }

  let boundRosterEntryId: string | null = null;
  if (session) {
    for (const hc of homework.classes) {
      const bound = hc.classroom.rosterEntries.find(
        (r) => r.studentId === session.userId
      );
      if (bound) {
        boundRosterEntryId = bound.id;
        break;
      }
    }
  }

  let submission = null;
  if (session) {
    submission = await prisma.homeworkSubmission.findFirst({
      where: boundRosterEntryId
        ? {
            homeworkId: homework.id,
            OR: [
              { studentId: session.userId },
              { rosterEntryId: boundRosterEntryId },
            ],
          }
        : {
            homeworkId: homework.id,
            studentId: session.userId,
          },
      orderBy: { submittedAt: "desc" },
      include: {
        files: { orderBy: { orderIndex: "asc" } },
        rosterEntry: { select: { id: true, fullName: true, classId: true } },
      },
    });
  } else if (guestId) {
    submission = await prisma.homeworkSubmission.findFirst({
      where: {
        homeworkId: homework.id,
        guestToken: guestId,
      },
      orderBy: { submittedAt: "desc" },
      include: {
        files: { orderBy: { orderIndex: "asc" } },
        rosterEntry: { select: { id: true, fullName: true, classId: true } },
      },
    });
  }

  const canSubmit = canSubmitHomework(homework, submission, new Date());

  const classes = homework.classes.map((hc) => ({
    id: hc.classroom.id,
    name: hc.classroom.name,
    classCode: hc.classroom.classCode,
    rosterEntries: hc.classroom.rosterEntries.map((entry) => ({
      id: entry.id,
      classId: entry.classId,
      orderIndex: entry.orderIndex,
      fullName: entry.fullName,
      dateOfBirth: entry.dateOfBirth,
      note: entry.note,
      isBound: Boolean(entry.studentId),
      isBoundToCurrentUser: Boolean(
        session && entry.studentId === session.userId
      ),
    })),
  }));

  const response = NextResponse.json({
    homework: {
      id: homework.id,
      slug: homework.slug,
      title: homework.title,
      description: homework.description,
      deadline: homework.deadline,
      allowLateSubmission: homework.allowLateSubmission,
      requireLogin: homework.requireLogin,
      maxScore: homework.maxScore,
      teacherName: homework.teacher.fullName,
      attachments: homework.attachments,
    },
    requiresAuth: false,
    currentUser: session,
    classes,
    boundRosterEntryId,
    submission,
    statusLabel: getVietnameseSubmissionStatus(submission),
    canSubmit,
  });

  if (shouldIssueGuestCookie && guestId) {
    const token = await signGuestToken(guestId);
    response.cookies.set(GUEST_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }

  return response;
}
