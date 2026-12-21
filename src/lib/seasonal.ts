export type GreetingPeriod =
  | "morning"
  | "noon"
  | "afternoon"
  | "evening"
  | "night";

export interface GreetingInfo {
  period: GreetingPeriod;
  greeting: string;
  subtitle: string;
}

export type HolidayKey =
  | "tet"
  | "new_year"
  | "valentine"
  | "women_int"
  | "reunification"
  | "national_day"
  | "women_vn"
  | "teachers_day"
  | "christmas";

export type HolidayIconName =
  | "sparkles"
  | "party"
  | "heart"
  | "flower"
  | "flag"
  | "award"
  | "snowflake";

export interface HolidayTheme {
  key: HolidayKey;
  name: string;
  badge: string;
  wish: string;
  ribbonGradient: string;
  accentGlow: string;
  pillClass: string;
  borderClass: string;
  icon: HolidayIconName;
}

export function getGreetingByHour(hour: number): GreetingInfo {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;

  if (normalized >= 5 && normalized <= 10) {
    return {
      period: "morning",
      greeting: "Chào buổi sáng",
      subtitle: "Chúc bạn một ngày học tập thật nhiều năng lượng và hiệu quả.",
    };
  }
  if (normalized >= 11 && normalized <= 12) {
    return {
      period: "noon",
      greeting: "Chào buổi trưa",
      subtitle: "Dành chút thời gian nghỉ ngơi để nạp lại năng lượng nhé.",
    };
  }
  if (normalized >= 13 && normalized <= 17) {
    return {
      period: "afternoon",
      greeting: "Chào buổi chiều",
      subtitle: "Giữ vững nhịp độ, hoàn thành tốt bài tập và ôn luyện hôm nay.",
    };
  }
  if (normalized >= 18 && normalized <= 21) {
    return {
      period: "evening",
      greeting: "Chào buổi tối an lành",
      subtitle: "Thư giãn nhẹ nhàng và ôn tập thật tập trung nhé.",
    };
  }
  return {
    period: "night",
    greeting: "Chúc ngủ ngon",
    subtitle: "Khuya rồi, nghỉ ngơi sớm để giữ sức khỏe cho ngày mai nhé.",
  };
}

// Lunar New Year (Tết Nguyên Đán) inclusive local date windows [start, end] for 2025-2035
const TET_WINDOWS: Array<[string, string]> = [
  ["2025-01-25", "2025-02-02"],
  ["2026-02-14", "2026-02-22"],
  ["2027-02-03", "2027-02-11"],
  ["2028-01-23", "2028-01-31"],
  ["2029-02-10", "2029-02-18"],
  ["2030-01-31", "2030-02-08"],
  ["2031-01-20", "2031-01-28"],
  ["2032-02-08", "2032-02-16"],
  ["2033-01-28", "2033-02-05"],
  ["2034-02-16", "2034-02-24"],
  ["2035-02-05", "2035-02-13"],
];

