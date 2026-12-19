"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, BookOpen, FileCheck2, Link2, Users } from "lucide-react";

type Mode = "exam" | "homework" | "class";

const MODES: Array<{
  id: Mode;
  label: string;
  placeholder: string;
  Icon: typeof FileCheck2;
}> = [
  {
    id: "exam",
    label: "Đề thi",
    placeholder: "Mã đề hoặc link /thi/...",
    Icon: FileCheck2,
  },
  {
    id: "homework",
    label: "Bài tập",
    placeholder: "Mã bài hoặc link /bt/...",
    Icon: BookOpen,
  },
  {
    id: "class",
    label: "Vào lớp",
    placeholder: "Mã lớp 6 ký tự (VD: AZ8K2P)",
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
      setError("Nhập mã hoặc đường dẫn.");
      return;
    }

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
      router.push(
        `/student/classes/join?code=${encodeURIComponent(joinMatch[1].toUpperCase())}`
      );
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
    <div className="relative rounded-3xl border border-white/80 bg-white/58 p-5 shadow-[0_16px_48px_rgba(15,23,42,0.1)] ring-1 ring-inset ring-white/70 backdrop-blur-2xl dark:border-white/12 dark:bg-slate-900/52 dark:shadow-[0_20px_56px_rgba(0,0,0,0.5)] dark:ring-white/8 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600/15 to-indigo-500/20 text-blue-600 ring-1 ring-inset ring-white/60 dark:from-sky-400/20 dark:to-indigo-500/20 dark:text-sky-300 dark:ring-white/10">
          <Link2 className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Truy cập nhanh
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Dán link hoặc nhập mã
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Chọn loại truy cập nhanh"
        className="mt-5 grid grid-cols-3 gap-1 rounded-2xl border border-white/65 bg-slate-900/[0.04] p-1 text-xs font-semibold dark:border-white/10 dark:bg-white/[0.05]"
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
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 transition ${
                isActive
                  ? "bg-white/90 text-blue-600 shadow-sm ring-1 ring-inset ring-white dark:bg-white/14 dark:text-sky-300 dark:ring-white/15"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (error) setError("");
          }}
          placeholder={activeMode.placeholder}
          className="flex-1 rounded-2xl border border-white/80 bg-white/75 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-inner shadow-slate-900/[0.02] backdrop-blur-md transition focus:border-blue-500/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none dark:border-white/12 dark:bg-slate-950/65 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400/70 dark:focus:bg-slate-950/85"
        />
        <button
          type="submit"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition hover:brightness-110 focus:ring-2 focus:ring-blue-500/40 focus:outline-none"
        >
          <span>Mở</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      {error && (
        <p className="mt-2.5 rounded-xl border border-rose-200/80 bg-rose-50/85 px-3 py-2 text-xs font-medium text-rose-700 backdrop-blur-md dark:border-rose-500/30 dark:bg-rose-950/45 dark:text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
