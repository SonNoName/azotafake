import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { resolveExamMaxPoints } from "@/lib/exam-visibility";
import {
  buildClassExamReportData,
  buildClassExamReportWorkbook,
} from "@/lib/class-exam-report";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền xem báo cáo lớp." },
        { status: 403 }
      );
    }

    const { id: classId } = await context.params;
    const classroom = await prisma.classroom.findUnique({
      where: { id: classId },
      include: {
        rosterEntries: {
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            orderIndex: true,
            fullName: true,
            phone: true,
            studentId: true,
          },
        },
      },
    });

    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    const rosterEntryIds = classroom.rosterEntries.map((r) => r.id);
    const boundStudentIds = classroom.rosterEntries
      .map((r) => r.studentId)
      .filter((sid): sid is string => Boolean(sid));

    const attemptStudentFilters = [
      ...(rosterEntryIds.length > 0 ? [{ rosterEntryId: { in: rosterEntryIds } }] : []),
      ...(boundStudentIds.length > 0 ? [{ studentId: { in: boundStudentIds } }] : []),
    ];

    if (attemptStudentFilters.length > 0) {
      await finalizeExpiredAttempts({
        OR: attemptStudentFilters,
      } as unknown as Parameters<typeof finalizeExpiredAttempts>[0]);
    }

    const exams = await prisma.exam.findMany({
      where: {
        teacherId: user.userId,
        OR: [
          { classes: { some: { classId } } },
          ...(attemptStudentFilters.length > 0
            ? [
                {
                  attempts: {
                    some: {
                      status: { in: ["SUBMITTED", "GRADED"] as ("SUBMITTED" | "GRADED")[] },
                      OR: attemptStudentFilters,
                    },
                  },
                },
              ]
            : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        totalPoints: true,
        scoringConfig: true,
        isPublished: true,
        durationMinutes: true,
        openAt: true,
        closeAt: true,
      },
    });

    const examIds = exams.map((e) => e.id);

    const attempts =
      examIds.length > 0 && attemptStudentFilters.length > 0
        ? await prisma.examAttempt.findMany({
            where: {
              examId: { in: examIds },
              status: { in: ["SUBMITTED", "GRADED"] as ("SUBMITTED" | "GRADED")[] },
              OR: attemptStudentFilters,
            },
            select: {
              id: true,
              examId: true,
              rosterEntryId: true,
              studentId: true,
              status: true,
              attemptNumber: true,
              totalScore: true,
              submittedAt: true,
              violationCount: true,
              logs: {
                select: { details: true },
              },
            },
          })
        : [];

    const report = buildClassExamReportData({
      classroom: {
        id: classroom.id,
        name: classroom.name,
        grade: classroom.grade,
        academicYear: classroom.academicYear,
        classCode: classroom.classCode,
      },
      rosterEntries: classroom.rosterEntries,
      exams: exams.map((e) => ({
        ...e,
        totalPoints: resolveExamMaxPoints(e),
      })),
      attempts,
    });

    const format = new URL(req.url).searchParams.get("format");
    if (format === "xlsx") {
      const buffer = await buildClassExamReportWorkbook(report);
      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="bao-cao-lam-de-${classroom.classCode}.xlsx"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json(report);
  } catch (err) {
    console.error("GET /api/classes/[id]/exam-report error:", err);
    return NextResponse.json(
      { error: "Lỗi tải báo cáo làm đề của lớp." },
      { status: 500 }
    );
  }
}
