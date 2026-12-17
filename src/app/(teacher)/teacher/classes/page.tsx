"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Classroom = {
  id: string;
  name: string;
  grade: string | null;
  academicYear: string | null;
  classCode: string;
  _count?: { rosterEntries: number };
};

export default function TeacherClassesPage() {
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [importClassName, setImportClassName] = useState("");
  const [importing, setImporting] = useState(false);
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
    const body = await res.json();
    if (!res.ok) return setError(body.error ?? "Không tạo được lớp.");
    setName("");
    setGrade("");
    setAcademicYear("");
    setNotice(`Đã tạo lớp "${body.classroom.name}" (Mã lớp: ${body.classroom.classCode}).`);
    load();
  }

  async function handleImportCreate(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setNotice("");
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (importClassName.trim()) {
        fd.append("className", importClassName.trim());
      }
      const res = await fetch("/api/classes/import-create", {
        method: "POST",
        body: fd,
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Không tạo được lớp từ file Excel.");
        return;
      }
      setImportClassName("");
      setNotice(
        `Đã tạo lớp "${body.classroom.name}" (Mã lớp: ${body.classroom.classCode}) với ${body.importedCount} học sinh.`
      );
      load();
    } catch {
      setError("Lỗi kết nối khi nhập file Excel.");
    } finally {
      setImporting(false);
      e.target.value = "";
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
            className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100"
          >
            Tải file Excel khung chuẩn (.xlsx)
          </a>
          <a
            href="/api/classes/roster-template?blank=1"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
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
            <button className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
              Tạo lớp
            </button>
          </div>
        </form>

        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-5">
          <h2 className="text-sm font-semibold text-slate-900">Tạo lớp nhanh từ file .xlsx</h2>
          <p className="text-xs text-slate-600">
            Điền Tên lớp (ô B2) và danh sách học sinh vào khung chuẩn, rồi chọn file để tạo lớp + nhập toàn bộ danh sách.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              placeholder="Tên lớp (nếu chưa điền trong Excel)"
              value={importClassName}
              onChange={(e) => setImportClassName(e.target.value)}
            />
            <label className="cursor-pointer rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              {importing ? "Đang xử lý..." : "Chọn file .xlsx & Tạo lớp"}
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                disabled={importing}
                onChange={handleImportCreate}
              />
            </label>
          </div>
        </div>
      </div>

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
            <div className="mt-3 pt-2 border-t border-slate-100">
              <Link
                href={`/teacher/classes/${c.id}`}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Mở danh sách học sinh &rarr;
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
