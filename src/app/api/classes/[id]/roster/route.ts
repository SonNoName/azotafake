import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json({ error: "Chỉ giáo viên mới có quyền thêm học sinh." }, { status: 403 });
    }

    const { id: classId } = await context.params;
    const classroom = await prisma.classroom.findUnique({ where: { id: classId } });
    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    const body = await req.json();
    const fullName = String(body.fullName ?? "").trim();
    if (!fullName) {
      return NextResponse.json({ error: "Vui lòng nhập họ và tên học sinh." }, { status: 400 });
    }

    const rawPhone = body.phone ? String(body.phone).replace(/\D/g, "") : "";
    const phone = rawPhone.length > 0 ? rawPhone : null;
    const dateOfBirth = body.dateOfBirth ? String(body.dateOfBirth).trim() || null : null;
    const note = body.note ? String(body.note).trim() || null : null;

    const lastEntry = await prisma.classRosterEntry.findFirst({
      where: { classId },
      orderBy: { orderIndex: "desc" },
    });
    const nextOrder = (lastEntry?.orderIndex ?? 0) + 1;

    const entry = await prisma.classRosterEntry.create({
      data: {
        classId,
        orderIndex: nextOrder,
        fullName,
        phone,
        dateOfBirth,
        note,
      },
    });

    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    console.error("POST /api/classes/[id]/roster error:", err);
    return NextResponse.json({ error: "Lỗi thêm học sinh vào danh sách lớp." }, { status: 500 });
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json({ error: "Chỉ giáo viên mới có quyền xóa học sinh." }, { status: 403 });
    }

    const { id: classId } = await context.params;
    const classroom = await prisma.classroom.findUnique({ where: { id: classId } });
    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    const url = new URL(req.url);
    const entryId = url.searchParams.get("entryId")?.trim();
    if (!entryId) {
      return NextResponse.json({ error: "Thiếu mã học sinh cần xóa." }, { status: 400 });
    }

    const entry = await prisma.classRosterEntry.findFirst({
      where: { id: entryId, classId },
    });
    if (!entry) {
      return NextResponse.json({ error: "Không tìm thấy học sinh trong lớp." }, { status: 404 });
    }

    await prisma.classRosterEntry.delete({ where: { id: entryId } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/classes/[id]/roster error:", err);
    return NextResponse.json({ error: "Lỗi xóa học sinh khỏi lớp." }, { status: 500 });
  }
}
