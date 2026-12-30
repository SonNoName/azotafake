import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { parseRosterWorkbook, type RosterRowInput } from "@/lib/parsers/roster-xlsx";

type RouteContext = {
  params: Promise<{ id: string }>;
};

interface CachedImportResult {
  importedCount: number;
  skippedDuplicateCount: number;
  preview: RosterRowInput[];
  createdAtMs: number;
}

const recentIdempotentImports = new Map<string, CachedImportResult>();

function normName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function classifyRosterRows(
  rows: RosterRowInput[],
  existing: Array<{ fullName: string; phone: string | null; dateOfBirth: string | null }>
) {
  const existingKeys = new Set<string>();
  const existingNames = new Set<string>();
  for (const e of existing) {
    const n = normName(e.fullName);
    existingNames.add(n);
    existingKeys.add(`${n}|${e.phone ?? ""}|${e.dateOfBirth ?? ""}`);
  }

  const seenInBatch = new Set<string>();
  const newRows: RosterRowInput[] = [];
  const suspectedDuplicates: RosterRowInput[] = [];
  const exactDuplicates: RosterRowInput[] = [];

  for (const row of rows) {
    const n = normName(row.fullName);
    const exactKey = `${n}|${row.phone ?? ""}|${row.dateOfBirth ?? ""}`;
    if (existingKeys.has(exactKey) || seenInBatch.has(exactKey)) {
      exactDuplicates.push(row);
      continue;
    }
    seenInBatch.add(exactKey);
    if (existingNames.has(n)) {
      suspectedDuplicates.push(row);
    } else {
      newRows.push(row);
    }
  }

  return { newRows, suspectedDuplicates, exactDuplicates };
}

export async function POST(req: Request, context: RouteContext) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
    }
    if (user.role !== "TEACHER") {
      return NextResponse.json(
        { error: "Chỉ giáo viên mới có quyền nhập danh sách lớp." },
        { status: 403 }
      );
    }

    const { id: classId } = await context.params;
    const classroom = await prisma.classroom.findUnique({ where: { id: classId } });
    if (!classroom) {
      return NextResponse.json({ error: "Không tìm thấy lớp học." }, { status: 404 });
    }
    if (classroom.teacherId !== user.userId) {
      return NextResponse.json({ error: "Bạn không sở hữu lớp học này." }, { status: 403 });
    }

    const url = new URL(req.url);
    const contentType = req.headers.get("content-type") || "";
    let buffer: Buffer;
    let isPreview = url.searchParams.get("preview") === "1" || url.searchParams.get("preview") === "true";
    let confirmDuplicates = true;
    let idempotencyKey = req.headers.get("x-idempotency-key")?.trim() || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || typeof (file as Blob).arrayBuffer !== "function") {
        return NextResponse.json(
          { error: "Vui lòng chọn file Excel (.xlsx) để tải lên." },
          { status: 400 }
        );
      }
      const previewField = formData.get("preview");
      if (previewField === "true" || previewField === "1") {
        isPreview = true;
      }
      const confirmField = formData.get("confirmDuplicates");
      if (confirmField === "false" || confirmField === "0") {
        confirmDuplicates = false;
      }
      const keyField = formData.get("idempotencyKey");
      if (typeof keyField === "string" && keyField.trim()) {
        idempotencyKey = keyField.trim().slice(0, 128);
      }
      buffer = Buffer.from(await (file as Blob).arrayBuffer());
    } else {
      buffer = Buffer.from(await req.arrayBuffer());
    }

    if (!isPreview && idempotencyKey) {
      const cacheKey = `${classId}:${idempotencyKey}`;
      const cached = recentIdempotentImports.get(cacheKey);
      if (cached && Date.now() - cached.createdAtMs < 5 * 60_000) {
        return NextResponse.json(
          {
            importedCount: cached.importedCount,
            skippedDuplicateCount: cached.skippedDuplicateCount,
            preview: cached.preview,
            deduplicatedRequest: true,
          },
          { status: 200 }
        );
      }
    }

    let rows: RosterRowInput[];
    try {
      rows = parseRosterWorkbook(buffer);
    } catch (parseErr) {
      const message =
        parseErr instanceof Error ? parseErr.message : "File Excel không đúng định dạng.";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "File Excel không có dòng học sinh hợp lệ nào." },
        { status: 400 }
      );
    }

    if (isPreview) {
      const existingEntries =
        typeof prisma.classRosterEntry.findMany === "function"
          ? await prisma.classRosterEntry.findMany({
              where: { classId },
              select: { fullName: true, phone: true, dateOfBirth: true },
            })
          : [];
      const { newRows, suspectedDuplicates, exactDuplicates } = classifyRosterRows(
        rows,
        existingEntries
      );
      return NextResponse.json({
        preview: true,
        counts: {
          total: rows.length,
          newCount: newRows.length,
          suspectedDuplicateCount: suspectedDuplicates.length,
          skippedCount: exactDuplicates.length,
        },
        newRows,
        suspectedDuplicates,
        skippedRows: exactDuplicates,
      });
    }

    const runImport = async (tx: typeof prisma) => {
      const rawClient = tx as unknown as {
        $queryRaw?: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
      };
      if (typeof rawClient?.$queryRaw === "function") {
        await rawClient.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`roster_import:${classId}`}))`;
      }

      const existingEntries =
        typeof tx.classRosterEntry.findMany === "function"
          ? await tx.classRosterEntry.findMany({
              where: { classId },
              select: { fullName: true, phone: true, dateOfBirth: true },
            })
          : [];
      const { newRows, suspectedDuplicates, exactDuplicates } = classifyRosterRows(
        rows,
        existingEntries
      );
      const rowsToInsert = confirmDuplicates
        ? [...newRows, ...suspectedDuplicates]
        : newRows;

      const lastEntry = await tx.classRosterEntry.findFirst({
        where: { classId },
        orderBy: { orderIndex: "desc" },
      });
      const baseOrder = lastEntry?.orderIndex ?? 0;

      if (rowsToInsert.length > 0) {
        await tx.classRosterEntry.createMany({
          data: rowsToInsert.map((row, index) => ({
            classId,
            orderIndex: baseOrder + index + 1,
            fullName: row.fullName,
            phone: row.phone,
            dateOfBirth: row.dateOfBirth,
            note: row.note,
          })),
        });
      }
      return {
        importedCount: rowsToInsert.length,
        skippedDuplicateCount: exactDuplicates.length,
        preview: rowsToInsert,
      };
    };

    const { importedCount, skippedDuplicateCount, preview: importedPreview } =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction((tx) => runImport(tx as typeof prisma))
        : await runImport(prisma);

    if (idempotencyKey) {
      if (recentIdempotentImports.size > 200) {
        const oldestKey = recentIdempotentImports.keys().next().value;
        if (oldestKey) recentIdempotentImports.delete(oldestKey);
      }
      recentIdempotentImports.set(`${classId}:${idempotencyKey}`, {
        importedCount,
        skippedDuplicateCount,
        preview: importedPreview,
        createdAtMs: Date.now(),
      });
    }

    return NextResponse.json(
      {
        importedCount,
        skippedDuplicateCount,
        preview: importedPreview,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/classes/[id]/roster/import error:", err);
    return NextResponse.json({ error: "Lỗi nhập danh sách từ Excel." }, { status: 500 });
  }
}
