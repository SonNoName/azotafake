import { NextResponse } from "next/server";
import { getGuestIdFromCookies, getSessionUser } from "@/lib/auth";
import { finalizeExpiredAttempts } from "@/lib/attempt-finalize";
import { prisma } from "@/lib/db";
import { buildExamLeaderboard } from "@/lib/leaderboard";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;

  const exam = await prisma.exam.findUnique({
    where: { slug },
    select: {
      id: true,
      isPublished: true,
      requireLogin: true,
      showScoreMode: true,
      closeAt: true,
      totalPoints: true,
      scoringConfig: true,
      teacherId: true,
    },
  });

  if (!exam || !exam.isPublished) {
    return NextResponse.json(
      { error: "Không tìm thấy bài thi." },
      { status: 404 }
    );
  }

  const session = await getSessionUser();
  const guestId = await getGuestIdFromCookies();

  if (exam.requireLogin && !session) {
    return NextResponse.json(
      { error: "Vui lòng đăng nhập để xem bảng xếp hạng.", requiresAuth: true },
      { status: 401 }
    );
  }

  await finalizeExpiredAttempts({ examId: exam.id });

  const attempts = await prisma.examAttempt.findMany({
    where: {
      examId: exam.id,
      status: { in: ["SUBMITTED", "GRADED"] },
      submittedAt: { not: null },
    },
    orderBy: [
      { totalScore: "desc" },
      { autoScore: "desc" },
      { submittedAt: "asc" },
    ],
    select: {
      id: true,
      studentId: true,
      rosterEntryId: true,
      guestToken: true,
      guestName: true,
      examCode: true,
      attemptNumber: true,
      status: true,
      startedAt: true,
      submittedAt: true,
      autoScore: true,
      totalScore: true,
      student: { select: { fullName: true } },
      rosterEntry: { select: { fullName: true } },
    },
  });

  const payload = buildExamLeaderboard({
    exam,
    attempts,
    viewer: {
      userId: session?.userId ?? null,
      guestId: guestId ?? null,
    },
  });

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "private, max-age=10",
    },
  });
}
