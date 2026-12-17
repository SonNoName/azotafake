import bcrypt from "bcryptjs";
import type { PrismaClient, User } from "@prisma/client";

export async function seedDefaultTeacher(
  client: PrismaClient,
  env: Partial<NodeJS.ProcessEnv> = process.env
): Promise<User | null> {
  const email = env.SEED_TEACHER_EMAIL?.trim().toLowerCase();
  const password = env.SEED_TEACHER_PASSWORD;
  if (!email || !password) {
    return null;
  }

  const fullName = env.SEED_TEACHER_NAME?.trim() || "Giáo viên";
  const passwordHash = await bcrypt.hash(password, 10);

  return client.user.upsert({
    where: { email },
    update: {
      fullName,
      passwordHash,
      role: "TEACHER",
    },
    create: {
      email,
      fullName,
      passwordHash,
      role: "TEACHER",
    },
  });
}

async function main() {
  const { prisma } = await import("../src/lib/db");
  const user = await seedDefaultTeacher(prisma, process.env);
  if (user) {
    console.log(`Seeded default teacher: ${user.email}`);
  } else {
    console.log("SEED_TEACHER_EMAIL/PASSWORD not set; skipping teacher seed.");
  }
  await prisma.$disconnect();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
