import crypto from "node:crypto";
import ExcelJS from "exceljs";
import * as XLSX from "xlsx";

export interface RosterRowInput {
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  note: string | null;
}

export interface RosterWorkbookMeta {
  className: string | null;
  grade: string | null;
  academicYear: string | null;
  rows: RosterRowInput[];
}

export interface SampleRosterWorkbookOptions {
  className?: string;
  grade?: string;
  academicYear?: string;
  classCode?: string;
  students?: RosterRowInput[];
  includeSampleRows?: boolean;
}

const CLASS_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CLASS_NAME_PLACEHOLDER = "<Điền tên lớp vào đây>";

export function generateClassCode(length = 6): string {
  let code = "";
  for (let i = 0; i < length; i++) {
    const idx = crypto.randomInt(0, CLASS_CODE_ALPHABET.length);
    code += CLASS_CODE_ALPHABET[idx];
  }
  return code;
}

function normalizeHeaderKey(raw: unknown): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FULL_NAME_HEADERS = new Set([
  "ho va ten",
  "ho ten",
  "hovaten",
  "hoten",
  "ten hoc sinh",
  "ho va ten hoc sinh",
  "ho va ten hs",
  "ho ten hs",
  "full name",
  "fullname",
]);

const LAST_NAME_HEADERS = new Set([
  "ho",
  "ho dem",
  "ho va ten dem",
  "ho lot",
  "ho va lot",
]);

const FIRST_NAME_HEADERS = new Set([
  "ten",
  "ten hs",
  "ten rieng",
]);

const SUMMARY_NAME_PREFIXES = [
  "tong so",
  "tong cong",
  "giao vien chu nhiem",
  "gvcn",
  "nguoi lap",
  "hieu truong",
  "si so",
];

const PHONE_HEADERS = new Set([
  "so dien thoai",
  "sdt",
  "dien thoai",
  "so dt",
  "phone",
  "so dien thoai phu huynh",
]);

const DOB_HEADERS = new Set([
  "ngay sinh",
  "ngaysinh",
  "nam sinh",
  "ngay thang nam sinh",
  "dob",
  "date of birth",
]);

const NOTE_HEADERS = new Set(["ghi chu", "ghichu", "note", "nhan xet"]);

