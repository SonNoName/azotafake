"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Classroom = {
  id: string;
  name: string;
  grade: string | null;
  academicYear: string | null;
  classCode: string;
  _count?: { rosterEntries: number };
};

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export default function TeacherClassesPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [importClassName, setImportClassName] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [quickClassName, setQuickClassName] = useState("");
  const [quickCount, setQuickCount] = useState("40");
  const [quickCreating, setQuickCreating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const res = await fetch("/api/classes", { cache: "no-store" });
    if (res.ok) setClasses((await res.json()).classrooms);
  }

  useEffect(() => {
    load();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    const res = await fetch("/api/classes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, grade, academicYear }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return setError(
        typeof body.error === "string" ? body.error : `Không tạo được lớp (HTTP ${res.status}).`
      );
    }
    const created = body.classroom as Classroom;
    setName("");
    setGrade("");
    setAcademicYear("");
    setNotice(`Đã tạo lớp "${created.name}" (Mã lớp: ${created.classCode}).`);
    load();
  }

  async function submitImportCreate(fileToUpload: File) {
    setError("");
    setNotice("");
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", fileToUpload);
      if (importClassName.trim()) {
        fd.append("className", importClassName.trim());
      }
      const res = await fetch("/api/classes/import-create", {
        method: "POST",
        body: fd,
      });
      const body = await parseJsonSafe(res);
      if (!res.ok) {
        setError(
          typeof body.error === "string"
            ? body.error
            : `Không tạo được lớp từ file Excel (HTTP ${res.status}).`
        );
        return;
      }
      const created = body.classroom as Classroom;
      const importedCount = Number(body.importedCount ?? 0);
      setImportClassName("");
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice(
        `Đã tạo lớp "${created.name}" (Mã lớp: ${created.classCode}) với ${importedCount} học sinh.`
      );
      load();
    } catch {
      setError("Không thể kết nối máy chủ khi nhập file Excel.");
    } finally {
      setImporting(false);
    }
  }

  function handleFilePicked(file: File | null | undefined) {
    if (!file) return;
    setSelectedFile(file);
    void submitImportCreate(file);
  }

  async function submitQuickAccounts(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = quickClassName.trim();
    const parsedCount = Number(quickCount);
    if (!trimmedName) {
      setError("Vui lòng nhập tên lớp.");
      return;
    }
    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 120) {
      setError("Số lượng tài khoản phải là số nguyên từ 1 đến 120.");
      return;
    }
    setError("");
    setNotice("");
    setQuickCreating(true);
    try {
      const res = await fetch("/api/classes/quick-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ className: trimmedName, count: parsedCount }),
      });
      if (!res.ok) {
        const body = await parseJsonSafe(res);
        setError(
          typeof body.error === "string"
            ? body.error
            : `Không tạo nhanh được tài khoản (HTTP ${res.status}).`
        );
        return;
      }
      const classCode = res.headers.get("X-Class-Code") ?? "";
      const generatedCount = res.headers.get("X-Generated-Count") ?? String(parsedCount);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tai-khoan-nhanh-${classCode || "lop"}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setQuickClassName("");
      setQuickCount("40");
      setNotice(
        `Đã tạo nhanh lớp "${trimmedName}" (Mã lớp: ${classCode || "mới"}) với ${generatedCount} tài khoản và tải file Excel về máy.`
      );
      load();
    } catch {
      setError("Không thể kết nối máy chủ khi tạo nhanh tài khoản.");
    } finally {
      setQuickCreating(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý lớp</h1>
          <p className="text-sm text-slate-500">
            Tạo lớp thủ công hoặc tải khung Excel chuẩn có sẵn 50 dòng để tạo lớp chỉ với 1 lần tải lên.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/classes/roster-template"
            className="inline-flex min-h-[42px] items-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
          >
            Tải file Excel khung chuẩn (.xlsx)
          </a>
          <a
            href="/api/classes/roster-template?blank=1"
            className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Tải khung trống (50 dòng)
          </a>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={create} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">Tạo lớp thủ công</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              placeholder="Tên lớp (VD: 12A1 Toán)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <input
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Khối (tùy chọn)"
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Năm học (VD: 2025-2026)"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
            />
            <button className="min-h-[44px] rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
              Tạo lớp
            </button>
          </div>
        </form>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFilePicked(e.dataTransfer.files?.[0]);
          }}
          className={`space-y-3 rounded-xl border p-5 transition ${
            isDragging
              ? "border-emerald-500 bg-emerald-50"
              : "border-emerald-200 bg-emerald-50/40"
          }`}
        >
          <h2 className="text-sm font-semibold text-slate-900">Tạo lớp nhanh từ file .xlsx</h2>
          <p className="text-xs text-slate-600">
            Kéo thả file `.xlsx`/`.xls`/`.csv` vào đây hoặc bấm chọn file. Hỗ trợ cả cột <em>Họ và tên</em> lẫn tách <em>Họ đệm</em> + <em>Tên</em>.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="sr-only"
            disabled={importing}
            onChange={(e) => handleFilePicked(e.target.files?.[0])}
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="flex-1 min-w-44 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              placeholder="Tên lớp (nếu chưa điền trong Excel)"
              value={importClassName}
              onChange={(e) => setImportClassName(e.target.value)}
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {importing ? "Đang xử lý..." : "Chọn file .xlsx & Tạo lớp"}
            </button>
          </div>
          {selectedFile && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
              <span className="truncate font-medium text-slate-700">
                File đã chọn: {selectedFile.name}
              </span>
              <button
                type="button"
                disabled={importing}
                onClick={() => void submitImportCreate(selectedFile)}
                className="min-h-[40px] shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {importing ? "Đang tạo..." : "Tạo lớp từ file đã chọn"}
              </button>
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={submitQuickAccounts}
        className="glass-card space-y-3 rounded-2xl border border-indigo-200/80 p-5 dark:border-indigo-400/25"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Tạo nhanh tài khoản HS (.xlsx)
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Chỉ cần nhập tên lớp và số lượng — tự tạo tài khoản &amp; mật khẩu sẵn, để trống cột Họ và tên + Điểm trong file Excel.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-48 flex-1">
            <label
              htmlFor="quick-class-name"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Tên lớp
            </label>
            <input
              id="quick-class-name"
              type="text"
              required
              placeholder="Tên lớp (VD: 11A1)"
              value={quickClassName}
              onChange={(e) => setQuickClassName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-400"
            />
          </div>
          <div>
            <label
              htmlFor="quick-account-count"
              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Số lượng
            </label>
            <input
              id="quick-account-count"
              type="number"
              min={1}
              max={120}
              required
              value={quickCount}
              onChange={(e) => setQuickCount(e.target.value)}
              className="min-h-[44px] w-28 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={quickCreating}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {quickCreating ? "Đang tạo & xuất Excel..." : "Tạo nhanh & Tải Excel"}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {classes.map((c) => (
          <li
            key={c.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div>
              <Link
                href={`/teacher/classes/${c.id}`}
                className="text-base font-semibold text-blue-700 hover:underline"
              >
                {c.name}
              </Link>
              <p className="mt-1 text-sm text-slate-600">
                Mã lớp:{" "}
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-800">
                  {c.classCode}
                </span>
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {c.grade ? `Khối ${c.grade}` : "Chưa đặt khối"}
                {c.academicYear ? ` · ${c.academicYear}` : ""}
                {typeof c._count?.rosterEntries === "number"
                  ? ` · ${c._count.rosterEntries} học sinh`
                  : ""}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-sm font-medium">
              <Link
                href={`/teacher/classes/${c.id}`}
                className="inline-flex min-h-[40px] items-center text-blue-600 hover:underline"
              >
                Danh sách HS &rarr;
              </Link>
              <Link
                href={`/teacher/classes/${c.id}/exam-report`}
                className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 px-3.5 py-2 text-slate-700 hover:bg-slate-50"
              >
                In DS HS đã làm đề
              </Link>
            </div>
          </li>
        ))}
        {classes.length === 0 && (
          <li className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Chưa có lớp nào.
          </li>
        )}
      </ul>
    </main>
  );
}
