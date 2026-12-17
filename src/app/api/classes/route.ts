import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { generateClassCode } from "@/lib/parsers/roster-xlsx";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }

    if (user.role === "TEACHER") {
      const classes = await prisma.classroom.findMany({
        where: { teacherId: user.userId },
        orderBy: { createdAt: "desc" },
        include: {
          _count: {
            select: {
              rosterEntries: true,
              homeworks: true,
              exams: true,
            },
          },
          rosterEntries: {
            select: {
              id: true,
              studentId: true,
            },
          },
        },
      });

      const classrooms = classes.map((cls) => {
        const entries = Array.isArray(cls.rosterEntries) ? cls.rosterEntries : [];
        const totalStudents = cls._count?.rosterEntries ?? entries.length;
        const boundStudents = entries.filter((e) => e.studentId !== null).length;
        return {
          id: cls.id,
          name: cls.name,
          grade: cls.grade,
          academicYear: cls.academicYear,
          classCode: cls.classCode,
          teacherId: cls.teacherId,
          createdAt: cls.createdAt,
          totalStudents,
          boundStudents,
          homeworkCount: cls._count?.homeworks ?? 0,
          examCount: cls._count?.exams ?? 0,
        };
      });

      return NextResponse.json({ classrooms });
    }

    // STUDENT: list joined classes where student bound a roster entry
    const joined = await prisma.classroom.findMany({
      where: {
        rosterEntries: {
          some: { studentId: user.userId },
        },
      },
      orderBy: { createdAt: "desc" },
      include: {
        teacher: {
          select: { id: true, fullName: true },
        },
        rosterEntries: {
          where: { studentId: user.userId },
          select: {
            id: true,
            fullName: true,
            orderIndex: true,
            boundAt: true,
          },
        },
      },
    });

    return NextResponse.json({ classrooms: joined });
  } catch (err) {
    console.error("GET /api/classes error:", err);
    return NextResponse.json({ error: "Lỗi tải danh sách lớp." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json({ error: "Chỉ giáo viên mới có quyền tạo lớp học." }, { status: 403 });
    }

    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const grade = body.grade ? String(body.grade).trim() : null;
    const academicYear = body.academicYear ? String(body.academicYear).trim() : null;

    if (!name) {
      return NextResponse.json({ error: "Vui lòng nhập tên lớp học." }, { status: 400 });
    }

    let classCode = "";
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = generateClassCode();
      const existing = await prisma.classroom.findUnique({ where: { classCode: candidate } });
      if (!existing) {
        classCode = candidate;
        break;
      }
    }
    if (!classCode) {
      return NextResponse.json({ error: "Không thể sinh mã lớp duy nhất, vui lòng thử lại." }, { status: 500 });
    }

    const classroom = await prisma.classroom.create({
      data: {
        name,
        grade: grade || null,
        academicYear: academicYear || null,
        classCode,
        teacherId: user.userId,
      },
    });

    return NextResponse.json({ classroom }, { status: 201 });
  } catch (err) {
    console.error("POST /api/classes error:", err);
    return NextResponse.json({ error: "Lỗi tạo lớp học." }, { status: 500 });
  }
}