function cleanMetaValue(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === CLASS_NAME_PLACEHOLDER || /^<.*>$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function extractInlineOrNextValue(row: unknown[], col: number, labelNorm: string): string | null {
  const cellText = String(row[col] ?? "").trim();
  const colonIdx = cellText.indexOf(":");
  if (colonIdx !== -1) {
    const afterColon = cellText.slice(colonIdx + 1).trim();
    if (afterColon) {
      return cleanMetaValue(afterColon);
    }
  }
  // Otherwise look at the immediate next non-empty cell that is not another metadata label
  const nextRaw = String(row[col + 1] ?? "").trim();
  const nextNorm = normalizeHeaderKey(nextRaw);
  if (
    nextRaw &&
    !nextNorm.startsWith("ten lop") &&
    !nextNorm.startsWith("khoi") &&
    !nextNorm.startsWith("nam hoc") &&
    !nextNorm.startsWith("ma lop")
  ) {
    return cleanMetaValue(nextRaw);
  }
  if (normalizeHeaderKey(cellText) === labelNorm && nextRaw) {
    return cleanMetaValue(nextRaw);
  }
  return null;
}

export function parseRosterWorkbookWithMeta(buffer: Buffer): RosterWorkbookMeta {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error("File Excel trống hoặc không hợp lệ.");
  }

  const workbook = XLSX.read(buffer, { type: "buffer" });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error("Không tìm thấy trang tính nào trong file Excel.");
  }

  let matchedMatrix: unknown[][] | null = null;
  let headerRowIdx = -1;
  let fullNameCol = -1;
  let lastNameCol = -1;
  let firstNameCol = -1;
  let phoneCol = -1;
  let dobCol = -1;
  let noteCol = -1;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });
    if (matrix.length === 0) continue;

    const maxHeaderScan = Math.min(matrix.length, 30);
    for (let r = 0; r < maxHeaderScan; r++) {
      const row = matrix[r];
      if (!Array.isArray(row)) continue;

      let candidateNameCol = -1;
      let candidateLastNameCol = -1;
      let candidateFirstNameCol = -1;
      let candidatePhoneCol = -1;
      let candidateDobCol = -1;
      let candidateNoteCol = -1;

      for (let c = 0; c < row.length; c++) {
        const norm = normalizeHeaderKey(row[c]);
        if (!norm) continue;
        if (candidateNameCol === -1 && FULL_NAME_HEADERS.has(norm)) {
          candidateNameCol = c;
        } else if (candidateLastNameCol === -1 && LAST_NAME_HEADERS.has(norm)) {
          candidateLastNameCol = c;
        } else if (candidateFirstNameCol === -1 && FIRST_NAME_HEADERS.has(norm)) {
          candidateFirstNameCol = c;
        } else if (candidatePhoneCol === -1 && PHONE_HEADERS.has(norm)) {
          candidatePhoneCol = c;
        } else if (candidateDobCol === -1 && DOB_HEADERS.has(norm)) {
          candidateDobCol = c;
        } else if (candidateNoteCol === -1 && NOTE_HEADERS.has(norm)) {
          candidateNoteCol = c;
        }
      }

      if (candidateNameCol !== -1 || (candidateLastNameCol !== -1 && candidateFirstNameCol !== -1)) {
        matchedMatrix = matrix;
        headerRowIdx = r;
        fullNameCol = candidateNameCol;
        lastNameCol = candidateLastNameCol;
        firstNameCol = candidateFirstNameCol;
        phoneCol = candidatePhoneCol;
        dobCol = candidateDobCol;
        noteCol = candidateNoteCol;
        break;
      }
    }

    if (matchedMatrix) break;
  }

  if (!matchedMatrix || headerRowIdx === -1 || (fullNameCol === -1 && (lastNameCol === -1 || firstNameCol === -1))) {
    throw new Error('File Excel thiếu cột bắt buộc "Họ và tên".');
  }

  let className: string | null = null;
  let grade: string | null = null;
  let academicYear: string | null = null;

  for (let r = 0; r < headerRowIdx; r++) {
    const row = matchedMatrix[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < row.length; c++) {
      const norm = normalizeHeaderKey(row[c]);
      if (!norm) continue;
      if (className === null && (norm === "ten lop" || norm.startsWith("ten lop "))) {
        className = extractInlineOrNextValue(row, c, "ten lop");
      } else if (grade === null && (norm === "khoi" || norm.startsWith("khoi "))) {
        grade = extractInlineOrNextValue(row, c, "khoi");
      } else if (academicYear === null && (norm === "nam hoc" || norm.startsWith("nam hoc "))) {
        academicYear = extractInlineOrNextValue(row, c, "nam hoc");
      }
    }
  }

  const rows: RosterRowInput[] = [];
  for (let r = headerRowIdx + 1; r < matchedMatrix.length; r++) {
    const row = matchedMatrix[r];
    if (!Array.isArray(row)) continue;

    let fullName = "";
    if (fullNameCol !== -1) {
      fullName = String(row[fullNameCol] ?? "").trim();
    } else {
      const last = String(row[lastNameCol] ?? "").trim();
      const first = String(row[firstNameCol] ?? "").trim();
      fullName = [last, first].filter(Boolean).join(" ").trim();
    }
    if (!fullName) continue;

    const normName = normalizeHeaderKey(fullName);
    if (
      normName === "tong" ||
      SUMMARY_NAME_PREFIXES.some((prefix) => normName === prefix || normName.startsWith(`${prefix} `))
    ) {
      continue;
    }

    const rawPhone = phoneCol !== -1 ? String(row[phoneCol] ?? "") : "";
    const digitsOnly = rawPhone.replace(/\D/g, "");
    const phone = digitsOnly.length > 0 ? digitsOnly : null;

    const rawDob = dobCol !== -1 ? String(row[dobCol] ?? "").trim() : "";
    const dateOfBirth = rawDob.length > 0 ? rawDob : null;

    const rawNote = noteCol !== -1 ? String(row[noteCol] ?? "").trim() : "";
    const note = rawNote.length > 0 ? rawNote : null;

    rows.push({
      fullName,
      phone,
      dateOfBirth,
      note,
    });
  }

  return { className, grade, academicYear, rows };
}

