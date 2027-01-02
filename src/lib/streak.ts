import { prisma } from "@/lib/db";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const VN_WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;

export interface StreakDayPoint {
  key: string;
  label: string;
  active: boolean;
}

export interface StreakSummary {
  current: number;
  longest: number;
  activeToday: boolean;
  last7: StreakDayPoint[];
}

function isValidDate(d: unknown): d is Date {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

function toVnDayNumber(d: Date): number {
  return Math.floor((d.getTime() + VN_OFFSET_MS) / DAY_MS);
}

function dayNumberToMeta(dayNum: number): { key: string; label: string } {
  const utcDayDate = new Date(dayNum * DAY_MS);
  return {
    key: utcDayDate.toISOString().slice(0, 10),
    label: VN_WEEKDAYS[utcDayDate.getUTCDay()],
  };
}

export function vnDayKey(d: Date): string {
  if (!isValidDate(d)) return "";
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function computeStreak(dates: Date[], now = new Date()): StreakSummary {
  const validNow = isValidDate(now) ? now : new Date();
  const todayNum = toVnDayNumber(validNow);

  const activeDays = new Set<number>();
  for (const d of dates) {
    if (!isValidDate(d)) continue;
    activeDays.add(toVnDayNumber(d));
  }

  const activeToday = activeDays.has(todayNum);

  let current = 0;
  let cursor = activeToday
    ? todayNum
    : activeDays.has(todayNum - 1)
      ? todayNum - 1
      : null;

  if (cursor !== null) {
    while (activeDays.has(cursor)) {
      current += 1;
      cursor -= 1;
    }
  }

  const sortedDays = Array.from(activeDays).sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  let prev: number | null = null;
  for (const day of sortedDays) {
    run = prev !== null && day === prev + 1 ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = day;
  }

  const last7: StreakDayPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const dayNum = todayNum - offset;
    const { key, label } = dayNumberToMeta(dayNum);
    last7.push({
      key,
      label,
      active: activeDays.has(dayNum),
    });
  }

  return {
    current,
    longest,
    activeToday,
    last7,
  };
}

export async function getStudentStreak(
  userId: string,
  now = new Date()
): Promise<StreakSummary> {
  const validNow = isValidDate(now) ? now : new Date();
  const cutoff = new Date(validNow.getTime() - 400 * DAY_MS);

  const [attempts, submissions] = await Promise.all([
    prisma.examAttempt.findMany({
      where: {
        studentId: userId,
        status: { in: ["SUBMITTED", "GRADED"] },
        submittedAt: { gte: cutoff },
      },
      select: { submittedAt: true },
      orderBy: { submittedAt: "desc" },
      take: 2000,
    }),
    prisma.homeworkSubmission.findMany({
      where: {
        studentId: userId,
        submittedAt: { gte: cutoff },
      },
      select: { submittedAt: true },
      orderBy: { submittedAt: "desc" },
      take: 2000,
    }),
  ]);

  const dates: Date[] = [];
  for (const att of attempts) {
    if (att.submittedAt) dates.push(att.submittedAt);
  }
  for (const sub of submissions) {
    if (sub.submittedAt) dates.push(sub.submittedAt);
  }

  return computeStreak(dates, validNow);
}
