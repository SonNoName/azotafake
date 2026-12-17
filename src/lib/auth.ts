import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

export type UserRole = "TEACHER" | "STUDENT";

export interface SessionPayload {
  userId: string;
  role: UserRole;
  fullName: string;
}

export const SESSION_COOKIE_NAME = "azota_session";
export const GUEST_COOKIE_NAME = "azota_guest";

function getJwtSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET || "dev-only-insecure-secret-change-me-32b";
  return new TextEncoder().encode(secret);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    role: payload.role,
    fullName: payload.fullName,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.sub || (payload.role !== "TEACHER" && payload.role !== "STUDENT")) {
      return null;
    }
    return {
      userId: payload.sub,
      role: payload.role,
      fullName: typeof payload.fullName === "string" ? payload.fullName : "",
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function signGuestToken(guestId: string): Promise<string> {
  return new SignJWT({ type: "guest" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(guestId)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getJwtSecret());
}

export async function verifyGuestToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.sub || payload.type !== "guest") return null;
    return payload.sub;
  } catch {
    return null;
  }
}

export async function getGuestIdFromCookies(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyGuestToken(token);
}

export function verifyTeacherInviteCode(code: string): boolean {
  const expected = process.env.TEACHER_INVITE_CODE;
  if (!expected || !code) return false;
  const a = Buffer.from(code.trim(), "utf8");
  const b = Buffer.from(expected.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  };
}
