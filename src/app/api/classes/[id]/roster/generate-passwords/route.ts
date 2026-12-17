import { NextResponse } from "next/server";
import { getSessionUser, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  buildStudentCredentialsWorkbook,
  generateUniqueFiveCharPasswords,
  type StudentCredentialExportEntry,
} from "@/lib/parsers/roster-xlsx";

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
        { error: "Chỉ giáo viên mới có quyền cấp mật khẩu học sinh." },
        { status: 403 }
      );
    }

    const { id: classId } = await context.params;
    const classroom = await prisma.classroom.findUnique({
      where: { id: classId },
      include: {
        rosterEntries: {
          orderBy: { orderIndex: "asc" },
          include: {
            student: {
              select: { id: true, email: true, phone: true },
            },
          },
        },
      },
    });

    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    if (classroom.rosterEntries.length === 0) {
      return NextResponse.json(
        { error: "Lớp chưa có học sinh nào để cấp mật khẩu." },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const mode: "unbound_only" | "all" =
      body?.mode === "all" ? "all" : "unbound_only";

    const targetCount =
      mode === "all"
        ? classroom.rosterEntries.length
        : classroom.rosterEntries.filter((e) => !e.studentId).length;

    const passwords = generateUniqueFiveCharPasswords(targetCount);
    let pwdIdx = 0;
    let generatedCount = 0;
    const batchUsedLogins = new Set<string>();
    const exportEntries: StudentCredentialExportEntry[] = [];

    for (const entry of classroom.rosterEntries) {
      if (!entry.studentId) {
        const plainPassword = passwords[pwdIdx++];
        const passwordHash = await hashPassword(plainPassword);

        const baseLogin = `${classroom.classCode.toLowerCase()}-${String(entry.orderIndex).padStart(2, "0")}`;
        let loginId = baseLogin;
        let suffix = 2;
        while (
          batchUsedLogins.has(loginId) ||
          (await prisma.user.findUnique({ where: { email: loginId } }))
        ) {
          loginId = `${baseLogin}-${suffix++}`;
        }
        batchUsedLogins.add(loginId);

        let safePhone: string | null = null;
        if (entry.phone) {
          const phoneTaken = await prisma.user.findUnique({
            where: { phone: entry.phone },
          });
          if (!phoneTaken) {
            safePhone = entry.phone;
          }
        }

        const createdUser = await prisma.user.create({
          data: {
            fullName: entry.fullName,
            email: loginId,
            phone: safePhone,
            passwordHash,
            role: "STUDENT",
          },
        });

        await prisma.classRosterEntry.update({
          where: { id: entry.id },
          data: {
            studentId: createdUser.id,
            boundAt: new Date(),
            reverifyRequestedAt: null,
          },
        });

        generatedCount += 1;
        exportEntries.push({
          orderIndex: entry.orderIndex,
          fullName: entry.fullName,
          loginId,
          password: plainPassword,
          status: "Tạo mới",
          note: entry.note,
        });
      } else if (mode === "all") {
        const plainPassword = passwords[pwdIdx++];
        const passwordHash = await hashPassword(plainPassword);

        await prisma.user.update({
          where: { id: entry.studentId },
          data: { passwordHash },
        });

        generatedCount += 1;
        exportEntries.push({
          orderIndex: entry.orderIndex,
          fullName: entry.fullName,
          loginId:
            entry.student?.email || entry.student?.phone || "(Đã liên kết)",
          password: plainPassword,
          status: "Cấp lại mật khẩu",
          note: entry.note,
        });
      } else {
        exportEntries.push({
          orderIndex: entry.orderIndex,
          fullName: entry.fullName,
          loginId:
            entry.student?.email || entry.student?.phone || "(Đã liên kết)",
          password: "(Giữ nguyên)",
          status: "Đã có tài khoản",
          note: entry.note,
        });
      }
    }

    const buffer = await buildStudentCredentialsWorkbook({
      className: classroom.name,
      classCode: classroom.classCode,
      entries: exportEntries,
    });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="mat-khau-hs-${classroom.classCode}.xlsx"`,
        "X-Generated-Count": String(generatedCount),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("POST /api/classes/[id]/roster/generate-passwords error:", err);
    return NextResponse.json(
      { error: "Lỗi cấp mật khẩu học sinh." },
      { status: 500 }
    );
  }
}
