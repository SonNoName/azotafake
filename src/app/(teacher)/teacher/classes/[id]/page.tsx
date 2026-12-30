"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useRef, useState } from "react";

type Entry = {
  id: string;
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  note: string | null;
  studentId: string | null;
  reverifyRequestedAt: string | null;
  student: { fullName: string; email: string | null } | null;
};

type Classroom = {
  id: string;
  name: string;
  grade: string | null;
  academicYear: string | null;
  classCode: string;
  rosterEntries: Entry[];
};

export default function TeacherClassDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [cls, setCls] = useState<Classroom | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [pwdMode, setPwdMode] = useState<"unbound_only" | "all">("unbound_only");
  const [generatingPwds, setGeneratingPwds] = useState(false);
  const [quickAddCount, setQuickAddCount] = useState("40");
  const [addingQuickAccounts, setAddingQuickAccounts] = useState(false);
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    dateOfBirth: "",
    note: "",
  });

  const load = useCallback(async () => {
    const res = await fetch(`/api/classes/${id}`, { cache: "no-store" });
    if (res.ok) setCls((await res.json()).classroom);
    else setErr((await res.json()).error ?? "Không tải được lớp.");
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function copyLink() {
    if (!cls) return;
    const link = `${window.location.origin}/student/classes/join?code=${cls.classCode}`;
    await navigator.clipboard.writeText(link);
    setErr("");
    setMsg("Đã sao chép liên kết mời học sinh.");
  }

  async function importXlsx(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr("");
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/classes/${id}/roster/import`, {
        method: "POST",
        body: fd,
      });
      const raw = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        data = {};
      }
      if (res.ok) {
        setMsg(`Đã nhập thành công ${String(data.importedCount ?? "")} học sinh từ Excel.`);
      } else {
        setErr(
          typeof data.error === "string"
            ? data.error
            : `Nhập file thất bại (HTTP ${res.status}).`
        );
      }
    } catch {
      setErr("Không thể kết nối máy chủ khi nhập file Excel.");
    } finally {
      e.target.value = "";
      load();
    }
  }

  async function addManual(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setMsg("");
    const res = await fetch(`/api/classes/${id}/roster`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) return setErr((await res.json()).error ?? "Không thêm được học sinh.");
    setForm({ fullName: "", phone: "", dateOfBirth: "", note: "" });
    setMsg("Đã thêm học sinh vào danh sách.");
    load();
  }

  async function unverify(entryId: string) {
    setErr("");
    const res = await fetch(`/api/classes/${id}/roster/${entryId}/unverify`, {
      method: "POST",
    });
    if (!res.ok) setErr((await res.json()).error ?? "Lỗi hủy xác thực.");
    else setMsg("Đã gửi yêu cầu học sinh xác thực lại.");
    load();
  }

  async function generatePasswords() {
    if (!cls) return;
    setErr("");
    setMsg("");
    setGeneratingPwds(true);
    try {
      const res = await fetch(`/api/classes/${id}/roster/generate-passwords`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: pwdMode }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErr(body.error ?? "Không cấp được mật khẩu học sinh.");
        return;
      }
      const generatedCount = res.headers.get("X-Generated-Count") ?? "";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mat-khau-hs-${cls.classCode}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg(
        `Đã cấp mật khẩu 5 ký tự (${generatedCount || cls.rosterEntries.length} tài khoản) và tải file Excel về máy.`
      );
      load();
    } catch {
      setErr("Lỗi kết nối khi cấp mật khẩu học sinh.");
    } finally {
      setGeneratingPwds(false);
    }
  }

  async function generateQuickAddAccounts() {
    if (!cls) return;
    const parsedCount = Number(quickAddCount);
    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 120) {
      setErr("Số lượng tài khoản thêm mới phải là số nguyên từ 1 đến 120.");
      return;
    }
    setErr("");
    setMsg("");
    setAddingQuickAccounts(true);
    try {
      const res = await fetch("/api/classes/quick-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId: id, count: parsedCount }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErr(
          typeof body.error === "string"
            ? body.error
            : `Không tạo thêm được tài khoản nhanh (HTTP ${res.status}).`
        );
        return;
      }
      const classCode = res.headers.get("X-Class-Code") ?? cls.classCode;
      const generatedCount = res.headers.get("X-Generated-Count") ?? String(parsedCount);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tai-khoan-nhanh-${classCode}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg(
        `Đã tạo thêm ${generatedCount} tài khoản trống (Mã lớp: ${classCode}) và tải file Excel về máy.`
      );
      load();
    } catch {
      setErr("Lỗi kết nối khi tạo thêm tài khoản nhanh.");
    } finally {
      setAddingQuickAccounts(false);
    }
  }

  if (!cls) {
    return (
      <main className="mx-auto max-w-5xl p-6 text-sm text-slate-600">
        {err || "Đang tải lớp học..."}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/teacher/classes" className="text-xs font-medium text-blue-600 hover:underline">
            &larr; Quay lại Quản lý lớp
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{cls.name}</h1>
          <p className="mt-1 text-sm text-slate-600">
            Mã lớp:{" "}
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-base font-semibold text-slate-900">
              {cls.classCode}
            </span>
            {cls.grade ? ` · Khối ${cls.grade}` : ""}
            {cls.academicYear ? ` · ${cls.academicYear}` : ""}
            <button
              type="button"
              onClick={copyLink}
              className="ml-3 font-medium text-blue-600 hover:underline"
            >
              Sao chép liên kết mời
            </button>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="sr-only"
            onChange={importXlsx}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Nhập file .xlsx
          </button>
          <a
            className="inline-flex min-h-[42px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            href={`/api/classes/${id}/roster/template`}
          >
            Tải khung Excel của lớp
          </a>
          <a
            className="inline-flex min-h-[42px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-100"
            href={`/api/classes/${id}/roster/template?withStudents=1`}
          >
            Xuất danh sách lớp (.xlsx)
          </a>
          <Link
            href={`/teacher/classes/${id}/exam-report`}
            className="inline-flex min-h-[42px] items-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
          >
            In DS HS đã làm đề
          </Link>
        </div>
      </div>

      <section className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-400/25 dark:bg-indigo-950/35">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cấp mật khẩu 5 ký tự (.xlsx)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Tạo tài khoản và mật khẩu ngẫu nhiên 5 ký tự duy nhất cho từng học sinh, xuất file Excel gửi lớp đăng nhập ngay.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={pwdMode}
              onChange={(e) => setPwdMode(e.target.value as "unbound_only" | "all")}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
            >
              <option value="unbound_only">Chỉ HS chưa có tài khoản</option>
              <option value="all">Tạo lại mật khẩu mới cho cả lớp</option>
            </select>
            <button
              type="button"
              disabled={generatingPwds || cls.rosterEntries.length === 0}
              onClick={generatePasswords}
              className="min-h-[44px] rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {generatingPwds ? "Đang tạo..." : "Cấp mật khẩu & Tải Excel"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-indigo-200/70 pt-3 dark:border-indigo-400/20">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Tạo nhanh thêm tài khoản trống (.xlsx)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Thêm nhanh các dòng tài khoản mới kèm mật khẩu 5 ký tự, để trống cột Họ và tên + Điểm trong file Excel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="quick-add-count" className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Số lượng
            </label>
            <input
              id="quick-add-count"
              type="number"
              min={1}
              max={120}
              value={quickAddCount}
              onChange={(e) => setQuickAddCount(e.target.value)}
              className="min-h-[44px] w-24 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/15 dark:bg-slate-950/75 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={addingQuickAccounts}
              onClick={generateQuickAddAccounts}
              className="min-h-[44px] rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-sky-600 dark:hover:bg-sky-500"
            >
              {addingQuickAccounts ? "Đang tạo thêm..." : "Tạo thêm & Tải Excel"}
            </button>
          </div>
        </div>
      </section>

      <form
        onSubmit={addManual}
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4"
      >
        <input
          className="flex-1 min-w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          placeholder="Họ và tên (*)"
          value={form.fullName}
          onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          required
        />
        <input
          className="w-36 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          placeholder="Số điện thoại"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
        />
        <input
          className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          placeholder="Ngày sinh"
          value={form.dateOfBirth}
          onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
        />
        <input
          className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          placeholder="Ghi chú"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
        />
        <button className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100">
          + Thêm học sinh
        </button>
      </form>

      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {msg}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase text-slate-600">
              <th className="p-3">#</th>
              <th className="p-3">Họ và tên</th>
              <th className="p-3">Số điện thoại</th>
              <th className="p-3">Ngày sinh</th>
              <th className="p-3">Ghi chú</th>
              <th className="p-3">Tài khoản liên kết</th>
              <th className="p-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {cls.rosterEntries.map((e, i) => (
              <tr key={e.id} className="border-b border-slate-100 last:border-none">
                <td className="p-3 text-slate-500">{i + 1}</td>
                <td className="p-3 font-medium text-slate-900">{e.fullName}</td>
                <td className="p-3 font-mono text-xs text-slate-700">{e.phone || "—"}</td>
                <td className="p-3 text-slate-600">{e.dateOfBirth || "—"}</td>
                <td className="p-3 text-slate-600">{e.note || "—"}</td>
                <td className="p-3">
                  {e.student ? (
                    <span className="inline-block rounded bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                      {e.student.fullName}
                      {e.student.email ? ` (${e.student.email})` : ""}
                    </span>
                  ) : e.reverifyRequestedAt ? (
                    <span className="inline-block rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                      Chờ xác thực lại
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Chưa liên kết</span>
                  )}
                </td>
                <td className="p-3 text-right">
                  {e.studentId && (
                    <button
                      type="button"
                      onClick={() => unverify(e.id)}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      Yêu cầu xác thực lại
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {cls.rosterEntries.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-slate-500">
                  Chưa có học sinh nào trong lớp. Hãy nhập file .xlsx hoặc thêm thủ công.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
