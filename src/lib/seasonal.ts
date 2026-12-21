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
  | "student_day"
  | "valentine"
  | "women_int"
  | "youth_day"
  | "hung_kings"
  | "book_day"
  | "reunification"
  | "children_day"
  | "family_day"
  | "national_day"
  | "back_to_school"
  | "mid_autumn"
  | "women_vn"
  | "halloween"
  | "teachers_day"
  | "christmas";

export type HolidayIconName =
  | "sparkles"
  | "party"
  | "heart"
  | "flower"
  | "flag"
  | "award"
  | "snowflake"
  | "book"
  | "moon"
  | "ghost";

export interface HolidayTheme {
  key: HolidayKey;
  name: string;
  badge: string;
  wish: string;
  motif: string[];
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

// Giỗ Tổ Hùng Vương (10/3 âm lịch) inclusive windows [eve, day] for 2025-2035
const HUNG_KINGS_WINDOWS: Array<[string, string]> = [
  ["2025-04-06", "2025-04-07"],
  ["2026-04-25", "2026-04-26"],
  ["2027-04-15", "2027-04-16"],
  ["2028-04-03", "2028-04-04"],
  ["2029-04-22", "2029-04-23"],
  ["2030-04-11", "2030-04-12"],
  ["2031-03-31", "2031-04-01"],
  ["2032-04-18", "2032-04-19"],
  ["2033-04-08", "2033-04-09"],
  ["2034-04-27", "2034-04-28"],
  ["2035-04-16", "2035-04-17"],
];

// Tết Trung Thu (15/8 âm lịch) inclusive windows [day-1, day+1] for 2025-2035
const MID_AUTUMN_WINDOWS: Array<[string, string]> = [
  ["2025-10-05", "2025-10-07"],
  ["2026-09-24", "2026-09-26"],
  ["2027-09-14", "2027-09-16"],
  ["2028-10-02", "2028-10-04"],
  ["2029-09-21", "2029-09-23"],
  ["2030-09-11", "2030-09-13"],
  ["2031-09-30", "2031-10-02"],
  ["2032-09-18", "2032-09-20"],
  ["2033-09-07", "2033-09-09"],
  ["2034-09-26", "2034-09-28"],
  ["2035-09-15", "2035-09-17"],
];

const HOLIDAY_THEMES: Record<HolidayKey, HolidayTheme> = {
  tet: {
    key: "tet",
    name: "Tết Nguyên Đán",
    badge: "Chúc Mừng Năm Mới",
    wish: "Chúc thầy cô và các bạn năm mới an khang, học giỏi, vạn sự như ý!",
    motif: ["🌸", "🧧", "✨"],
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
    motif: ["🎉", "✨", "🎆"],
    ribbonGradient: "from-indigo-600 via-blue-500 to-amber-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(99, 102, 241, 0.2), transparent 70%), radial-gradient(36rem 14rem at 25% 0%, rgba(251, 191, 36, 0.16), transparent 70%)",
    pillClass:
      "border-indigo-200/80 bg-indigo-50/80 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-950/45 dark:text-indigo-200",
    borderClass: "border-indigo-300/65 dark:border-indigo-400/30",
    icon: "party",
  },
  student_day: {
    key: "student_day",
    name: "Ngày Học sinh – Sinh viên 9/1",
    badge: "Ngày HSSV 9/1",
    wish: "Chúc các bạn học sinh luôn nhiệt huyết, sáng tạo và tự tin chinh phục tri thức!",
    motif: ["🎓", "✨", "📘"],
    ribbonGradient: "from-sky-600 via-blue-500 to-cyan-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(14, 165, 233, 0.2), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(59, 130, 246, 0.16), transparent 70%)",
    pillClass:
      "border-sky-200/80 bg-sky-50/80 text-sky-700 dark:border-sky-400/30 dark:bg-sky-950/45 dark:text-sky-200",
    borderClass: "border-sky-300/65 dark:border-sky-400/30",
    icon: "award",
  },
  valentine: {
    key: "valentine",
    name: "Lễ Tình nhân 14/2",
    badge: "Happy Valentine",
    wish: "Gửi trọn yêu thương, lan tỏa niềm vui đến thầy cô, bạn bè và gia đình.",
    motif: ["💕", "✨", "🌹"],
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
    motif: ["🌷", "✨", "💐"],
    ribbonGradient: "from-pink-500 via-fuchsia-500 to-rose-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(236, 72, 153, 0.18), transparent 70%), radial-gradient(36rem 14rem at 30% 0%, rgba(217, 70, 239, 0.14), transparent 70%)",
    pillClass:
      "border-pink-200/80 bg-pink-50/80 text-pink-700 dark:border-pink-400/30 dark:bg-pink-950/45 dark:text-pink-200",
    borderClass: "border-pink-300/65 dark:border-pink-400/30",
    icon: "flower",
  },
  youth_day: {
    key: "youth_day",
    name: "Ngày thành lập Đoàn 26/3",
    badge: "Thanh niên 26/3",
    wish: "Chúc mừng ngày thành lập Đoàn 26/3 — tuổi trẻ xung kích, học tập tốt!",
    motif: ["🔥", "⭐", "🌿"],
    ribbonGradient: "from-blue-600 via-cyan-500 to-emerald-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(37, 99, 235, 0.18), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(16, 185, 129, 0.15), transparent 70%)",
    pillClass:
      "border-blue-200/80 bg-blue-50/80 text-blue-700 dark:border-blue-400/30 dark:bg-blue-950/45 dark:text-blue-200",
    borderClass: "border-blue-300/65 dark:border-blue-400/30",
    icon: "flag",
  },
  hung_kings: {
    key: "hung_kings",
    name: "Giỗ Tổ Hùng Vương 10/3 ÂL",
    badge: "Giỗ Tổ Hùng Vương",
    wish: "Hướng về cội nguồn dân tộc — tự hào truyền thống hiếu học Việt Nam.",
    motif: ["🇻🇳", "🏮", "✨"],
    ribbonGradient: "from-amber-600 via-red-600 to-yellow-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(217, 119, 6, 0.18), transparent 70%), radial-gradient(36rem 14rem at 25% 0%, rgba(220, 38, 38, 0.16), transparent 70%)",
    pillClass:
      "border-amber-200/80 bg-amber-50/80 text-amber-800 dark:border-amber-400/30 dark:bg-amber-950/45 dark:text-amber-200",
    borderClass: "border-amber-300/65 dark:border-amber-400/30",
    icon: "award",
  },
  book_day: {
    key: "book_day",
    name: "Ngày Sách & Văn hóa đọc 21/4",
    badge: "Ngày Sách 21/4",
    wish: "Mỗi trang sách hay là một chân trời mới — chúc bạn đọc sách vui mỗi ngày!",
    motif: ["📚", "📖", "✨"],
    ribbonGradient: "from-teal-600 via-emerald-500 to-sky-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(20, 184, 166, 0.18), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(56, 189, 248, 0.15), transparent 70%)",
    pillClass:
      "border-teal-200/80 bg-teal-50/80 text-teal-800 dark:border-teal-400/30 dark:bg-teal-950/45 dark:text-teal-200",
    borderClass: "border-teal-300/65 dark:border-teal-400/30",
    icon: "book",
  },
  reunification: {
    key: "reunification",
    name: "Lễ 30/4 – 1/5",
    badge: "Chào mừng 30/4 - 1/5",
    wish: "Chúc kỳ nghỉ lễ 30/4 – 1/5 thật vui tươi, an toàn và ý nghĩa!",
    motif: ["🇻🇳", "⭐", "✨"],
    ribbonGradient: "from-red-600 via-red-500 to-amber-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(220, 38, 38, 0.18), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(245, 158, 11, 0.16), transparent 70%)",
    pillClass:
      "border-red-200/80 bg-red-50/80 text-red-700 dark:border-red-400/30 dark:bg-red-950/45 dark:text-red-200",
    borderClass: "border-red-300/65 dark:border-red-400/30",
    icon: "flag",
  },
  children_day: {
    key: "children_day",
    name: "Quốc tế Thiếu nhi 1/6",
    badge: "Chào mừng 1/6",
    wish: "Chúc một mùa hè thật rực rỡ, vui khỏe và tràn đầy tiếng cười!",
    motif: ["🎈", "🌟", "🎨"],
    ribbonGradient: "from-amber-500 via-orange-400 to-sky-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(245, 158, 11, 0.18), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(56, 189, 248, 0.16), transparent 70%)",
    pillClass:
      "border-amber-200/80 bg-amber-50/80 text-amber-800 dark:border-amber-400/30 dark:bg-amber-950/45 dark:text-amber-200",
    borderClass: "border-amber-300/65 dark:border-amber-400/30",
    icon: "sparkles",
  },
  family_day: {
    key: "family_day",
    name: "Ngày Gia đình Việt Nam 28/6",
    badge: "Gia đình 28/6",
    wish: "Chúc gia đình thầy cô và các bạn luôn bình an, gắn kết và ngập tràn yêu thương!",
    motif: ["🏡", "💛", "✨"],
    ribbonGradient: "from-orange-500 via-amber-500 to-rose-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(249, 115, 22, 0.18), transparent 70%), radial-gradient(36rem 14rem at 30% 0%, rgba(244, 63, 94, 0.14), transparent 70%)",
    pillClass:
      "border-orange-200/80 bg-orange-50/80 text-orange-800 dark:border-orange-400/30 dark:bg-orange-950/45 dark:text-orange-200",
    borderClass: "border-orange-300/65 dark:border-orange-400/30",
    icon: "heart",
  },
  national_day: {
    key: "national_day",
    name: "Quốc khánh 2/9",
    badge: "Quốc khánh 2/9",
    wish: "Chào mừng ngày Quốc khánh 2/9 — tự hào và vững bước trên hành trình tri thức.",
    motif: ["🇻🇳", "⭐", "✨"],
    ribbonGradient: "from-red-600 via-rose-500 to-yellow-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(220, 38, 38, 0.18), transparent 70%), radial-gradient(36rem 14rem at 65% 0%, rgba(234, 179, 8, 0.16), transparent 70%)",
    pillClass:
      "border-red-200/80 bg-red-50/80 text-red-700 dark:border-red-400/30 dark:bg-red-950/45 dark:text-red-200",
    borderClass: "border-red-300/65 dark:border-red-400/30",
    icon: "flag",
  },
  back_to_school: {
    key: "back_to_school",
    name: "Ngày Khai giảng 5/9",
    badge: "Chào năm học mới",
    wish: "Chào mừng năm học mới! Chúc thầy cô và học sinh một năm học thật rực rỡ.",
    motif: ["🎒", "🔔", "✨"],
    ribbonGradient: "from-blue-600 via-indigo-500 to-emerald-500",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(59, 130, 246, 0.2), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(16, 185, 129, 0.16), transparent 70%)",
    pillClass:
      "border-blue-200/80 bg-blue-50/80 text-blue-700 dark:border-blue-400/30 dark:bg-blue-950/45 dark:text-blue-200",
    borderClass: "border-blue-300/65 dark:border-blue-400/30",
    icon: "book",
  },
  mid_autumn: {
    key: "mid_autumn",
    name: "Tết Trung Thu 15/8 ÂL",
    badge: "Vui Tết Trung Thu",
    wish: "Chúc các bạn mùa Trung Thu đoàn viên ấm áp, lung linh đèn lồng và niềm vui!",
    motif: ["🏮", "🌕", "✨"],
    ribbonGradient: "from-amber-500 via-orange-500 to-indigo-600",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(245, 158, 11, 0.2), transparent 70%), radial-gradient(36rem 14rem at 75% 0%, rgba(99, 102, 241, 0.16), transparent 70%)",
    pillClass:
      "border-amber-200/80 bg-amber-50/80 text-amber-800 dark:border-amber-400/30 dark:bg-amber-950/45 dark:text-amber-200",
    borderClass: "border-amber-300/65 dark:border-amber-400/30",
    icon: "moon",
  },
  women_vn: {
    key: "women_vn",
    name: "Phụ nữ Việt Nam 20/10",
    badge: "Chúc mừng 20/10",
    wish: "Chúc các cô giáo và nữ sinh 20/10 tràn ngập niềm vui và hoa tươi!",
    motif: ["🌸", "💐", "✨"],
    ribbonGradient: "from-rose-500 via-orange-400 to-amber-400",
    accentGlow:
      "radial-gradient(48rem 16rem at 50% 0%, rgba(244, 63, 94, 0.18), transparent 70%), radial-gradient(36rem 14rem at 30% 0%, rgba(251, 146, 60, 0.16), transparent 70%)",
    pillClass:
      "border-rose-200/80 bg-rose-50/80 text-rose-700 dark:border-rose-400/30 dark:bg-rose-950/45 dark:text-rose-200",
    borderClass: "border-rose-300/65 dark:border-rose-400/30",
    icon: "flower",
  },
  halloween: {
    key: "halloween",
    name: "Halloween 31/10",
    badge: "Happy Halloween",
    wish: "Halloween thật vui — học tập chăm chỉ nhưng đừng quên giữ tinh thần sảng khoái nhé!",
    motif: ["🎃", "✨", "🦇"],
    ribbonGradient: "from-orange-600 via-purple-600 to-indigo-700",
    accentGlow:
      "radial-gradient(48rem 16rem at 35% 0%, rgba(234, 88, 12, 0.18), transparent 70%), radial-gradient(38rem 14rem at 75% 0%, rgba(147, 51, 234, 0.18), transparent 70%)",
    pillClass:
      "border-purple-200/80 bg-purple-50/80 text-purple-800 dark:border-purple-400/30 dark:bg-purple-950/45 dark:text-purple-200",
    borderClass: "border-purple-300/65 dark:border-purple-400/30",
    icon: "ghost",
  },
  teachers_day: {
    key: "teachers_day",
    name: "Ngày Nhà giáo Việt Nam 20/11",
    badge: "Tri ân 20/11",
    wish: "Kính chúc quý thầy cô luôn mạnh khỏe, hạnh phúc và mãi giữ ngọn lửa nhiệt huyết!",
    motif: ["🎓", "🏅", "✨"],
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
    motif: ["❄️", "✨", "🎄"],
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

function inWindowList(ymd: string, windows: Array<[string, string]>): boolean {
  return windows.some(([start, end]) => ymd >= start && ymd <= end);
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
  if (inWindowList(ymd, TET_WINDOWS)) return HOLIDAY_THEMES.tet;
  if (inWindowList(ymd, HUNG_KINGS_WINDOWS)) return HOLIDAY_THEMES.hung_kings;
  if (inWindowList(ymd, MID_AUTUMN_WINDOWS)) return HOLIDAY_THEMES.mid_autumn;

  const month = date.getMonth() + 1;
  const day = date.getDate();

  if ((month === 12 && day === 31) || (month === 1 && day <= 2)) {
    return HOLIDAY_THEMES.new_year;
  }
  if (month === 1 && day >= 8 && day <= 10) {
    return HOLIDAY_THEMES.student_day;
  }
  if (month === 2 && day >= 13 && day <= 15) {
    return HOLIDAY_THEMES.valentine;
  }
  if (month === 3 && day >= 7 && day <= 8) {
    return HOLIDAY_THEMES.women_int;
  }
  if (month === 3 && day >= 25 && day <= 27) {
    return HOLIDAY_THEMES.youth_day;
  }
  if (month === 4 && day >= 20 && day <= 22) {
    return HOLIDAY_THEMES.book_day;
  }
  if ((month === 4 && day >= 29) || (month === 5 && day <= 2)) {
    return HOLIDAY_THEMES.reunification;
  }
  if ((month === 5 && day === 31) || (month === 6 && day <= 2)) {
    return HOLIDAY_THEMES.children_day;
  }
  if (month === 6 && day >= 27 && day <= 29) {
    return HOLIDAY_THEMES.family_day;
  }
  if (month === 9 && day >= 1 && day <= 3) {
    return HOLIDAY_THEMES.national_day;
  }
  if (month === 9 && day >= 4 && day <= 6) {
    return HOLIDAY_THEMES.back_to_school;
  }
  if (month === 10 && day >= 19 && day <= 21) {
    return HOLIDAY_THEMES.women_vn;
  }
  if ((month === 10 && day >= 29) || (month === 11 && day === 1)) {
    return HOLIDAY_THEMES.halloween;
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
