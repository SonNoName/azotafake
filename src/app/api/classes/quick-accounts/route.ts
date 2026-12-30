import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  buildQuickAccountsWorkbook,
  generateClassCode,
  generateUniqueFiveCharPasswords,
} from "@/lib/parsers/roster-xlsx";

function normalizeUsernamePrefix(className: string, classCode: string): string {
  const ascii = className
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 20);
  return ascii || classCode.toLowerCase();
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền tạo nhanh tài khoản học sinh." },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      className?: string;
      classId?: string;
      count?: number | string;
      grade?: string;
      academicYear?: string;
    };

    let count = 40;
    if (body.count !== undefined && body.count !== null && body.count !== "") {
      const parsedCount = Number(body.count);
      if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 120) {
        return NextResponse.json(
          { error: "Số lượng tài khoản phải là số nguyên từ 1 đến 120." },
          { status: 400 }
        );
      }
      count = parsedCount;
    }

    const classId = typeof body.classId === "string" ? body.classId.trim() : "";
    const classNameInput = typeof body.className === "string" ? body.className.trim() : "";
    const gradeInput = typeof body.grade === "string" ? body.grade.trim() : "";
    const academicYearInput =
      typeof body.academicYear === "string" ? body.academicYear.trim() : "";

    let existingClassroom: {
      id: string;
      name: string;
      classCode: string;
      teacherId: string;
    } | null = null;
    let startOrder = 1;

    if (classId) {
      existingClassroom = await prisma.classroom.findUnique({
        where: { id: classId },
        select: { id: true, name: true, classCode: true, teacherId: true },
      });
      if (!existingClassroom) {
        return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
      }
      if (existingClassroom.teacherId !== user.userId) {
        return NextResponse.json(
          { error: "Bạn không sở hữu lớp học này." },
          { status: 403 }
        );
      }
      const lastEntry = await prisma.classRosterEntry.findFirst({
        where: { classId },
        orderBy: { orderIndex: "desc" },
      });
      startOrder = (lastEntry?.orderIndex ?? 0) + 1;
    } else if (!classNameInput) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên lớp học." },
        { status: 400 }
      );
    }

    let resolvedClassCode = existingClassroom?.classCode ?? "";
    if (!existingClassroom) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = generateClassCode(6);
        const dup = await prisma.classroom.findUnique({
          where: { classCode: candidate },
        });
        if (!dup) {
          resolvedClassCode = candidate;
          break;
        }
      }
      if (!resolvedClassCode) {
        resolvedClassCode = generateClassCode(8);
      }
    }

    const resolvedClassName = existingClassroom?.name ?? classNameInput;
    const prefix = normalizeUsernamePrefix(resolvedClassName, resolvedClassCode);

    const takenEmails = new Set<string>();
    const existingUsers =
      typeof prisma.user.findMany === "function"
        ? await prisma.user.findMany({
            where: { email: { startsWith: `${prefix}_` } },
            select: { email: true },
          })
        : [];
    for (const u of existingUsers) {
      if (u.email) takenEmails.add(u.email.toLowerCase());
    }

    const passwords = generateUniqueFiveCharPasswords(count);
    const plan: Array<{
      orderIndex: number;
      loginId: string;
      password: string;
      fullName: string;
    }> = [];

    for (let i = 0; i < count; i++) {
      const orderIndex = startOrder + i;
      const baseLogin = `${prefix}_${String(orderIndex).padStart(2, "0")}`;
      let loginId = baseLogin;
      let suffix = 2;
      while (takenEmails.has(loginId)) {
        loginId = `${baseLogin}_${suffix++}`;
      }
      takenEmails.add(loginId);

      plan.push({
        orderIndex,
        loginId,
        password: passwords[i],
        fullName: `Học sinh ${String(orderIndex).padStart(2, "0")} (${resolvedClassName})`,
      });
    }

    // Hash passwords in parallel chunks of 10 for fast response
    const passwordHashes: string[] = new Array(plan.length);
    const CHUNK_SIZE = 10;
    for (let start = 0; start < plan.length; start += CHUNK_SIZE) {
      const slice = plan.slice(start, start + CHUNK_SIZE);
      const hashed = await Promise.all(slice.map((item) => hashPassword(item.password)));
      for (let j = 0; j < hashed.length; j++) {
        passwordHashes[start + j] = hashed[j];
      }
    }

    const now = new Date();
    const runPersist = async (tx: typeof prisma) => {
      const targetClass =
        existingClassroom ??
        (await tx.classroom.create({
          data: {
            name: resolvedClassName,
            grade: gradeInput || null,
            academicYear: academicYearInput || null,
            classCode: resolvedClassCode,
            teacherId: user.userId,
          },
        }));

      const preparedUsers = plan.map((item, idx) => ({
        id: `usr_${crypto.randomUUID().replace(/-/g, "")}`,
        fullName: item.fullName,
        email: item.loginId,
        phone: null as string | null,
        passwordHash: passwordHashes[idx],
        role: "STUDENT" as const,
      }));

      if (typeof tx.user.createMany === "function") {
        await tx.user.createMany({
          data: preparedUsers,
        });
      } else {
        for (const u of preparedUsers) {
          const created = await tx.user.create({ data: u });
          u.id = created.id;
        }
      }

      await tx.classRosterEntry.createMany({
        data: plan.map((item, idx) => ({
          classId: targetClass.id,
          orderIndex: item.orderIndex,
          fullName: item.fullName,
          studentId: preparedUsers[idx].id,
          boundAt: now,
        })),
      });

      return targetClass;
    };

    const classroom =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction((tx) => runPersist(tx as typeof prisma))
        : await runPersist(prisma);

    const buffer = await buildQuickAccountsWorkbook({
      className: classroom.name,
      classCode: classroom.classCode,
      entries: plan.map((item) => ({
        orderIndex: item.orderIndex,
        loginId: item.loginId,
        password: item.password,
      })),
    });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="tai-khoan-nhanh-${classroom.classCode}.xlsx"`,
        "X-Class-Id": classroom.id,
        "X-Class-Code": classroom.classCode,
        "X-Generated-Count": String(count),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("POST /api/classes/quick-accounts error:", err);
    return NextResponse.json(
      { error: "Lỗi tạo nhanh tài khoản học sinh." },
      { status: 500 }
    );
  }
}
