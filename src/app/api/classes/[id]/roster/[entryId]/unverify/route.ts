import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ id: string; entryId: string }>;
};

export async function POST(_req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền yêu cầu xác thực lại." },
        { status: 403 }
      );
    }

    const { id: classId, entryId } = await context.params;
    const classroom = await prisma.classroom.findUnique({ where: { id: classId } });
    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json(
        { error: "Bạn không sở hữu lớp học này." },
        { status: 403 }
      );
    }

    const existingEntry = await prisma.classRosterEntry.findFirst({
      where: { id: entryId, classId },
    });
    if (!existingEntry) {
      return NextResponse.json(
        { error: "Không tìm thấy học sinh trong danh sách lớp." },
        { status: 404 }
      );
    }

    const entry = await prisma.classRosterEntry.update({
      where: { id: entryId },
      data: {
        studentId: null,
        boundAt: null,
        reverifyRequestedAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true, entry });
  } catch (err) {
    console.error("POST /api/classes/[id]/roster/[entryId]/unverify error:", err);
    return NextResponse.json({ error: "Lỗi yêu cầu xác thực lại." }, { status: 500 });
  }
}
