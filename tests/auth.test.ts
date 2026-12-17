import { describe, expect, it, beforeEach, vi } from "vitest";
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  signGuestToken,
  verifyGuestToken,
  verifyTeacherInviteCode,
} from "@/lib/auth";

describe("auth utilities", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "test-secret-at-least-32-bytes-long-123456";
    process.env.TEACHER_INVITE_CODE = "AZOTA-TEACHER-2025";
  });

  it("hashes and verifies passwords", async () => {
    const hash = await hashPassword("Secret123!");
    expect(await verifyPassword("Secret123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPass", hash)).toBe(false);
  });

  it("signs and verifies session JWTs and rejects tampered tokens", async () => {
    const token = await signSessionToken({
      userId: "u_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    });
    const decoded = await verifySessionToken(token);
    expect(decoded).toMatchObject({
      userId: "u_1",
      role: "TEACHER",
      fullName: "Cô Lan",
    });

    const tampered = token.slice(0, -3) + "xxx";
    expect(await verifySessionToken(tampered)).toBeNull();
  });

  it("signs and verifies guest tokens", async () => {
    const token = await signGuestToken("guest_abc");
    expect(await verifyGuestToken(token)).toBe("guest_abc");
    expect(await verifyGuestToken("invalid.token.here")).toBeNull();
  });

  it("verifies TEACHER_INVITE_CODE with constant-time comparison", () => {
    expect(verifyTeacherInviteCode("AZOTA-TEACHER-2025")).toBe(true);
    expect(verifyTeacherInviteCode("wrong-code")).toBe(false);
    expect(verifyTeacherInviteCode("")).toBe(false);
    delete process.env.TEACHER_INVITE_CODE;
    expect(verifyTeacherInviteCode("AZOTA-TEACHER-2025")).toBe(false);
  });
});

describe("POST /api/auth/register", () => {
  it("returns 403 when registering as TEACHER with invalid invite code", async () => {
    process.env.AUTH_SECRET = "test-secret-at-least-32-bytes-long-123456";
    process.env.TEACHER_INVITE_CODE = "AZOTA-TEACHER-2025";

    vi.resetModules();
    const { POST } = await import("@/app/api/auth/register/route");
    const req = new Request("http://localhost/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Thầy Minh",
        email: "minh@example.com",
        password: "Password123!",
        role: "TEACHER",
        inviteCode: "BAD-CODE",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });
});
