import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { buildSampleRosterWorkbook } from "@/lib/parsers/roster-xlsx";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(req: Request, context: RouteContext) {
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const withStudents =
    searchParams.get("withStudents") === "1" ||
    searchParams.get("withStudents") === "true";

  if (withStudents) {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền xuất danh sách lớp." },
        { status: 403 }
      );
    }

    const classroom = await prisma.classroom.findUnique({
      where: { id },
      include: {
        rosterEntries: {
          orderBy: { orderIndex: "asc" },
        },
      },
    });

    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    const buffer = await buildSampleRosterWorkbook({
      className: classroom.name,
      grade: classroom.grade ?? undefined,
      academicYear: classroom.academicYear ?? undefined,
      classCode: classroom.classCode,
      includeSampleRows: false,
      students: classroom.rosterEntries.map((e) => ({
        fullName: e.fullName,
        phone: e.phone,
        dateOfBirth: e.dateOfBirth,
        note: e.note,
      })),
    });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="danh-sach-lop-${classroom.classCode}.xlsx"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }

  const classroom = await prisma.classroom
    .findUnique({ where: { id } })
    .catch(() => null);

  const buffer = await buildSampleRosterWorkbook(
    classroom
      ? {
          className: classroom.name,
          grade: classroom.grade ?? undefined,
          academicYear: classroom.academicYear ?? undefined,
          classCode: classroom.classCode,
        }
      : {}
  );

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="mau-danh-sach-lop-${classroom?.classCode ?? "azota"}.xlsx"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
