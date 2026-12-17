import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { parseRosterWorkbook } from "@/lib/parsers/roster-xlsx";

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
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền nhập danh sách lớp." },
        { status: 403 }
      );
    }

    const { id: classId } = await context.params;
    const classroom = await prisma.classroom.findUnique({ where: { id: classId } });
    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    const contentType = req.headers.get("content-type") || "";
    let buffer: Buffer;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || typeof (file as Blob).arrayBuffer !== "function") {
        return NextResponse.json(
          { error: "Vui lòng chọn file Excel (.xlsx) để tải lên." },
          { status: 400 }
        );
      }
      buffer = Buffer.from(await (file as Blob).arrayBuffer());
    } else {
      buffer = Buffer.from(await req.arrayBuffer());
    }

    let rows;
    try {
      rows = parseRosterWorkbook(buffer);
    } catch (parseErr) {
      const message =
        parseErr instanceof Error ? parseErr.message : "File Excel không đúng định dạng.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "File Excel không có dòng học sinh hợp lệ nào." },
        { status: 400 }
      );
    }

    const lastEntry = await prisma.classRosterEntry.findFirst({
      where: { classId },
      orderBy: { orderIndex: "desc" },
    });
    const baseOrder = lastEntry?.orderIndex ?? 0;

    await prisma.classRosterEntry.createMany({
      data: rows.map((row, index) => ({
        classId,
        orderIndex: baseOrder + index + 1,
        fullName: row.fullName,
        phone: row.phone,
        dateOfBirth: row.dateOfBirth,
        note: row.note,
      })),
    });

    return NextResponse.json(
      {
        importedCount: rows.length,
        preview: rows,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/classes/[id]/roster/import error:", err);
    return NextResponse.json({ error: "Lỗi nhập danh sách từ Excel." }, { status: 500 });
  }
}
