import { describe, expect, it } from "vitest";
import {
  formatLocalDateTimeVi,
  getActiveHoliday,
  getGreetingByHour,
} from "@/lib/seasonal";

describe("seasonal greeting & holiday theme helpers", () => {
  it("returns accurate Vietnamese greetings across all 5 time-of-day windows", () => {
    expect(getGreetingByHour(5).greeting).toBe("Chào buổi sáng");
    expect(getGreetingByHour(10).greeting).toBe("Chào buổi sáng");

    expect(getGreetingByHour(11).greeting).toBe("Chào buổi trưa");
    expect(getGreetingByHour(12).greeting).toBe("Chào buổi trưa");

    expect(getGreetingByHour(13).greeting).toBe("Chào buổi chiều");
    expect(getGreetingByHour(17).greeting).toBe("Chào buổi chiều");

    expect(getGreetingByHour(18).greeting).toBe("Chào buổi tối an lành");
    expect(getGreetingByHour(21).greeting).toBe("Chào buổi tối an lành");

    expect(getGreetingByHour(22).greeting).toBe("Chúc ngủ ngon");
    expect(getGreetingByHour(0).greeting).toBe("Chúc ngủ ngon");
    expect(getGreetingByHour(4).greeting).toBe("Chúc ngủ ngon");
  });

  it("matches Vietnamese & international holidays including Tết windows and Christmas, returning null on normal days", () => {
    // Tết Nguyên Đán (2025, 2026, 2027)
    expect(getActiveHoliday(new Date(2025, 0, 29))?.key).toBe("tet");
    expect(getActiveHoliday(new Date(2026, 1, 17))?.key).toBe("tet");
    expect(getActiveHoliday(new Date(2027, 1, 6))?.key).toBe("tet");

    // Tết Dương lịch
    expect(getActiveHoliday(new Date(2026, 11, 31))?.key).toBe("new_year");
    expect(getActiveHoliday(new Date(2026, 0, 1))?.key).toBe("new_year");

    // Valentine
    expect(getActiveHoliday(new Date(2025, 1, 14))?.key).toBe("valentine");

    // Quốc tế Phụ nữ 8/3
    expect(getActiveHoliday(new Date(2026, 2, 8))?.key).toBe("women_int");

    // 30/4 - 1/5
    expect(getActiveHoliday(new Date(2026, 3, 30))?.key).toBe("reunification");
    expect(getActiveHoliday(new Date(2026, 4, 1))?.key).toBe("reunification");

    // Quốc khánh 2/9
    expect(getActiveHoliday(new Date(2026, 8, 2))?.key).toBe("national_day");

    // Phụ nữ Việt Nam 20/10
    expect(getActiveHoliday(new Date(2026, 9, 20))?.key).toBe("women_vn");

    // Nhà giáo Việt Nam 20/11
    expect(getActiveHoliday(new Date(2026, 10, 20))?.key).toBe("teachers_day");

    // Giáng sinh (Dec 20-26, including Dec 21)
    expect(getActiveHoliday(new Date(2026, 11, 21))?.key).toBe("christmas");
    expect(getActiveHoliday(new Date(2026, 11, 25))?.key).toBe("christmas");

    // Normal day -> null
    expect(getActiveHoliday(new Date(2026, 6, 15))).toBeNull();
  });

  it("supports overrideKey to preview any holiday or suppress it with none/off", () => {
    const normalDay = new Date(2026, 6, 15);
    expect(getActiveHoliday(normalDay, "tet")?.key).toBe("tet");
    expect(getActiveHoliday(normalDay, "valentine")?.key).toBe("valentine");
    expect(getActiveHoliday(normalDay, "women_vn")?.key).toBe("women_vn");
    expect(getActiveHoliday(normalDay, "christmas")?.key).toBe("christmas");

    const xmasDay = new Date(2026, 11, 21);
    expect(getActiveHoliday(xmasDay, "none")).toBeNull();
    expect(getActiveHoliday(xmasDay, "off")).toBeNull();
  });

  it("formats local time and Vietnamese weekday/date label cleanly", () => {
    const sample = new Date(2026, 11, 21, 9, 5); // Monday Dec 21, 2026 09:05
    expect(formatLocalDateTimeVi(sample)).toEqual({
      time: "09:05",
      dateLabel: "Thứ 2, 21/12",
    });
  });
});
