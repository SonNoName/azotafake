import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  generateClassCode,
  parseRosterWorkbookWithMeta,
} from "@/lib/parsers/roster-xlsx";

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền tạo lớp học." },
        { status: 403 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Yêu cầu multipart/form-data với file .xlsx." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof (file as Blob).arrayBuffer !== "function") {
      return NextResponse.json(
        { error: "Vui lòng chọn file Excel (.xlsx) để tải lên." },
        { status: 400 }
      );
    }

    const formClassName = String(formData.get("className") ?? "").trim();
    const formGrade = String(formData.get("grade") ?? "").trim();
    const formAcademicYear = String(formData.get("academicYear") ?? "").trim();

    const buffer = Buffer.from(await (file as Blob).arrayBuffer());

    let parsed;
    try {
      parsed = parseRosterWorkbookWithMeta(buffer);
    } catch (parseErr) {
      const message =
        parseErr instanceof Error
          ? parseErr.message
          : "File Excel không đúng định dạng.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const resolvedName = formClassName || parsed.className || "";
    if (!resolvedName) {
      return NextResponse.json(
        {
          error:
            "Chưa có Tên lớp. Vui lòng điền Tên lớp ở ô B2 trong file Excel hoặc nhập Tên lớp ở biểu mẫu.",
        },
        { status: 400 }
      );
    }

    let classCode = "";
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateClassCode(6);
      const exists = await prisma.classroom.findUnique({
        where: { classCode: candidate },
      });
      if (!exists) {
        classCode = candidate;
        break;
      }
    }
    if (!classCode) {
      classCode = generateClassCode(8);
    }

    const runCreate = async (tx: typeof prisma) => {
      const created = await tx.classroom.create({
        data: {
          name: resolvedName,
          grade: formGrade || parsed.grade || null,
          academicYear: formAcademicYear || parsed.academicYear || null,
          classCode,
          teacherId: user.userId,
        },
      });

      if (parsed.rows.length > 0) {
        await tx.classRosterEntry.createMany({
          data: parsed.rows.map((row, index) => ({
            classId: created.id,
            orderIndex: index + 1,
            fullName: row.fullName,
            phone: row.phone,
            dateOfBirth: row.dateOfBirth,
            note: row.note,
          })),
        });
      }

      return created;
    };

    const classroom =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction((tx) => runCreate(tx as typeof prisma))
        : await runCreate(prisma);

    return NextResponse.json(
      {
        classroom,
        importedCount: parsed.rows.length,
        preview: parsed.rows,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/classes/import-create error:", err);
    return NextResponse.json(
      { error: "Lỗi tạo lớp từ file Excel." },
      { status: 500 }
    );
  }
}
