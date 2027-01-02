import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import {
  canStudentViewScore,
  resolveExamMaxPoints,
} from "@/lib/exam-visibility";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Chỉ học sinh mới truy cập được bảng điều khiển này." },
        { status: 403 }
      );
    }

    const boundEntries = await prisma.classRosterEntry.findMany({
      where: { studentId: user.userId },
      include: {
        classroom: {
          include: {
            teacher: { select: { id: true, fullName: true } },
          },
        },
      },
      orderBy: { boundAt: "desc" },
    });

    const classIds = boundEntries.map((e) => e.classId);
    const classes = boundEntries.map((e) => ({
      id: e.classroom.id,
      name: e.classroom.name,
      grade: e.classroom.grade,
      academicYear: e.classroom.academicYear,
      classCode: e.classroom.classCode,
      teacherName: e.classroom.teacher.fullName,
      rosterName: e.fullName,
    }));

    if (classIds.length === 0) {
      return NextResponse.json({ classes: [], homeworks: [], exams: [] });
    }

    const now = new Date();
    await finalizeExpiredAttempts({ studentId: user.userId }, now);

    const [rawHomeworks, rawExams] = await Promise.all([
      prisma.homework.findMany({
        where: { classes: { some: { classId: { in: classIds } } } },
        orderBy: { createdAt: "desc" },
        include: {
          classes: {
            where: { classId: { in: classIds } },
            include: { classroom: { select: { id: true, name: true } } },
          },
          submissions: {
            where: { studentId: user.userId },
            orderBy: { submittedAt: "desc" },
            take: 1,
            select: {
              id: true,
              status: true,
              isLate: true,
              resubmitRequested: true,
              score: true,
              submittedAt: true,
              gradedAt: true,
            },
          },
        },
      }),
      prisma.exam.findMany({
        where: {
          isPublished: true,
          classes: { some: { classId: { in: classIds } } },
        },
        orderBy: { createdAt: "desc" },
        include: {
          classes: {
            where: { classId: { in: classIds } },
            include: { classroom: { select: { id: true, name: true } } },
          },
          attempts: {
            where: { studentId: user.userId },
            orderBy: { attemptNumber: "desc" },
            take: 1,
            select: {
              id: true,
              status: true,
              attemptNumber: true,
              totalScore: true,
              startedAt: true,
              submittedAt: true,
            },
          },
        },
      }),
    ]);

    const homeworks = rawHomeworks.map((hw) => {
      const sub = hw.submissions[0] ?? null;
      let statusLabel = "Chưa nộp";
      if (sub) {
        if (sub.resubmitRequested || sub.status === "RESUBMIT_REQUESTED") {
          statusLabel = "Yêu cầu nộp lại";
        } else if (sub.status === "GRADED") {
          statusLabel = "Đã chấm";
        } else if (sub.status === "LATE" || sub.isLate) {
          statusLabel = "Nộp muộn";
        } else {
          statusLabel = "Đã nộp";
        }
      }
      return {
        id: hw.id,
        slug: hw.slug,
        title: hw.title,
        deadline: hw.deadline,
        maxScore: hw.maxScore,
        classNames: hw.classes.map((c) => c.classroom.name),
        statusLabel,
        submissionStatus: sub?.status ?? null,
        score: sub?.status === "GRADED" ? sub.score : null,
        submittedAt: sub?.submittedAt ?? null,
      };
    });

    const exams = rawExams.map((ex) => {
      const att = ex.attempts[0] ?? null;
      let statusLabel = "Chưa làm";
      if (att) {
        if (att.status === "IN_PROGRESS") {
          statusLabel = "Đang làm dở";
        } else if (att.status === "GRADED") {
          statusLabel = "Đã chấm";
        } else {
          statusLabel = "Đã nộp";
        }
      }

      const scoreVis = att && att.status !== "IN_PROGRESS" ? canStudentViewScore(ex, now) : null;
      const canViewScore = Boolean(scoreVis?.canViewScore);

      return {
        id: ex.id,
        slug: ex.slug,
        title: ex.title,
        durationMinutes: ex.durationMinutes,
        totalPoints: resolveExamMaxPoints(ex),
        openAt: ex.openAt,
        closeAt: ex.closeAt,
        classNames: ex.classes.map((c) => c.classroom.name),
        statusLabel,
        attemptStatus: att?.status ?? null,
        totalScore: canViewScore && att ? att.totalScore : null,
        submittedAt: att?.submittedAt ?? null,
      };
    });

    return NextResponse.json({ classes, homeworks, exams });
  } catch (err) {
    console.error("GET /api/student/dashboard error:", err);
    return NextResponse.json({ error: "Không tải được dữ liệu học sinh." }, { status: 500 });
  }
}
