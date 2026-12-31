import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

type RouteContext = {
  params: Promise<{ id: string; entryId: string }>;
};

async function verifyOwnedRosterEntry(classId: string, entryId: string) {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 }),
    };
  }
  if (user.role !== "TEACHER") {
    return {
      error: NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền chỉnh sửa danh sách lớp." },
        { status: 403 }
      ),
    };
  }

  const classroom = await prisma.classroom.findUnique({ where: { id: classId } });
  if (!classroom) {
    return {
      error: NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 }),
    };
  }
  if (classroom.teacherId !== user.userId) {
    return {
      error: NextResponse.json(
        { error: "Bạn không sở hữu lớp học này." },
        { status: 403 }
      ),
    };
  }

  const entry = await prisma.classRosterEntry.findFirst({
    where: { id: entryId, classId },
  });
  if (!entry) {
    return {
      error: NextResponse.json(
        { error: "Không tìm thấy học sinh trong danh sách lớp." },
        { status: 404 }
      ),
    };
  }

  return { entry };
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { id: classId, entryId } = await context.params;
    const access = await verifyOwnedRosterEntry(classId, entryId);
    if (access.error) return access.error;

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json(
          { error: "Dữ liệu gửi lên không hợp lệ." },
          { status: 400 }
        );
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: "Dữ liệu gửi lên không hợp lệ." },
        { status: 400 }
      );
    }

    if (typeof body.fullName !== "string") {
      return NextResponse.json(
        { error: "Vui lòng nhập họ và tên học sinh." },
        { status: 400 }
      );
    }
    const fullName = body.fullName.trim();
    if (fullName.length < 2 || fullName.length > 80) {
      return NextResponse.json(
        { error: "Họ và tên phải có từ 2 đến 80 ký tự." },
        { status: 400 }
      );
    }

    let nextNote: string | null | undefined = undefined;
    if (body.note !== undefined) {
      if (body.note === null) {
        nextNote = null;
      } else if (typeof body.note === "string") {
        nextNote = body.note.trim() || null;
      } else {
        return NextResponse.json(
          { error: "Ghi chú không hợp lệ." },
          { status: 400 }
        );
      }
    }

    const { entry } = access;
    const runUpdate = async (tx: typeof prisma) => {
      const updated = await tx.classRosterEntry.update({
        where: { id: entry.id },
        data: {
          fullName,
          ...(nextNote !== undefined ? { note: nextNote } : {}),
        },
      });

      if (entry.studentId) {
        await tx.user.update({
          where: { id: entry.studentId },
          data: { fullName },
        });
      }

      return updated;
    };

    const updatedEntry =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction((tx) => runUpdate(tx as typeof prisma))
        : await runUpdate(prisma);

    return NextResponse.json({
      entry: {
        id: updatedEntry.id,
        orderIndex: updatedEntry.orderIndex,
        fullName: updatedEntry.fullName,
        note: updatedEntry.note,
        studentId: updatedEntry.studentId,
      },
    });
  } catch (err) {
    console.error("PATCH /api/classes/[id]/roster/[entryId] error:", err);
    return NextResponse.json(
      { error: "Lỗi cập nhật thông tin học sinh." },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const { id: classId, entryId } = await context.params;
    const access = await verifyOwnedRosterEntry(classId, entryId);
    if (access.error) return access.error;

    const { entry } = access;
    const runDelete = async (tx: typeof prisma) => {
      if (typeof tx.examAttempt?.updateMany === "function") {
        await tx.examAttempt.updateMany({
          where: { rosterEntryId: entry.id },
          data: { rosterEntryId: null },
        });
      }
      if (typeof tx.homeworkSubmission?.updateMany === "function") {
        await tx.homeworkSubmission.updateMany({
          where: { rosterEntryId: entry.id },
          data: { rosterEntryId: null },
        });
      }
      await tx.classRosterEntry.delete({
        where: { id: entry.id },
      });
    };

    if (typeof prisma.$transaction === "function") {
      await prisma.$transaction((tx) => runDelete(tx as typeof prisma));
    } else {
      await runDelete(prisma);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/classes/[id]/roster/[entryId] error:", err);
    return NextResponse.json(
      { error: "Lỗi xóa học sinh khỏi lớp." },
      { status: 500 }
    );
  }
}