export function parseRosterWorkbook(buffer: Buffer): RosterRowInput[] {
  return parseRosterWorkbookWithMeta(buffer).rows;
}

const DEFAULT_SAMPLE_STUDENTS: RosterRowInput[] = [
  { fullName: "Nguyễn Văn An", phone: "0912345678", dateOfBirth: "15/05/2008", note: "Lớp trưởng" },
  { fullName: "Trần Thị Bình", phone: "0987654321", dateOfBirth: "20/11/2008", note: "Tổ trưởng tổ 1" },
  { fullName: "Lê Hoàng Nam", phone: "0905112233", dateOfBirth: "08/02/2008", note: null },
];

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

export async function buildSampleRosterWorkbook(
  opts: SampleRosterWorkbookOptions = {}
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Azuta";
  wb.created = new Date();

  const ws = wb.addWorksheet("DanhSachLop", {
    views: [{ state: "frozen", ySplit: 5 }],
  });

  ws.columns = [
    { key: "stt", width: 8 },
    { key: "fullName", width: 28 },
    { key: "phone", width: 18, style: { numFmt: "@" } },
    { key: "dateOfBirth", width: 15, style: { numFmt: "@" } },
    { key: "note", width: 28 },
  ];

  // Row 1: Title Banner
  ws.mergeCells("A1:E1");
  const titleCell = ws.getCell("A1");
  titleCell.value = "DANH SÁCH HỌC SINH LỚP";
  titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  titleCell.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(1).height = 30;

  // Row 2: Class Metadata (Tên lớp, Khối, Năm học)
  const metaRow = ws.getRow(2);
  metaRow.height = 24;
  ws.getCell("A2").value = "Tên lớp:";
  ws.getCell("A2").font = { bold: true, size: 11, color: { argb: "FF1E293B" } };
  ws.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };

  ws.getCell("B2").value = opts.className?.trim() || CLASS_NAME_PLACEHOLDER;
  ws.getCell("B2").font = { bold: true, size: 11, color: { argb: "FF0F172A" } };
  ws.getCell("B2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } };

  ws.getCell("C2").value = "Khối:";
  ws.getCell("C2").font = { bold: true, size: 11, color: { argb: "FF1E293B" } };
  ws.getCell("C2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  ws.getCell("C2").alignment = { horizontal: "right", vertical: "middle" };

  ws.getCell("D2").value = opts.grade?.trim() || "";
  ws.getCell("D2").numFmt = "@";
  ws.getCell("D2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } };

  ws.getCell("E2").value = `Năm học: ${opts.academicYear?.trim() || "2025-2026"}`;
  ws.getCell("E2").font = { size: 11, color: { argb: "FF1E293B" } };
  ws.getCell("E2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } };

  for (let c = 1; c <= 5; c++) {
    const cell = metaRow.getCell(c);
    cell.border = THIN_BORDER;
    if (!cell.alignment) cell.alignment = { vertical: "middle" };
  }

  // Row 3: Mã lớp + Instruction note
  const infoRow = ws.getRow(3);
  infoRow.height = 22;
  ws.getCell("A3").value = "Mã lớp:";
  ws.getCell("A3").font = { bold: true, size: 10, color: { argb: "FF334155" } };
  ws.getCell("A3").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  ws.getCell("A3").border = THIN_BORDER;

  ws.getCell("B3").value = opts.classCode?.trim() || "(Tự sinh khi tạo lớp)";
  ws.getCell("B3").font = { bold: Boolean(opts.classCode), size: 10, color: { argb: "FF334155" } };
  ws.getCell("B3").border = THIN_BORDER;

  ws.mergeCells("C3:E3");
  ws.getCell("C3").value =
    "Lưu ý: Điền tên lớp ở ô B2. Cột Họ và tên (*) bắt buộc; SĐT giữ dạng văn bản để không mất số 0 đầu.";
  ws.getCell("C3").font = { italic: true, size: 9, color: { argb: "FF475569" } };
  ws.getCell("C3").alignment = { vertical: "middle", wrapText: true };
  for (let c = 3; c <= 5; c++) {
    infoRow.getCell(c).border = THIN_BORDER;
  }

  // Row 4: Spacer
  ws.getRow(4).height = 8;

  // Row 5: Styled Header Row
  const headerRow = ws.getRow(5);
  headerRow.height = 24;
  const headers = ["STT", "Họ và tên (*)", "Số điện thoại", "Ngày sinh", "Ghi chú"];
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: idx === 0 ? "center" : "left",
    };
  });

  // Rows 6..55 (50 ready-framed rows or more if students > 50)
  const useSample = opts.includeSampleRows !== false;
  const rowsData = opts.students ?? (useSample ? DEFAULT_SAMPLE_STUDENTS : []);
  const frameCount = Math.max(50, rowsData.length);

  for (let i = 0; i < frameCount; i++) {
    const row = ws.getRow(6 + i);
    row.height = 20;
    const student = rowsData[i];

    const c1 = row.getCell(1);
    c1.value = i + 1;
    c1.alignment = { vertical: "middle", horizontal: "center" };

    const c2 = row.getCell(2);
    c2.value = student?.fullName ?? "";
    c2.alignment = { vertical: "middle", horizontal: "left" };

    const c3 = row.getCell(3);
    c3.numFmt = "@";
    c3.value = student?.phone ?? "";
    c3.alignment = { vertical: "middle", horizontal: "left" };

    const c4 = row.getCell(4);
    c4.numFmt = "@";
    c4.value = student?.dateOfBirth ?? "";
    c4.alignment = { vertical: "middle", horizontal: "left" };

    const c5 = row.getCell(5);
    c5.value = student?.note ?? "";
    c5.alignment = { vertical: "middle", horizontal: "left" };

    for (let col = 1; col <= 5; col++) {
      const cell = row.getCell(col);
      cell.border = THIN_BORDER;
      if (i % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
    }
  }

  // Sheet 2: Hướng dẫn
  const guideSheet = wb.addWorksheet("Hướng dẫn");
  guideSheet.columns = [
    { key: "step", width: 10 },
    { key: "detail", width: 78 },
  ];

  guideSheet.mergeCells("A1:B1");
  const gTitle = guideSheet.getCell("A1");
  gTitle.value = "HƯỚNG DẪN SỬ DỤNG KHUNG EXCEL DANH SÁCH LỚP AZUTA";
  gTitle.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  gTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  gTitle.alignment = { vertical: "middle", horizontal: "center" };
  guideSheet.getRow(1).height = 28;

  const guideSteps: Array<[string, string]> = [
    ["Bước 1", "Mở sheet 'DanhSachLop', điền Tên lớp vào ô màu vàng B2 (VD: 12A1 Toán), tùy chọn điền Khối (ô D2) và Năm học (ô E2)."],
    ["Bước 2", "Nhập danh sách học sinh bắt đầu từ dòng 6. Cột 'Họ và tên (*)' là bắt buộc; các dòng trống (chỉ có STT) sẽ tự động được bỏ qua."],
    ["Bước 3", "Cột 'Số điện thoại' và 'Ngày sinh' đã được định dạng sẵn kiểu Văn bản (@) để giữ nguyên số 0 ở đầu (VD: 0912345678)."],
    ["Bước 4", "Lưu file .xlsx và tải lên mục 'Tạo lớp nhanh từ file .xlsx' tại trang Quản lý lớp (hoặc 'Nhập file .xlsx' trong chi tiết lớp)."],
    ["Bước 5", "Gửi Mã lớp 6 ký tự hoặc link mời cho học sinh. Học sinh mở link, tìm đúng tên mình và bấm 'Đây là tôi' để gắn tài khoản."],
  ];

  guideSteps.forEach(([step, detail], idx) => {
    const r = guideSheet.getRow(idx + 3);
    r.height = 28;
    const sc = r.getCell(1);
    sc.value = step;
    sc.font = { bold: true, color: { argb: "FF1D4ED8" } };
    sc.alignment = { vertical: "middle", horizontal: "center" };
    sc.border = THIN_BORDER;

    const dc = r.getCell(2);
    dc.value = detail;
    dc.alignment = { vertical: "middle", wrapText: true };
    dc.border = THIN_BORDER;
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}

const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateUniqueFiveCharPasswords(count: number): string[] {
  if (count <= 0) return [];
  const used = new Set<string>();
  const result: string[] = [];
  while (result.length < count) {
    let pwd = "";
    for (let i = 0; i < 5; i++) {
      pwd += PASSWORD_ALPHABET[crypto.randomInt(0, PASSWORD_ALPHABET.length)];
    }
    if (!used.has(pwd)) {
      used.add(pwd);
      result.push(pwd);
    }
  }
  return result;
}

export interface StudentCredentialExportEntry {
  orderIndex: number;
  fullName: string;
  loginId: string;
  password: string;
  status: string;
  note?: string | null;
}

export async function buildStudentCredentialsWorkbook(opts: {
  className: string;
  classCode: string;
  entries: StudentCredentialExportEntry[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Azuta";
  wb.created = new Date();

  const ws = wb.addWorksheet("TaiKhoanHocSinh", {
    views: [{ state: "frozen", ySplit: 4 }],
  });

  ws.columns = [
    { key: "stt", width: 8 },
    { key: "fullName", width: 28 },
    { key: "loginId", width: 22, style: { numFmt: "@" } },
    { key: "password", width: 22, style: { numFmt: "@" } },
    { key: "status", width: 22 },
    { key: "note", width: 26 },
  ];

  // Row 1: Merged Title Banner
  ws.mergeCells("A1:F1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `TÀI KHOẢN & MẬT KHẨU HỌC SINH - LỚP ${opts.className.toUpperCase()}`;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  titleCell.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(1).height = 30;

  // Row 2: Subtitle
  ws.mergeCells("A2:F2");
  const subCell = ws.getCell("A2");
  subCell.value = `Mã lớp: ${opts.classCode} · Học sinh đăng nhập tại /login bằng "Tên đăng nhập" và "Mật khẩu (5 ký tự)" bên dưới.`;
  subCell.font = { italic: true, size: 10, color: { argb: "FF334155" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  subCell.alignment = { vertical: "middle", horizontal: "left" };
  ws.getRow(2).height = 22;

  // Row 3: Spacer
  ws.getRow(3).height = 8;

  // Row 4: Styled Header
  const headerRow = ws.getRow(4);
  headerRow.height = 24;
  const headers = [
    "STT",
    "Họ và tên",
    "Tên đăng nhập",
    "Mật khẩu (5 ký tự)",
    "Trạng thái",
    "Ghi chú",
  ];
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: idx === 0 || idx === 3 ? "center" : "left",
    };
  });

  opts.entries.forEach((entry, idx) => {
    const row = ws.getRow(5 + idx);
    row.height = 21;

    const c1 = row.getCell(1);
    c1.value = entry.orderIndex || idx + 1;
    c1.alignment = { vertical: "middle", horizontal: "center" };

    const c2 = row.getCell(2);
    c2.value = entry.fullName;
    c2.alignment = { vertical: "middle", horizontal: "left" };

    const c3 = row.getCell(3);
    c3.numFmt = "@";
    c3.value = entry.loginId;
    c3.font = { name: "Consolas", size: 10, color: { argb: "FF0F172A" } };
    c3.alignment = { vertical: "middle", horizontal: "left" };

    const c4 = row.getCell(4);
    c4.numFmt = "@";
    c4.value = entry.password;
    c4.font = { name: "Consolas", bold: true, size: 11, color: { argb: "FF0F172A" } };
    c4.alignment = { vertical: "middle", horizontal: "center" };

    const c5 = row.getCell(5);
    c5.value = entry.status;
    c5.alignment = { vertical: "middle", horizontal: "left" };

    const c6 = row.getCell(6);
    c6.value = entry.note ?? "";
    c6.alignment = { vertical: "middle", horizontal: "left" };

    for (let col = 1; col <= 6; col++) {
      const cell = row.getCell(col);
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
    }
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}

export interface QuickAccountExportEntry {
  orderIndex: number;
  loginId: string;
  password: string;
}

export async function buildQuickAccountsWorkbook(opts: {
  className: string;
  classCode: string;
  entries: QuickAccountExportEntry[];
}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Azuta";
  wb.created = new Date();

  const ws = wb.addWorksheet("TaiKhoanVaDiem", {
    views: [{ state: "frozen", ySplit: 4 }],
  });

  ws.columns = [
    { key: "stt", width: 8 },
    { key: "fullName", width: 28 },
    { key: "loginId", width: 22, style: { numFmt: "@" } },
    { key: "password", width: 18, style: { numFmt: "@" } },
    { key: "score", width: 14 },
    { key: "note", width: 26 },
  ];

  // Row 1: Merged Title Banner
  ws.mergeCells("A1:F1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `TÀI KHOẢN HỌC SINH & BẢNG ĐIỂM - LỚP ${opts.className.toUpperCase()}`;
  titleCell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  titleCell.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(1).height = 30;

  // Row 2: Subtitle
  ws.mergeCells("A2:F2");
  const subCell = ws.getCell("A2");
  subCell.value = `Mã lớp: ${opts.classCode} · Cột Họ và tên & Điểm để trống cho giáo viên điền. Học sinh đăng nhập tại /login bằng Tài khoản & Mật khẩu.`;
  subCell.font = { italic: true, size: 10, color: { argb: "FF334155" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  subCell.alignment = { vertical: "middle", horizontal: "left" };
  ws.getRow(2).height = 22;

  // Row 3: Spacer
  ws.getRow(3).height = 8;

  // Row 4: Styled Header
  const headerRow = ws.getRow(4);
  headerRow.height = 24;
  const headers = [
    "STT",
    "Họ và tên",
    "Tài khoản",
    "Mật khẩu",
    "Điểm",
    "Ghi chú",
  ];
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2563EB" } };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: "middle",
      horizontal: idx === 0 || idx === 3 || idx === 4 ? "center" : "left",
    };
  });

  opts.entries.forEach((entry, idx) => {
    const row = ws.getRow(5 + idx);
    row.height = 21;

    const c1 = row.getCell(1);
    c1.value = entry.orderIndex || idx + 1;
    c1.alignment = { vertical: "middle", horizontal: "center" };

    const c2 = row.getCell(2);
    c2.value = "";
    c2.alignment = { vertical: "middle", horizontal: "left" };

    const c3 = row.getCell(3);
    c3.numFmt = "@";
    c3.value = entry.loginId;
    c3.font = { name: "Consolas", size: 10, color: { argb: "FF0F172A" } };
    c3.alignment = { vertical: "middle", horizontal: "left" };

    const c4 = row.getCell(4);
    c4.numFmt = "@";
    c4.value = entry.password;
    c4.font = { name: "Consolas", bold: true, size: 11, color: { argb: "FF0F172A" } };
    c4.alignment = { vertical: "middle", horizontal: "center" };

    const c5 = row.getCell(5);
    c5.value = "";
    c5.alignment = { vertical: "middle", horizontal: "center" };

    const c6 = row.getCell(6);
    c6.value = "";
    c6.alignment = { vertical: "middle", horizontal: "left" };

    for (let col = 1; col <= 6; col++) {
      const cell = row.getCell(col);
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      }
    }
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}

export interface QuickAccountNameSyncRow {
  loginId: string;
  fullName: string;
  note: string | null;
}

const LOGIN_ID_HEADERS = new Set([
  "tai khoan",
  "taikhoan",
  "ten dang nhap",
  "tendangnhap",
  "login",
  "login id",
  "loginid",
  "username",
  "user",
  "ma dang nhap",
]);

export function parseQuickAccountNamesWorkbook(buffer: Buffer): QuickAccountNameSyncRow[] {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error("File Excel trống hoặc không hợp lệ.");
  }

  const workbook = XLSX.read(buffer, { type: "buffer" });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error("Không tìm thấy trang tính nào trong file Excel.");
  }

  let matchedMatrix: unknown[][] | null = null;
  let headerRowIdx = -1;
  let loginCol = -1;
  let fullNameCol = -1;
  let noteCol = -1;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });
    if (matrix.length === 0) continue;

    const maxHeaderScan = Math.min(matrix.length, 30);
    for (let r = 0; r < maxHeaderScan; r++) {
      const row = matrix[r];
      if (!Array.isArray(row)) continue;

      let candidateLoginCol = -1;
      let candidateNameCol = -1;
      let candidateNoteCol = -1;

      for (let c = 0; c < row.length; c++) {
        const norm = normalizeHeaderKey(row[c]);
        if (!norm) continue;
        if (candidateLoginCol === -1 && LOGIN_ID_HEADERS.has(norm)) {
          candidateLoginCol = c;
        } else if (candidateNameCol === -1 && FULL_NAME_HEADERS.has(norm)) {
          candidateNameCol = c;
        } else if (candidateNoteCol === -1 && NOTE_HEADERS.has(norm)) {
          candidateNoteCol = c;
        }
      }

      if (candidateLoginCol !== -1 && candidateNameCol !== -1) {
        matchedMatrix = matrix;
        headerRowIdx = r;
        loginCol = candidateLoginCol;
        fullNameCol = candidateNameCol;
        noteCol = candidateNoteCol;
        break;
      }
    }

    if (matchedMatrix) break;
  }

  if (!matchedMatrix || headerRowIdx === -1 || loginCol === -1 || fullNameCol === -1) {
    throw new Error('File Excel thiếu cột bắt buộc "Tài khoản" và "Họ và tên".');
  }

  const rows: QuickAccountNameSyncRow[] = [];
  for (let r = headerRowIdx + 1; r < matchedMatrix.length; r++) {
    const row = matchedMatrix[r];
    if (!Array.isArray(row)) continue;

    const loginId = String(row[loginCol] ?? "").trim();
    const fullName = String(row[fullNameCol] ?? "").trim();
    if (!loginId || !fullName) continue;

    if (/^<.*>$/.test(fullName) || /^[-_.…]+$/.test(fullName)) {
      continue;
    }

    const normLogin = normalizeHeaderKey(loginId);
    const normName = normalizeHeaderKey(fullName);
    if (!normName || LOGIN_ID_HEADERS.has(normLogin) || FULL_NAME_HEADERS.has(normName)) {
      continue;
    }
    if (
      normName === "tong" ||
      SUMMARY_NAME_PREFIXES.some((prefix) => normName === prefix || normName.startsWith(`${prefix} `))
    ) {
      continue;
    }

    const rawNote = noteCol !== -1 ? String(row[noteCol] ?? "").trim() : "";
    const note = rawNote.length > 0 && !/^<.*>$/.test(rawNote) ? rawNote : null;

    rows.push({
      loginId,
      fullName,
      note,
    });
  }

  return rows;
}
