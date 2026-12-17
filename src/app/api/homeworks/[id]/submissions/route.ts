import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  type VietnameseSubmissionStatus,
  getVietnameseSubmissionStatus,
} from "@/lib/homework-grading";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền xem danh sách nộp bài." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const homework = await prisma.homework.findUnique({
    where: { id },
    include: {
      attachments: { orderBy: { orderIndex: "asc" } },
      classes: {
        include: {
          classroom: {
            include: {
              rosterEntries: {
                orderBy: { orderIndex: "asc" },
                include: {
                  student: {
                    select: {
                      id: true,
                      fullName: true,
                      email: true,
                      phone: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      submissions: {
        orderBy: { submittedAt: "desc" },
        include: {
          files: { orderBy: { orderIndex: "asc" } },
          student: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
          rosterEntry: {
            select: {
              id: true,
              fullName: true,
              orderIndex: true,
              classId: true,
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
  if (homework.teacherId !== session.userId) {
    return NextResponse.json(
      { error: "Bạn không có quyền truy cập bài tập này." },
      { status: 403 }
    );
  }

  const matchedSubmissionIds = new Set<string>();
  const rows: Array<{
    key: string;
    classId: string | null;
    className: string | null;
    rosterEntryId: string | null;
    orderIndex: number;
    studentName: string;
    studentPhone: string | null;
    dateOfBirth: string | null;
    studentId: string | null;
    statusLabel: VietnameseSubmissionStatus;
    submission: (typeof homework.submissions)[number] | null;
  }> = [];

  for (const hc of homework.classes) {
    const cls = hc.classroom;
    for (const entry of cls.rosterEntries) {
      const sub =
        homework.submissions.find(
          (s) => !matchedSubmissionIds.has(s.id) && s.rosterEntryId === entry.id
        ) ||
        (entry.studentId
          ? homework.submissions.find(
              (s) =>
                !matchedSubmissionIds.has(s.id) &&
                s.studentId === entry.studentId
            )
          : undefined) ||
        null;

      if (sub) matchedSubmissionIds.add(sub.id);

      rows.push({
        key: `roster:${entry.id}`,
        classId: cls.id,
        className: cls.name,
        rosterEntryId: entry.id,
        orderIndex: entry.orderIndex,
        studentName: entry.fullName,
        studentPhone: entry.phone ?? null,
        dateOfBirth: entry.dateOfBirth ?? null,
        studentId: entry.studentId ?? null,
        statusLabel: getVietnameseSubmissionStatus(sub),
        submission: sub,
      });
    }
  }

  let extraOrder = rows.length + 1;
  for (const sub of homework.submissions) {
    if (matchedSubmissionIds.has(sub.id)) continue;
    matchedSubmissionIds.add(sub.id);

    const displayName =
      sub.rosterEntry?.fullName ||
      sub.student?.fullName ||
      sub.guestName ||
      "Học sinh tự do";

    rows.push({
      key: `submission:${sub.id}`,
      classId: sub.rosterEntry?.classId ?? null,
      className: null,
      rosterEntryId: sub.rosterEntryId ?? null,
      orderIndex: extraOrder++,
      studentName: displayName,
      studentPhone: sub.student?.phone ?? null,
      dateOfBirth: null,
      studentId: sub.studentId ?? null,
      statusLabel: getVietnameseSubmissionStatus(sub),
      submission: sub,
    });
  }

  const summary = {
    total: rows.length,
    submitted: rows.filter((r) => r.statusLabel === "Đã nộp").length,
    late: rows.filter((r) => r.statusLabel === "Nộp muộn").length,
    graded: rows.filter((r) => r.statusLabel === "Đã chấm").length,
    notSubmitted: rows.filter((r) => r.statusLabel === "Chưa nộp").length,
    resubmitRequested: rows.filter((r) => r.statusLabel === "Yêu cầu nộp lại")
      .length,
  };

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
      attachments: homework.attachments,
      classes: homework.classes.map((hc) => ({
        id: hc.classroom.id,
        name: hc.classroom.name,
        classCode: hc.classroom.classCode,
      })),
    },
    rows,
    summary,
  });
}
