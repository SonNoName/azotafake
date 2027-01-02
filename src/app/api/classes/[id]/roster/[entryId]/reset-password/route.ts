import { NextResponse } from "next/server";
import { getSessionUser, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { generateUniqueFiveCharPasswords } from "@/lib/parsers/roster-xlsx";

type RouteContext = {
  params: Promise<{ id: string; entryId: string }>;
};

async function allocateUniqueLoginId(
  tx: typeof prisma,
  classCode: string,
  orderIndex: number
): Promise<string> {
  const baseLogin = `${classCode.toLowerCase()}-${String(orderIndex).padStart(2, "0")}`;
  let loginId = baseLogin;
  let suffix = 2;
  while (await tx.user.findUnique({ where: { email: loginId } })) {
    loginId = `${baseLogin}-${suffix++}`;
  }
  return loginId;
}

export async function POST(_req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền đặt lại mật khẩu học sinh." },
        { status: 403 }
      );
    }

    const { id: classId, entryId } = await context.params;
    const classroom = await prisma.classroom.findUnique({ where: { id: classId } });
    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json(
        { error: "Bạn không sở hữu lớp học này." },
        { status: 403 }
      );
    }

    const entry = await prisma.classRosterEntry.findFirst({
      where: { id: entryId, classId },
    });
    if (!entry) {
      return NextResponse.json(
        { error: "Không tìm thấy học sinh trong danh sách lớp." },
        { status: 404 }
      );
    }

    const plainPassword = generateUniqueFiveCharPasswords(1)[0];
    const passwordHash = await hashPassword(plainPassword);
    const now = new Date();

    const runReset = async (
      tx: typeof prisma
    ): Promise<
      | { errorStatus: number; errorMessage: string }
      | { studentId: string; loginId: string }
    > => {
      if (entry.studentId) {
        const boundUser = await tx.user.findUnique({
          where: { id: entry.studentId },
        });
        if (boundUser) {
          if (boundUser.role !== "STUDENT") {
            return {
              errorStatus: 400,
              errorMessage: "Không thể đặt lại mật khẩu của tài khoản giáo viên.",
            };
          }
          const loginId =
            boundUser.email ||
            (await allocateUniqueLoginId(tx, classroom.classCode, entry.orderIndex));

          await tx.user.update({
            where: { id: boundUser.id },
            data: {
              passwordHash,
              ...(boundUser.email ? {} : { email: loginId }),
            },
          });

          return { studentId: boundUser.id, loginId };
        }
      }

      const loginId = await allocateUniqueLoginId(
        tx,
        classroom.classCode,
        entry.orderIndex
      );

      let safePhone: string | null = null;
      if (entry.phone) {
        const phoneTaken = await tx.user.findUnique({
          where: { phone: entry.phone },
        });
        if (!phoneTaken) {
          safePhone = entry.phone;
        }
      }

      const createdUser = await tx.user.create({
        data: {
          fullName: entry.fullName,
          email: loginId,
          phone: safePhone,
          passwordHash,
          role: "STUDENT",
        },
      });

      await tx.classRosterEntry.update({
        where: { id: entry.id },
        data: {
          studentId: createdUser.id,
          boundAt: now,
          reverifyRequestedAt: null,
        },
      });

      return { studentId: createdUser.id, loginId };
    };

    const result =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction((tx) => runReset(tx as typeof prisma))
        : await runReset(prisma);

    if ("errorStatus" in result) {
      return NextResponse.json(
        { error: result.errorMessage },
        { status: result.errorStatus }
      );
    }

    return NextResponse.json({
      entryId: entry.id,
      orderIndex: entry.orderIndex,
      fullName: entry.fullName,
      studentId: result.studentId,
      loginId: result.loginId,
      password: plainPassword,
    });
  } catch (err) {
    console.error("POST /api/classes/[id]/roster/[entryId]/reset-password error:", err);
    return NextResponse.json(
      { error: "Lỗi đặt lại mật khẩu học sinh." },
      { status: 500 }
    );
  }
}