const HOLIDAY_THEMES: Record<HolidayKey, HolidayTheme> = {
  tet: {
    key: "tet",
    name: "Tết Nguyên Đán",
    badge: "Chúc Mừng Năm Mới",
    wish: "Chúc thầy cô và các bạn năm mới an khang, học giỏi, vạn sự như ý!",
    ribbonGradient: "from-red-600 via-rose-500 to-amber-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(239, 68, 68, 0.2), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(245, 158, 11, 0.16), transparent 70%)",
    pillClass:
      "border-red-200/80 bg-red-50/80 text-red-700 dark:border-red-400/30 dark:bg-red-950/45 dark:text-red-200",
    borderClass: "border-red-300/65 dark:border-red-400/30",
    icon: "sparkles",
  },
  new_year: {
    key: "new_year",
    name: "Tết Dương lịch",
    badge: "Happy New Year",
    wish: "Chúc mừng năm mới! Khởi đầu năm mới thật rực rỡ và nhiều thành tích.",
    ribbonGradient: "from-indigo-600 via-blue-500 to-amber-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(99, 102, 241, 0.2), transparent 70%), radial-gradient(36rem 14rem at 25% 0%, rgba(251, 191, 36, 0.16), transparent 70%)",
    pillClass:
      "border-indigo-200/80 bg-indigo-50/80 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-950/45 dark:text-indigo-200",
    borderClass: "border-indigo-300/65 dark:border-indigo-400/30",
    icon: "party",
  },
  valentine: {
    key: "valentine",
    name: "Lễ Tình nhân 14/2",
    badge: "Happy Valentine",
    wish: "Gửi trọn yêu thương, lan tỏa niềm vui đến thầy cô, bạn bè và gia đình.",
    ribbonGradient: "from-rose-500 via-pink-500 to-fuchsia-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(244, 63, 94, 0.18), transparent 70%), radial-gradient(36rem 14rem at 70% 0%, rgba(236, 72, 153, 0.16), transparent 70%)",
    pillClass:
      "border-rose-200/80 bg-rose-50/80 text-rose-700 dark:border-rose-400/30 dark:bg-rose-950/45 dark:text-rose-200",
    borderClass: "border-rose-300/65 dark:border-rose-400/30",
    icon: "heart",
  },
  women_int: {
    key: "women_int",
    name: "Quốc tế Phụ nữ 8/3",
    badge: "Chúc mừng 8/3",
    wish: "Chúc các cô giáo và nữ sinh luôn rạng rỡ, tự tin và hạnh phúc!",
    ribbonGradient: "from-pink-500 via-fuchsia-500 to-rose-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(236, 72, 153, 0.18), transparent 70%), radial-gradient(36rem 14rem at 30% 0%, rgba(217, 70, 239, 0.14), transparent 70%)",
    pillClass:
      "border-pink-200/80 bg-pink-50/80 text-pink-700 dark:border-pink-400/30 dark:bg-pink-950/45 dark:text-pink-200",
    borderClass: "border-pink-300/65 dark:border-pink-400/30",
    icon: "flower",
  },
  reunification: {
    key: "reunification",
    name: "Lễ 30/4 – 1/5",
    badge: "Chào mừng 30/4 - 1/5",
    wish: "Chúc kỳ nghỉ lễ 30/4 – 1/5 thật vui tươi, an toàn và ý nghĩa!",
    ribbonGradient: "from-red-600 via-red-500 to-amber-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(220, 38, 38, 0.18), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(245, 158, 11, 0.16), transparent 70%)",
    pillClass:
      "border-red-200/80 bg-red-50/80 text-red-700 dark:border-red-400/30 dark:bg-red-950/45 dark:text-red-200",
    borderClass: "border-red-300/65 dark:border-red-400/30",
    icon: "flag",
  },
  national_day: {
    key: "national_day",
    name: "Quốc khánh 2/9",
    badge: "Quốc khánh 2/9",
    wish: "Chào mừng ngày Quốc khánh 2/9 — tự hào và vững bước trên hành trình tri thức.",
    ribbonGradient: "from-red-600 via-rose-500 to-yellow-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(220, 38, 38, 0.18), transparent 70%), radial-gradient(36rem 14rem at 65% 0%, rgba(234, 179, 8, 0.16), transparent 70%)",
    pillClass:
      "border-red-200/80 bg-red-50/80 text-red-700 dark:border-red-400/30 dark:bg-red-950/45 dark:text-red-200",
    borderClass: "border-red-300/65 dark:border-red-400/30",
    icon: "flag",
  },
  women_vn: {
    key: "women_vn",
    name: "Phụ nữ Việt Nam 20/10",
    badge: "Chúc mừng 20/10",
    wish: "Chúc các cô giáo và nữ sinh 20/10 tràn ngập niềm vui và hoa tươi!",
    ribbonGradient: "from-rose-500 via-orange-400 to-amber-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(244, 63, 94, 0.18), transparent 70%), radial-gradient(36rem 14rem at 30% 0%, rgba(251, 146, 60, 0.16), transparent 70%)",
    pillClass:
      "border-rose-200/80 bg-rose-50/80 text-rose-700 dark:border-rose-400/30 dark:bg-rose-950/45 dark:text-rose-200",
    borderClass: "border-rose-300/65 dark:border-rose-400/30",
    icon: "flower",
  },
  teachers_day: {
    key: "teachers_day",
    name: "Ngày Nhà giáo Việt Nam 20/11",
    badge: "Tri ân 20/11",
    wish: "Kính chúc quý thầy cô luôn mạnh khỏe, hạnh phúc và mãi giữ ngọn lửa nhiệt huyết!",
    ribbonGradient: "from-emerald-600 via-teal-500 to-amber-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(16, 185, 129, 0.18), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(245, 158, 11, 0.15), transparent 70%)",
    pillClass:
      "border-emerald-200/80 bg-emerald-50/80 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-950/45 dark:text-emerald-200",
    borderClass: "border-emerald-300/65 dark:border-emerald-400/30",
    icon: "award",
  },
  christmas: {
    key: "christmas",
    name: "Giáng sinh an lành",
    badge: "Merry Christmas",
    wish: "Chúc thầy cô và các bạn mùa Giáng sinh ấm áp, an lành và tràn ngập niềm vui!",
    ribbonGradient: "from-emerald-600 via-red-500 to-amber-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 35% 0%, rgba(16, 185, 129, 0.18), transparent 70%), radial-gradient(42rem 16rem at 72% 0%, rgba(239, 68, 68, 0.16), transparent 70%)",
    pillClass:
      "border-emerald-200/80 bg-emerald-50/80 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-950/45 dark:text-emerald-200",
    borderClass: "border-emerald-300/65 dark:border-emerald-400/30",
    icon: "snowflake",
  },
};

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getActiveHoliday(
  date: Date,
  overrideKey?: string | null
): HolidayTheme | null {
  if (overrideKey !== undefined && overrideKey !== null) {
    const clean = overrideKey.trim().toLowerCase();
    if (clean === "none" || clean === "off") return null;
    if (clean && clean in HOLIDAY_THEMES) {
      return HOLIDAY_THEMES[clean as HolidayKey];
    }
  }

  const ymd = toLocalYmd(date);
  for (const [start, end] of TET_WINDOWS) {
    if (ymd >= start && ymd <= end) {
      return HOLIDAY_THEMES.tet;
    }
  }

  const month = date.getMonth() + 1;
  const day = date.getDate();

  if ((month === 12 && day === 31) || (month === 1 && day <= 2)) {
    return HOLIDAY_THEMES.new_year;
  }
  if (month === 2 && day >= 13 && day <= 15) {
    return HOLIDAY_THEMES.valentine;
  }
  if (month === 3 && day >= 7 && day <= 8) {
    return HOLIDAY_THEMES.women_int;
  }
  if ((month === 4 && day >= 29) || (month === 5 && day <= 2)) {
    return HOLIDAY_THEMES.reunification;
  }
  if (month === 9 && day >= 1 && day <= 3) {
    return HOLIDAY_THEMES.national_day;
  }
  if (month === 10 && day >= 19 && day <= 21) {
    return HOLIDAY_THEMES.women_vn;
  }
  if (month === 11 && day >= 18 && day <= 21) {
    return HOLIDAY_THEMES.teachers_day;
  }
  if (month === 12 && day >= 20 && day <= 26) {
    return HOLIDAY_THEMES.christmas;
  }

  return null;
}

const WEEKDAYS_VI = [
  "Chủ nhật",
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
];

export function formatLocalDateTimeVi(date: Date): {
  time: string;
  dateLabel: string;
} {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const weekday = WEEKDAYS_VI[date.getDay()] ?? "";
  return {
    time: `${hh}:${mm}`,
    dateLabel: `${weekday}, ${dd}/${mo}`,
  };
}
