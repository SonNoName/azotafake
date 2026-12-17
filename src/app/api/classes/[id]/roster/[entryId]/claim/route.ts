import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ id: string; entryId: string }>;
};

export async function POST(_req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Vui lòng đăng nhập để xác nhận danh sách lớp." },
        { status: 401 }
      );
    }
    if (user.role !== "STUDENT") {
      return NextResponse.json(
        { error: 'Chỉ tài khoản học sinh mới có thể xác nhận "Đây là tôi".' },
        { status: 403 }
      );
    }

    const { id: classId, entryId } = await context.params;

    // Prevent one student from claiming multiple rows in the same class
    const alreadyBoundInClass = await prisma.classRosterEntry.findFirst({
      where: {
        classId,
        studentId: user.userId,
      },
    });
    if (alreadyBoundInClass) {
      return NextResponse.json(
        { error: "Tài khoản của bạn đã xác nhận một học sinh trong lớp này rồi." },
        { status: 409 }
      );
    }

    // Atomic conditional update: succeeds iff entry exists in classId and studentId IS NULL
    let result: { count: number };
    try {
      result = await prisma.classRosterEntry.updateMany({
        where: {
          id: entryId,
          classId,
          studentId: null,
        },
        data: {
          studentId: user.userId,
          boundAt: new Date(),
          reverifyRequestedAt: null,
        },
      });
    } catch (dbErr) {
      const code = (dbErr as { code?: string })?.code;
      if (code === "P2002") {
        return NextResponse.json(
          { error: "Tài khoản của bạn đã liên kết với học sinh khác trong lớp này." },
          { status: 409 }
        );
      }
      throw dbErr;
    }

    if (result.count === 1) {
      return NextResponse.json({
        ok: true,
        classId,
        entryId,
        studentId: user.userId,
      });
    }

    const targetEntry = await prisma.classRosterEntry.findFirst({
      where: { id: entryId, classId },
    });
    if (!targetEntry) {
      return NextResponse.json(
        { error: "Không tìm thấy học sinh trong danh sách lớp." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        error:
          "Tên học sinh này đã được tài khoản khác xác nhận. Vui lòng liên hệ giáo viên nếu bị nhầm lẫn.",
      },
      { status: 409 }
    );
  } catch (err) {
    console.error("POST /api/classes/[id]/roster/[entryId]/claim error:", err);
    return NextResponse.json({ error: "Lỗi xác nhận danh sách lớp." }, { status: 500 });
  }
}
