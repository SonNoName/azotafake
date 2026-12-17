"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Mode = "exam" | "homework" | "class";

export function QuickAccessBox() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("exam");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const raw = input.trim();
    if (!raw) {
      setError("Vui lòng nhập mã hoặc đường dẫn.");
      return;
    }

    // Support pasting full URLs or paths like /bt/abc or /thi/xyz
    const btMatch = raw.match(/\/bt\/([A-Za-z0-9_-]+)/i);
    if (btMatch) {
      router.push(`/bt/${btMatch[1]}`);
      return;
    }
    const thiMatch = raw.match(/\/thi\/([A-Za-z0-9_-]+)/i);
    if (thiMatch) {
      router.push(`/thi/${thiMatch[1]}`);
      return;
    }
    const joinMatch = raw.match(/[?&]code=([A-Za-z0-9]+)/i);
    if (joinMatch) {
      router.push(`/student/classes/join?code=${encodeURIComponent(joinMatch[1].toUpperCase())}`);
      return;
    }

    if (mode === "homework") {
      router.push(`/bt/${encodeURIComponent(raw)}`);
    } else if (mode === "exam") {
      router.push(`/thi/${encodeURIComponent(raw)}`);
    } else {
      router.push(`/student/classes/join?code=${encodeURIComponent(raw.toUpperCase())}`);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">
        Truy cập nhanh bằng mã hoặc liên kết
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        Dán link Azota hoặc nhập mã bài tập, mã đề thi, mã lớp học do giáo viên gửi.
      </p>

      <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setMode("exam")}
          className={`rounded-lg py-2 transition ${
            mode === "exam" ? "bg-white text-blue-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Làm đề thi
        </button>
        <button
          type="button"
          onClick={() => setMode("homework")}
          className={`rounded-lg py-2 transition ${
            mode === "homework" ? "bg-white text-blue-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Nộp bài tập
        </button>
        <button
          type="button"
          onClick={() => setMode("class")}
          className={`rounded-lg py-2 transition ${
            mode === "class" ? "bg-white text-blue-600 shadow-xs" : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Tham gia lớp
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            mode === "exam"
              ? "Nhập mã đề thi hoặc link /thi/..."
              : mode === "homework"
                ? "Nhập mã bài tập hoặc link /bt/..."
                : "Nhập mã lớp 6 ký tự (VD: AZ8K2P)"
          }
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Mở ngay
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
