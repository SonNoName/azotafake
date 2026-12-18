"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, BookOpen, FileCheck2, Link2, Users } from "lucide-react";

type Mode = "exam" | "homework" | "class";

const MODES: Array<{
  id: Mode;
  label: string;
  placeholder: string;
  hint: string;
  Icon: typeof FileCheck2;
}> = [
  {
    id: "exam",
    label: "Làm đề thi",
    placeholder: "Nhập mã đề thi hoặc dán link /thi/...",
    hint: "Ví dụ: 0458979618 hoặc https://azotafake.vercel.app/thi/...",
    Icon: FileCheck2,
  },
  {
    id: "homework",
    label: "Nộp bài tập",
    placeholder: "Nhập mã bài tập hoặc dán link /bt/...",
    hint: "Dán link bài tập giáo viên gửi qua Zalo / lớp học.",
    Icon: BookOpen,
  },
  {
    id: "class",
    label: "Tham gia lớp",
    placeholder: "Nhập mã lớp 6 ký tự (VD: AZ8K2P)",
    hint: "Nhập mã lớp để tìm tên mình và xác nhận “Đây là tôi”.",
    Icon: Users,
  },
];

export function QuickAccessBox() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("exam");
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const activeMode = MODES.find((m) => m.id === mode) ?? MODES[0];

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
    <div className="relative rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-700/80 dark:bg-slate-900/90 dark:shadow-black/30 sm:p-7">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/70 dark:text-blue-400">
          <Link2 className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Truy cập nhanh bằng mã hoặc liên kết
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Dán link Azuta hoặc nhập mã đề thi, bài tập, lớp học do giáo viên gửi.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Chọn loại truy cập nhanh"
        className="mt-5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800/90"
      >
        {MODES.map(({ id, label, Icon }) => {
          const isActive = mode === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setMode(id);
                setError("");
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 transition ${
                isActive
                  ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-2.5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (error) setError("");
            }}
            placeholder={activeMode.placeholder}
            className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-400 dark:focus:bg-slate-950"
          />
          <button
            type="submit"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 focus:ring-2 focus:ring-blue-500/40 focus:outline-none"
          >
            <span>Mở ngay</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{activeMode.hint}</p>
      </form>

      {error && (
        <p className="mt-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
