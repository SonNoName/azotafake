import { Flame } from "lucide-react";
import type { StreakSummary } from "@/lib/streak";

export function StreakCard({ streak }: { streak: StreakSummary }) {
  const hasActiveStreak = streak.current > 0;
  const hint = streak.activeToday
    ? "Hôm nay bạn đã hoàn thành — giữ vững nhé!"
    : streak.current > 0
      ? "Làm 1 bài hôm nay để giữ chuỗi."
      : "Hoàn thành 1 bài thi hoặc bài tập để bắt đầu chuỗi.";

  return (
    <section
      aria-label="Chuỗi ngày học"
      className="glass-card max-w-md rounded-2xl border p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              hasActiveStreak
                ? "border-orange-400/30 bg-orange-500/12 text-orange-500 dark:border-orange-400/25 dark:bg-orange-500/15 dark:text-orange-400"
                : "border-slate-300/60 bg-slate-500/10 text-slate-400 dark:border-slate-700/60 dark:bg-slate-800/60 dark:text-slate-500"
            }`}
          >
            <Flame className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {streak.current}
              </span>
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                ngày liên tiếp
              </span>
            </div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Kỷ lục: {streak.longest} ngày
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5" aria-label="7 ngày gần nhất">
          {streak.last7.map((day, idx) => {
            const isToday = idx === streak.last7.length - 1;
            return (
              <div key={day.key} className="flex flex-col items-center gap-1">
                <span
                  title={`${day.label} (${day.key})`}
                  className={`h-3 w-3 rounded-full transition-colors ${
                    day.active
                      ? "bg-orange-500 shadow-sm shadow-orange-500/30 dark:bg-orange-400"
                      : "bg-slate-200/90 dark:bg-slate-700/70"
                  } ${
                    isToday
                      ? "ring-2 ring-orange-500/70 ring-offset-2 ring-offset-white dark:ring-orange-400/70 dark:ring-offset-slate-900"
                      : ""
                  }`}
                />
                <span
                  className={`text-[10px] leading-none ${
                    isToday
                      ? "font-bold text-slate-800 dark:text-slate-100"
                      : "font-medium text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-300">{hint}</p>
    </section>
  );
}
