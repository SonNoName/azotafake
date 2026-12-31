import { NextResponse } from "next/server";
import {
  getSessionUser,
  hashPassword,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, fullName: true, email: true, phone: true, role: true },
  });
  return NextResponse.json({ user });
}

export async function PATCH(req: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }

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

    const hasFullName = body.fullName !== undefined;
    let nextFullName: string | undefined;
    if (hasFullName) {
      if (typeof body.fullName !== "string") {
        return NextResponse.json(
          { error: "Họ và tên không hợp lệ." },
          { status: 400 }
        );
      }
      const trimmedName = body.fullName.trim();
      if (trimmedName.length < 2 || trimmedName.length > 80) {
        return NextResponse.json(
          { error: "Họ và tên phải có từ 2 đến 80 ký tự." },
          { status: 400 }
        );
      }
      nextFullName = trimmedName;
    }

    const rawCurrentPassword =
      typeof body.currentPassword === "string" ? body.currentPassword : "";
    const hasNewPassword =
      body.newPassword !== undefined &&
      body.newPassword !== null &&
      (typeof body.newPassword !== "string" ||
        body.newPassword.length > 0 ||
        rawCurrentPassword.length > 0);

    if (!hasFullName && !hasNewPassword) {
      return NextResponse.json(
        { error: "Vui lòng nhập họ và tên hoặc mật khẩu mới cần cập nhật." },
        { status: 400 }
      );
    }

    let rawNewPassword: string | undefined;
    if (hasNewPassword) {
      if (!rawCurrentPassword) {
        return NextResponse.json(
          { error: "Vui lòng nhập mật khẩu hiện tại." },
          { status: 400 }
        );
      }
      if (typeof body.newPassword !== "string" || body.newPassword.length < 6) {
        return NextResponse.json(
          { error: "Mật khẩu mới phải có ít nhất 6 ký tự." },
          { status: 400 }
        );
      }
      rawNewPassword = body.newPassword;
    }

    const existingUser = await prisma.user.findUnique({
      where: { id: session.userId },
    });
    if (!existingUser) {
      return NextResponse.json(
        { error: "Không tìm thấy tài khoản." },
        { status: 404 }
      );
    }

    let nextPasswordHash: string | undefined;
    if (rawNewPassword !== undefined) {
      const passwordOk = await verifyPassword(
        rawCurrentPassword,
        existingUser.passwordHash
      );
      if (!passwordOk) {
        return NextResponse.json(
          { error: "Mật khẩu hiện tại không chính xác." },
          { status: 400 }
        );
      }
      nextPasswordHash = await hashPassword(rawNewPassword);
    }

    const runUpdate = async (tx: typeof prisma) => {
      const updatedUser = await tx.user.update({
        where: { id: existingUser.id },
        data: {
          ...(nextFullName !== undefined ? { fullName: nextFullName } : {}),
          ...(nextPasswordHash !== undefined
            ? { passwordHash: nextPasswordHash }
            : {}),
        },
        select: { id: true, fullName: true, email: true, phone: true, role: true },
      });

      if (existingUser.role === "STUDENT" && nextFullName !== undefined) {
        await tx.classRosterEntry.updateMany({
          where: { studentId: existingUser.id },
          data: { fullName: nextFullName },
        });
      }

      return updatedUser;
    };

    const updated =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction((tx) => runUpdate(tx as typeof prisma))
        : await runUpdate(prisma);

    const res = NextResponse.json({
      user: updated,
      message: "Đã cập nhật thông tin tài khoản.",
    });

    if (
      (nextFullName !== undefined && nextFullName !== session.fullName) ||
      updated.fullName !== session.fullName
    ) {
      const token = await signSessionToken({
        userId: updated.id,
        role: updated.role,
        fullName: updated.fullName,
      });
      res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    }

    return res;
  } catch (err) {
    console.error("PATCH /api/auth/me error:", err);
    return NextResponse.json(
      { error: "Lỗi cập nhật thông tin tài khoản." },
      { status: 500 }
    );
  }
}
