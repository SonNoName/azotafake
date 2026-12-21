"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getActiveHoliday } from "@/lib/seasonal";

export function SeasonalOverlay() {
  const pathname = usePathname();
  const [now, setNow] = useState<Date | null>(null);
  const [holidayOverride, setHolidayOverride] = useState<string | null>(null);

  useEffect(() => {
    setNow(new Date());
    try {
      const param = new URLSearchParams(window.location.search).get("holiday");
      setHolidayOverride(param);
    } catch {
      setHolidayOverride(null);
    }

    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [pathname]);

  // Keep exam runner & entry distraction-free
  if (!now || pathname?.startsWith("/thi/")) {
    return null;
  }

  const holiday = getActiveHoliday(now, holidayOverride);
  if (!holiday) {
    return null;
  }

  const [m0 = "✨", m1 = m0, m2 = m0] = holiday.motif;

  return (
    <div aria-hidden="true" className="pointer-events-none print:hidden">
      {/* Top-edge holiday ribbon bar */}
      <div
        className={`fixed inset-x-0 top-0 z-40 h-1 bg-gradient-to-r ${holiday.ribbonGradient}`}
      />

      {/* Subtle top ambient gradient glow */}
      <div
        className="fixed inset-x-0 top-0 z-10 h-40"
        style={{ backgroundImage: holiday.accentGlow }}
      />

      {/* Lightweight static corner decorative motifs (zero animation loops) */}
      <span className="fixed top-16 left-4 z-10 select-none text-lg opacity-30 dark:opacity-35">
        {m0}
      </span>
      <span className="fixed top-20 right-5 z-10 select-none text-lg opacity-30 dark:opacity-35">
        {m1}
      </span>
      <span className="fixed bottom-12 left-5 z-10 hidden select-none text-lg opacity-25 sm:inline dark:opacity-30">
        {m2}
      </span>
      <span className="fixed top-1/2 left-3 z-10 hidden select-none text-base opacity-25 xl:inline dark:opacity-30">
        {m1}
      </span>
      <span className="fixed top-1/3 right-4 z-10 hidden select-none text-base opacity-25 xl:inline dark:opacity-30">
        {m0}
      </span>

      {/* Non-blocking compact holiday ribbon pill in bottom-right corner */}
      <div
        className={`glass-card fixed right-3 bottom-3 z-20 hidden items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-sm sm:inline-flex ${holiday.pillClass}`}
      >
        <span>{m0}</span>
        <span>{holiday.badge}</span>
        <span>{m2}</span>
      </div>
    </div>
  );
}
