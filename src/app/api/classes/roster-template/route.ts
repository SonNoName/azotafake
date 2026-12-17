import { buildSampleRosterWorkbook } from "@/lib/parsers/roster-xlsx";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const className = searchParams.get("className")?.trim() || undefined;
  const grade = searchParams.get("grade")?.trim() || undefined;
  const academicYear = searchParams.get("academicYear")?.trim() || undefined;
  const blankParam = searchParams.get("blank");
  const includeSampleRows = blankParam !== "1" && blankParam !== "true";

  const buffer = await buildSampleRosterWorkbook({
    className,
    grade,
    academicYear,
    includeSampleRows,
  });

  const filename = includeSampleRows
    ? "khung-danh-sach-lop-mau-azuta.xlsx"
    : "khung-danh-sach-lop-trong-azuta.xlsx";

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
