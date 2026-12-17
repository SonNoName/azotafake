import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (session.role !== "TEACHER") {
    return NextResponse.json(
      { error: "Chỉ giáo viên mới có quyền yêu cầu nộp lại bài." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const submission = await prisma.homeworkSubmission.findUnique({
    where: { id },
    include: {
      homework: { select: { id: true, teacherId: true } },
    },
  });

  if (!submission) {
    return NextResponse.json(
      { error: "Không tìm thấy bài nộp." },
      { status: 404 }
    );
  }
  if (submission.homework.teacherId !== session.userId) {
    return NextResponse.json(
      { error: "Bạn không có quyền thao tác trên bài nộp này." },
      { status: 403 }
    );
  }

  let teacherComment = submission.teacherComment;
  try {
    const body = await req.json();
    if (typeof body?.teacherComment === "string" && body.teacherComment.trim()) {
      teacherComment = body.teacherComment.trim();
    }
  } catch {
    // Empty body is valid for resubmit requests
  }

  const updated = await prisma.homeworkSubmission.update({
    where: { id },
    data: {
      resubmitRequested: true,
      status: "RESUBMIT_REQUESTED",
      teacherComment,
    },
    include: {
      files: { orderBy: { orderIndex: "asc" } },
    },
  });

  return NextResponse.json({ submission: updated });
}
