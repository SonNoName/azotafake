import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  hashPassword,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  signSessionToken,
  verifyTeacherInviteCode,
  type UserRole,
} from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const fullName = String(body.fullName ?? "").trim();
    const rawEmail = body.email ? String(body.email).trim().toLowerCase() : "";
    const email = rawEmail.length > 0 ? rawEmail : null;
    const rawPhone = body.phone ? String(body.phone).replace(/\D/g, "") : "";
    const phone = rawPhone.length > 0 ? rawPhone : null;
    const password = String(body.password ?? "");
    const role: UserRole = body.role === "TEACHER" ? "TEACHER" : "STUDENT";
    const inviteCode = String(body.inviteCode ?? "");

    if (!fullName || password.length < 6 || (!email && !phone)) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ họ tên, email hoặc số điện thoại và mật khẩu (tối thiểu 6 ký tự)." },
        { status: 400 }
      );
    }

    if (role === "TEACHER" && !verifyTeacherInviteCode(inviteCode)) {
      return NextResponse.json(
        { error: "Mã mời giáo viên không hợp lệ." },
        { status: 403 }
      );
    }

    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          ...(email ? [{ email }] : []),
          ...(phone ? [{ phone }] : []),
        ],
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Email hoặc số điện thoại đã được đăng ký." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { fullName, email, phone, passwordHash, role },
      select: { id: true, fullName: true, email: true, phone: true, role: true },
    });

    const token = await signSessionToken({
      userId: user.id,
      role: user.role,
      fullName: user.fullName,
    });

    const res = NextResponse.json({ user }, { status: 201 });
    res.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
    return res;
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json({ error: "Lỗi hệ thống khi đăng ký." }, { status: 500 });
  }
}
