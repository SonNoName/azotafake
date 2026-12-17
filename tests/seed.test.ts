import { describe, expect, it, vi } from "vitest";
import { seedDefaultTeacher } from "../prisma/seed";

describe("seedDefaultTeacher", () => {
  it("returns null when SEED_TEACHER_EMAIL or SEED_TEACHER_PASSWORD is missing", async () => {
    const upsert = vi.fn();
    const fakeClient = { user: { upsert } } as never;

    const result = await seedDefaultTeacher(fakeClient, {});
    expect(result).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("upserts a TEACHER user with a bcrypt password hash when env vars are set", async () => {
    const upsert = vi.fn().mockResolvedValue({
      id: "teacher_1",
      email: "teacher@azota.local",
      role: "TEACHER",
    });
    const fakeClient = { user: { upsert } } as never;

    const result = await seedDefaultTeacher(fakeClient, {
      SEED_TEACHER_EMAIL: "teacher@azota.local",
      SEED_TEACHER_PASSWORD: "StrongPassword123!",
      SEED_TEACHER_NAME: "Cô Lan",
    });

    expect(result).toEqual({
      id: "teacher_1",
      email: "teacher@azota.local",
      role: "TEACHER",
    });
    expect(upsert).toHaveBeenCalledTimes(1);
    const callArg = upsert.mock.calls[0][0];
    expect(callArg.where).toEqual({ email: "teacher@azota.local" });
    expect(callArg.create.role).toBe("TEACHER");
    expect(callArg.create.fullName).toBe("Cô Lan");
    expect(callArg.create.passwordHash).toMatch(/^\$2[aby]\$/);
  });
});
