import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }

    const { id } = await context.params;
    const classroom = await prisma.classroom.findUnique({
      where: { id },
      include: {
        teacher: {
          select: { id: true, fullName: true },
        },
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
    });

    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }

    if (user.role === "TEACHER" && classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không có quyền truy cập lớp học này." }, { status: 403 });
    }

    if (user.role === "STUDENT") {
      const sanitizedEntries = classroom.rosterEntries.map((e) => ({
        id: e.id,
        classId: e.classId,
        orderIndex: e.orderIndex,
        fullName: e.fullName,
        dateOfBirth: e.dateOfBirth,
        note: e.note,
        isBound: e.studentId !== null,
        isMe: e.studentId === user.userId,
        boundAt: e.boundAt,
        reverifyRequestedAt: e.reverifyRequestedAt,
      }));
      return NextResponse.json({
        classroom: {
          id: classroom.id,
          name: classroom.name,
          grade: classroom.grade,
          academicYear: classroom.academicYear,
          classCode: classroom.classCode,
          teacher: classroom.teacher,
          rosterEntries: sanitizedEntries,
        },
      });
    }

    return NextResponse.json({ classroom });
  } catch (err) {
    console.error("GET /api/classes/[id] error:", err);
    return NextResponse.json({ error: "Lỗi tải thông tin lớp học." }, { status: 500 });
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json({ error: "Chỉ giáo viên mới có quyền chỉnh sửa lớp." }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await prisma.classroom.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (existing.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    const body = await req.json();
    const data: { name?: string; grade?: string | null; academicYear?: string | null } = {};
    if (body.name !== undefined) {
      const trimmed = String(body.name).trim();
      if (!trimmed) {
        return NextResponse.json({ error: "Tên lớp không được để trống." }, { status: 400 });
      }
      data.name = trimmed;
    }
    if (body.grade !== undefined) {
      data.grade = body.grade ? String(body.grade).trim() : null;
    }
    if (body.academicYear !== undefined) {
      data.academicYear = body.academicYear ? String(body.academicYear).trim() : null;
    }

    const classroom = await prisma.classroom.update({
      where: { id },
      data,
    });

    return NextResponse.json({ classroom });
  } catch (err) {
    console.error("PATCH /api/classes/[id] error:", err);
    return NextResponse.json({ error: "Lỗi cập nhật lớp học." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json({ error: "Chỉ giáo viên mới có quyền xóa lớp." }, { status: 403 });
    }

    const { id } = await context.params;
    const existing = await prisma.classroom.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (existing.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    await prisma.classroom.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/classes/[id] error:", err);
    return NextResponse.json({ error: "Lỗi xóa lớp học." }, { status: 500 });
  }
}
