import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  parseQuickAccountNamesWorkbook,
  type QuickAccountNameSyncRow,
} from "@/lib/parsers/roster-xlsx";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const MAX_SYNC_XLSX_BYTES = 5 * 1024 * 1024;

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền đồng bộ tên học sinh." },
        { status: 403 }
      );
    }

    const { id: classId } = await context.params;
    const classroom = await prisma.classroom.findUnique({
      where: { id: classId },
      include: {
        rosterEntries: {
          orderBy: { orderIndex: "asc" },
          include: {
            student: {
              select: { id: true, email: true, fullName: true },
            },
          },
        },
      },
    });

    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json(
        { error: "Bạn không sở hữu lớp học này." },
        { status: 403 }
      );
    }

    const contentType = req.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Yêu cầu multipart/form-data với trường file Excel." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof (file as Blob).arrayBuffer !== "function") {
      return NextResponse.json(
        { error: "Vui lòng chọn file Excel (.xlsx hoặc .xls) để tải lên." },
        { status: 400 }
      );
    }

    const uploadedName =
      typeof (file as { name?: unknown }).name === "string"
        ? (file as { name: string }).name.trim()
        : "";
    if (uploadedName && !/\.(xlsx|xls)$/i.test(uploadedName)) {
      return NextResponse.json(
        { error: "Chỉ hỗ trợ định dạng file Excel (.xlsx hoặc .xls)." },
        { status: 400 }
      );
    }

    const blobSize = Number((file as Blob).size ?? 0);
    if (blobSize > MAX_SYNC_XLSX_BYTES) {
      return NextResponse.json(
        { error: "Dung lượng file Excel không được vượt quá 5 MB." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await (file as Blob).arrayBuffer());
    if (buffer.byteLength > MAX_SYNC_XLSX_BYTES) {
      return NextResponse.json(
        { error: "Dung lượng file Excel không được vượt quá 5 MB." },
        { status: 400 }
      );
    }

    let parsedRows: QuickAccountNameSyncRow[];
    try {
      parsedRows = parseQuickAccountNamesWorkbook(buffer);
    } catch (parseErr) {
      const message =
        parseErr instanceof Error
          ? parseErr.message
          : "File Excel không đúng định dạng.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const entryByLogin = new Map<
      string,
      (typeof classroom.rosterEntries)[number]
    >();
    for (const entry of classroom.rosterEntries) {
      const login = entry.student?.email?.trim().toLowerCase();
      if (login && entry.studentId) {
        entryByLogin.set(login, entry);
      }
    }

    const deduplicatedRows = new Map<string, QuickAccountNameSyncRow>();
    for (const row of parsedRows) {
      const normLogin = row.loginId.trim().toLowerCase();
      if (!normLogin) continue;
      deduplicatedRows.set(normLogin, row);
    }

    let skippedCount = 0;
    const unmatchedLogins: string[] = [];
    const pendingUpdates: Array<{
      entryId: string;
      studentId: string;
      fullName: string;
      note: string | undefined;
      updateEntry: boolean;
      updateUser: boolean;
    }> = [];

    for (const [normLogin, row] of deduplicatedRows.entries()) {
      const matched = entryByLogin.get(normLogin);
      if (!matched || !matched.studentId) {
        unmatchedLogins.push(row.loginId);
        skippedCount += 1;
        continue;
      }

      const nextName = row.fullName.trim();
      if (nextName.length < 2 || nextName.length > 80) {
        skippedCount += 1;
        continue;
      }

      const nextNote = row.note ? row.note.trim() : undefined;
      const updateEntry =
        matched.fullName !== nextName ||
        (nextNote !== undefined && matched.note !== nextNote);
      const updateUser = matched.student?.fullName !== nextName;

      if (!updateEntry && !updateUser) {
        skippedCount += 1;
        continue;
      }

      pendingUpdates.push({
        entryId: matched.id,
        studentId: matched.studentId,
        fullName: nextName,
        note: nextNote,
        updateEntry,
        updateUser,
      });
    }

    const runSync = async (tx: typeof prisma) => {
      for (const item of pendingUpdates) {
        if (item.updateEntry) {
          await tx.classRosterEntry.update({
            where: { id: item.entryId },
            data: {
              fullName: item.fullName,
              ...(item.note !== undefined ? { note: item.note } : {}),
            },
          });
        }
        if (item.updateUser) {
          await tx.user.update({
            where: { id: item.studentId },
            data: { fullName: item.fullName },
          });
        }
      }
    };

    if (pendingUpdates.length > 0) {
      if (typeof prisma.$transaction === "function") {
        await prisma.$transaction((tx) => runSync(tx as typeof prisma));
      } else {
        await runSync(prisma);
      }
    }

    return NextResponse.json({
      updatedCount: pendingUpdates.length,
      skippedCount,
      unmatchedLogins,
    });
  } catch (err) {
    console.error("POST /api/classes/[id]/roster/sync-names error:", err);
    return NextResponse.json(
      { error: "Lỗi đồng bộ họ tên học sinh từ file Excel." },
      { status: 500 }
    );
  }
}
