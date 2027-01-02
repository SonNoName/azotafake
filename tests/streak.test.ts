import React, { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as unknown as { React: typeof React }).React = React;

const mockPrisma = vi.hoisted(() => ({
  examAttempt: {
    findMany: vi.fn(),
  },
  homeworkSubmission: {
    findMany: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

import { computeStreak, getStudentStreak, vnDayKey } from "@/lib/streak";
import { StreakCard } from "@/components/ui/StreakCard";

describe("learning streak utilities & UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("handles empty input and returns 7 inactive days ending today", () => {
    const now = new Date("2027-01-02T10:00:00+07:00");
    const res = computeStreak([], now);
    expect(res.current).toBe(0);
    expect(res.longest).toBe(0);
    expect(res.activeToday).toBe(false);
    expect(res.last7).toHaveLength(7);
    expect(res.last7.map((d) => d.key)).toEqual([
      "2026-12-27",
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(res.last7.map((d) => d.label)).toEqual([
      "CN",
      "T2",
      "T3",
      "T4",
      "T5",
      "T6",
      "T7",
    ]);
    expect(res.last7.every((d) => d.active === false)).toBe(true);
  });

  it("computes single-day today, consecutive run, and deduplicates same-day activities", () => {
    const now = new Date("2027-01-05T15:00:00+07:00");
    expect(
      computeStreak([new Date("2027-01-05T08:00:00+07:00")], now)
    ).toMatchObject({
      current: 1,
      longest: 1,
      activeToday: true,
    });

    const multiSameDay = computeStreak(
      [
        new Date("2027-01-03T07:00:00+07:00"),
        new Date("2027-01-04T09:00:00+07:00"),
        new Date("2027-01-04T21:00:00+07:00"),
        new Date("2027-01-05T01:00:00+07:00"),
        new Date("2027-01-05T23:00:00+07:00"),
      ],
      now
    );
    expect(multiSameDay).toMatchObject({
      current: 3,
      longest: 3,
      activeToday: true,
    });
  });

  it("preserves streak via yesterday grace window and breaks on 2-day gap while retaining longest", () => {
    const now = new Date("2027-01-10T09:00:00+07:00");

    const grace = computeStreak(
      [
        new Date("2027-01-08T10:00:00+07:00"),
        new Date("2027-01-09T20:00:00+07:00"),
      ],
      now
    );
    expect(grace).toMatchObject({
      current: 2,
      longest: 2,
      activeToday: false,
    });

    const brokenWithHistoricalMax = computeStreak(
      [
        new Date("2027-01-01T12:00:00+07:00"),
        new Date("2027-01-02T12:00:00+07:00"),
        new Date("2027-01-03T12:00:00+07:00"),
        new Date("2027-01-04T12:00:00+07:00"),
        new Date("2027-01-06T12:00:00+07:00"),
        new Date("2027-01-07T12:00:00+07:00"),
      ],
      now
    );
    expect(brokenWithHistoricalMax).toMatchObject({
      current: 0,
      longest: 4,
      activeToday: false,
    });
  });

  it("handles UTC+7 Vietnam timezone boundary and ignores invalid dates", () => {
    // 2027-01-01T18:00:00Z == 2027-01-02 01:00:00+07:00
    const boundary = new Date("2027-01-01T18:00:00Z");
    expect(vnDayKey(boundary)).toBe("2027-01-02");
    expect(vnDayKey(new Date("2027-01-01T16:59:59Z"))).toBe("2027-01-01");
    expect(vnDayKey(new Date("invalid"))).toBe("");

    const now = new Date("2027-01-02T08:00:00+07:00");
    const res = computeStreak(
      [
        new Date("invalid"),
        new Date("2027-01-01T16:59:59Z"), // 2027-01-01 VN
        boundary, // 2027-01-02 VN
      ],
      now
    );
    expect(res).toMatchObject({
      current: 2,
      longest: 2,
      activeToday: true,
    });
  });

  it("fetches and merges completed examAttempt and homeworkSubmission dates in getStudentStreak", async () => {
    const now = new Date("2027-01-05T12:00:00+07:00");
    mockPrisma.examAttempt.findMany.mockResolvedValueOnce([
      { submittedAt: new Date("2027-01-03T10:00:00+07:00") },
      { submittedAt: new Date("2027-01-05T09:00:00+07:00") },
      { submittedAt: null },
    ]);
    mockPrisma.homeworkSubmission.findMany.mockResolvedValueOnce([
      { submittedAt: new Date("2027-01-04T19:00:00+07:00") },
    ]);

    const streak = await getStudentStreak("stu_1", now);
    expect(streak).toMatchObject({
      current: 3,
      longest: 3,
      activeToday: true,
    });
    expect(mockPrisma.examAttempt.findMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.homeworkSubmission.findMany).toHaveBeenCalledTimes(1);
  });

  it("renders StreakCard hints cleanly for all 3 states", () => {
    const activeHtml = renderToStaticMarkup(
      createElement(StreakCard, {
        streak: computeStreak(
          [new Date("2027-01-02T10:00:00+07:00")],
          new Date("2027-01-02T12:00:00+07:00")
        ),
      })
    );
    expect(activeHtml).toContain("ngày liên tiếp");
    expect(activeHtml).toContain("Kỷ lục: 1 ngày");
    expect(activeHtml).toContain("Hôm nay bạn đã hoàn thành — giữ vững nhé!");

    const graceHtml = renderToStaticMarkup(
      createElement(StreakCard, {
        streak: computeStreak(
          [new Date("2027-01-01T10:00:00+07:00")],
          new Date("2027-01-02T12:00:00+07:00")
        ),
      })
    );
    expect(graceHtml).toContain("Làm 1 bài hôm nay để giữ chuỗi.");

    const zeroHtml = renderToStaticMarkup(
      createElement(StreakCard, {
        streak: computeStreak([], new Date("2027-01-02T12:00:00+07:00")),
      })
    );
    expect(zeroHtml).toContain("Hoàn thành 1 bài thi hoặc bài tập để bắt đầu chuỗi.");
  });
});
