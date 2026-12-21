"use client";

import { useEffect, useState } from "react";
import {
  Award,
  Clock,
  Flag,
  Flower2,
  Heart,
  Moon,
  PartyPopper,
  Snowflake,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
} from "lucide-react";
import {
  formatLocalDateTimeVi,
  getActiveHoliday,
  getGreetingByHour,
  type GreetingPeriod,
  type HolidayIconName,
} from "@/lib/seasonal";

function TimeOfDayIcon({ period }: { period: GreetingPeriod }) {
  switch (period) {
    case "morning":
      return <Sunrise className="h-5 w-5 text-amber-500 dark:text-amber-300" />;
    case "noon":
      return <Sun className="h-5 w-5 text-orange-500 dark:text-amber-300" />;
    case "afternoon":
      return <Sun className="h-5 w-5 text-sky-500 dark:text-sky-300" />;
    case "evening":
      return <Sunset className="h-5 w-5 text-indigo-500 dark:text-indigo-300" />;
    case "night":
      return <Moon className="h-5 w-5 text-indigo-500 dark:text-sky-300" />;
  }
}

function HolidayIcon({ icon }: { icon: HolidayIconName }) {
  switch (icon) {
    case "sparkles":
      return <Sparkles className="h-3.5 w-3.5 shrink-0" />;
    case "party":
      return <PartyPopper className="h-3.5 w-3.5 shrink-0" />;
    case "heart":
      return <Heart className="h-3.5 w-3.5 shrink-0" />;
    case "flower":
      return <Flower2 className="h-3.5 w-3.5 shrink-0" />;
    case "flag":
      return <Flag className="h-3.5 w-3.5 shrink-0" />;
    case "award":
      return <Award className="h-3.5 w-3.5 shrink-0" />;
    case "snowflake":
      return <Snowflake className="h-3.5 w-3.5 shrink-0" />;
  }
}

export function GreetingBanner({ userName }: { userName?: string | null }) {
  const [now, setNow] = useState<Date | null>(null);
  const [holidayOverride, setHolidayOverride] = useState<string | null>(null);

  useEffect(() => {
    setNow(new Date());
    try {
      const param = new URLSearchParams(window.location.search).get("holiday");
      if (param) setHolidayOverride(param);
    } catch {
      // Ignore query parsing errors in restricted environments
    }

    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30_000);

    return () => window.clearInterval(timer);
  }, []);

  if (!now) {
    return (
      <div
        aria-hidden="true"
        className="glass-card min-h-[84px] w-full rounded-3xl border opacity-60"
      />
    );
  }

  const greeting = getGreetingByHour(now.getHours());
  const holiday = getActiveHoliday(now, holidayOverride);
  const { time, dateLabel } = formatLocalDateTimeVi(now);
  const cleanName = userName?.trim();

  return (
    <>
      {holiday && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-20 h-44"
          style={{ backgroundImage: holiday.accentGlow }}
        />
      )}

      <section
        aria-label="Lời chào theo thời gian"
        className={`glass-card relative w-full overflow-hidden rounded-3xl border px-5 py-4 sm:px-6 ${
          holiday ? holiday.borderClass : ""
        }`}
      >
        {holiday && (
          <>
            <div
              aria-hidden="true"
              className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${holiday.ribbonGradient}`}
            />
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute top-3 -right-9 rotate-[28deg] bg-gradient-to-r ${holiday.ribbonGradient} px-10 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase shadow-sm`}
            >
              {holiday.badge}
            </div>
          </>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5 pr-6 sm:pr-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/70 bg-white/60 shadow-xs dark:border-white/15 dark:bg-white/10">
              <TimeOfDayIcon period={greeting.period} />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                  {greeting.greeting}
                  {cleanName ? `, ${cleanName}` : ""}!
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                {greeting.subtitle}
              </p>

              {holiday && (
                <div
                  className={`mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${holiday.pillClass}`}
                >
                  <HolidayIcon icon={holiday.icon} />
                  <span className="truncate">
                    {holiday.name}: {holiday.wish}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center self-start sm:self-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/75 bg-white/60 px-3 py-1.5 text-xs font-semibold tabular-nums text-slate-700 shadow-xs dark:border-white/15 dark:bg-white/10 dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-sky-300" />
              <span>{time}</span>
              <span className="text-slate-400">·</span>
              <span>{dateLabel}</span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
