import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

type RouteContext = {
  params: Promise<{ id: string; attemptId: string }>;
};

async function verifyOwnedExamAttempt(examId: string, attemptId: string) {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 }),
    };
  }
  if (user.role !== "TEACHER") {
    return {
      error: NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền thao tác lượt làm bài." },
        { status: 403 }
      ),
    };
  }

  const exam = await prisma.exam.findUnique({
    where: { id: examId },
    select: { id: true, teacherId: true },
  });
  if (!exam) {
    return {
      error: NextResponse.json({ error: "Không tìm thấy đề thi." }, { status: 404 }),
    };
  }
  if (exam.teacherId !== user.userId) {
    return {
      error: NextResponse.json(
        { error: "Bạn không sở hữu đề thi này." },
        { status: 403 }
      ),
    };
  }

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      examId: true,
      status: true,
      expiresAt: true,
      submittedAt: true,
    },
  });
  if (!attempt || attempt.examId !== examId) {
    return {
      error: NextResponse.json(
        { error: "Không tìm thấy lượt làm bài trong đề thi này." },
        { status: 404 }
      ),
    };
  }

  return { attempt };
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { id: examId, attemptId } = await context.params;
    const access = await verifyOwnedExamAttempt(examId, attemptId);
    if (access.error) return access.error;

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

    if (
      body.addMinutes === undefined ||
      body.addMinutes === null ||
      body.addMinutes === "" ||
      typeof body.addMinutes === "boolean"
    ) {
      return NextResponse.json(
        { error: "Số phút cộng thêm phải từ 1 đến 180." },
        { status: 400 }
      );
    }
    const addMinutes = Number(body.addMinutes);
    if (!Number.isFinite(addMinutes) || addMinutes < 1 || addMinutes > 180) {
      return NextResponse.json(
        { error: "Số phút cộng thêm phải từ 1 đến 180." },
        { status: 400 }
      );
    }

    const { attempt } = access;
    const now = new Date();
    const extraMs = Math.round(addMinutes * 60_000);

    let data: {
      expiresAt: Date;
      status?: "IN_PROGRESS";
      submittedAt?: null;
      autoScore?: null;
      manualScore?: null;
      totalScore?: null;
    };

    if (attempt.status === "IN_PROGRESS") {
      const baseMs = Math.max(attempt.expiresAt.getTime(), now.getTime());
      data = { expiresAt: new Date(baseMs + extraMs) };
    } else if (body.reopen === true) {
      data = {
        status: "IN_PROGRESS",
        submittedAt: null,
        autoScore: null,
        manualScore: null,
        totalScore: null,
        expiresAt: new Date(now.getTime() + extraMs),
      };
    } else {
      return NextResponse.json(
        { error: "Bài thi đã nộp. Bật tùy chọn mở lại bài để cộng thêm giờ làm tiếp." },
        { status: 400 }
      );
    }

    const updated = await prisma.examAttempt.update({
      where: { id: attempt.id },
      data,
      select: {
        id: true,
        status: true,
        expiresAt: true,
        submittedAt: true,
      },
    });

    return NextResponse.json({
      attempt: {
        id: updated.id,
        status: updated.status,
        expiresAt: updated.expiresAt.toISOString(),
        submittedAt: updated.submittedAt,
      },
    });
  } catch (err) {
    console.error("PATCH /api/exams/[id]/attempts/[attemptId] error:", err);
    return NextResponse.json(
      { error: "Lỗi xử lý cứu trợ lượt làm bài." },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const { id: examId, attemptId } = await context.params;
    const access = await verifyOwnedExamAttempt(examId, attemptId);
    if (access.error) return access.error;

    await prisma.examAttempt.delete({
      where: { id: access.attempt.id },
    });

    return NextResponse.json({
      ok: true,
      deletedAttemptId: access.attempt.id,
    });
  } catch (err) {
    console.error("DELETE /api/exams/[id]/attempts/[attemptId] error:", err);
    return NextResponse.json(
      { error: "Lỗi xóa lượt làm bài." },
      { status: 500 }
    );
  }
}
