import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

async function lookupClassByCode(rawCode: string, userId: string | null) {
  const classCode = rawCode.trim().toUpperCase();
  if (!classCode) {
    return NextResponse.json({ error: "Vui lòng nhập mã lớp." }, { status: 400 });
  }

  const classroom = await prisma.classroom.findUnique({
    where: { classCode },
    include: {
      teacher: {
        select: { id: true, fullName: true },
      },
      rosterEntries: {
        orderBy: { orderIndex: "asc" },
      },
    },
  });

  if (!classroom) {
    return NextResponse.json(
      { error: "Không tìm thấy lớp học với mã lớp này." },
      { status: 404 }
    );
  }

  const entries = (classroom.rosterEntries ?? []).map((e) => ({
    id: e.id,
    classId: e.classId,
    orderIndex: e.orderIndex,
    fullName: e.fullName,
    dateOfBirth: e.dateOfBirth,
    note: e.note,
    isBound: e.studentId !== null,
    isMe: userId !== null && e.studentId === userId,
    boundAt: e.boundAt,
    reverifyRequestedAt: e.reverifyRequestedAt,
  }));

  const myBoundEntry = entries.find((e) => e.isMe) ?? null;

  return NextResponse.json({
    classroom: {
      id: classroom.id,
      name: classroom.name,
      grade: classroom.grade,
      academicYear: classroom.academicYear,
      classCode: classroom.classCode,
      teacher: classroom.teacher ?? null,
    },
    rosterEntries: entries,
    myEntryId: myBoundEntry?.id ?? null,
  });
}

export async function GET(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập để tìm lớp." }, { status: 401 });
    }

    const url = new URL(req.url);
    const rawCode = url.searchParams.get("classCode") ?? url.searchParams.get("code") ?? "";
    return await lookupClassByCode(rawCode, user.userId);
  } catch (err) {
    console.error("GET /api/classes/join error:", err);
    return NextResponse.json({ error: "Lỗi tra cứu mã lớp." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập để tham gia lớp." }, { status: 401 });
    }

    const body = await req.json();
    const rawCode = String(body.classCode ?? body.code ?? "");
    return await lookupClassByCode(rawCode, user.userId);
  } catch (err) {
    console.error("POST /api/classes/join error:", err);
    return NextResponse.json({ error: "Lỗi tra cứu mã lớp." }, { status: 500 });
  }
}
