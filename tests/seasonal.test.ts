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

  it("matches all Vietnamese & school holidays including exact lunar dates, returning null on normal days", () => {
    // Tết Nguyên Đán (2025, 2026, 2027)
    expect(getActiveHoliday(new Date(2025, 0, 29))?.key).toBe("tet");
    expect(getActiveHoliday(new Date(2026, 1, 17))?.key).toBe("tet");
    expect(getActiveHoliday(new Date(2027, 1, 6))?.key).toBe("tet");

    // Tết Dương lịch
    expect(getActiveHoliday(new Date(2026, 11, 31))?.key).toBe("new_year");
    expect(getActiveHoliday(new Date(2026, 0, 1))?.key).toBe("new_year");

    // Ngày HSSV 9/1
    expect(getActiveHoliday(new Date(2026, 0, 9))?.key).toBe("student_day");

    // Valentine
    expect(getActiveHoliday(new Date(2025, 1, 14))?.key).toBe("valentine");

    // Quốc tế Phụ nữ 8/3
    expect(getActiveHoliday(new Date(2026, 2, 8))?.key).toBe("women_int");

    // Thành lập Đoàn 26/3
    expect(getActiveHoliday(new Date(2026, 2, 26))?.key).toBe("youth_day");

    // Giỗ Tổ Hùng Vương 10/3 ÂL (2025-04-07, 2026-04-26, 2034-04-28)
    expect(getActiveHoliday(new Date(2025, 3, 7))?.key).toBe("hung_kings");
    expect(getActiveHoliday(new Date(2026, 3, 26))?.key).toBe("hung_kings");
    expect(getActiveHoliday(new Date(2034, 3, 28))?.key).toBe("hung_kings");

    // Ngày Sách VN 21/4
    expect(getActiveHoliday(new Date(2026, 3, 21))?.key).toBe("book_day");

    // 30/4 - 1/5
    expect(getActiveHoliday(new Date(2026, 3, 30))?.key).toBe("reunification");
    expect(getActiveHoliday(new Date(2026, 4, 1))?.key).toBe("reunification");

    // Quốc tế Thiếu nhi 1/6
    expect(getActiveHoliday(new Date(2026, 4, 31))?.key).toBe("children_day");
    expect(getActiveHoliday(new Date(2026, 5, 1))?.key).toBe("children_day");

    // Ngày Gia đình VN 28/6
    expect(getActiveHoliday(new Date(2026, 5, 28))?.key).toBe("family_day");

    // Quốc khánh 2/9
    expect(getActiveHoliday(new Date(2026, 8, 2))?.key).toBe("national_day");

    // Khai giảng 5/9
    expect(getActiveHoliday(new Date(2026, 8, 5))?.key).toBe("back_to_school");

    // Tết Trung Thu 15/8 ÂL (2025-10-06, 2026-09-25, 2033-09-08)
    expect(getActiveHoliday(new Date(2025, 9, 6))?.key).toBe("mid_autumn");
    expect(getActiveHoliday(new Date(2026, 8, 25))?.key).toBe("mid_autumn");
    expect(getActiveHoliday(new Date(2033, 8, 8))?.key).toBe("mid_autumn");

    // Phụ nữ Việt Nam 20/10
    expect(getActiveHoliday(new Date(2026, 9, 20))?.key).toBe("women_vn");

    // Halloween 31/10 (Oct 29 - Nov 1)
    expect(getActiveHoliday(new Date(2026, 9, 31))?.key).toBe("halloween");
    expect(getActiveHoliday(new Date(2026, 10, 1))?.key).toBe("halloween");

    // Nhà giáo Việt Nam 20/11
    expect(getActiveHoliday(new Date(2026, 10, 20))?.key).toBe("teachers_day");

    // Giáng sinh (Dec 20-26, including Dec 21)
    const xmas = getActiveHoliday(new Date(2026, 11, 21));
    expect(xmas?.key).toBe("christmas");
    expect(xmas?.motif.length).toBeGreaterThanOrEqual(3);
    expect(getActiveHoliday(new Date(2026, 11, 25))?.key).toBe("christmas");

    // Normal day -> null
    expect(getActiveHoliday(new Date(2026, 6, 15))).toBeNull();
  });

  it("supports overrideKey for every holiday and suppresses with none/off", () => {
    const normalDay = new Date(2026, 6, 15);
    for (const key of [
      "tet",
      "new_year",
      "student_day",
      "valentine",
      "women_int",
      "youth_day",
      "hung_kings",
      "book_day",
      "reunification",
      "children_day",
      "family_day",
      "national_day",
      "back_to_school",
      "mid_autumn",
      "women_vn",
      "halloween",
      "teachers_day",
      "christmas",
    ]) {
      const theme = getActiveHoliday(normalDay, key);
      expect(theme?.key).toBe(key);
      expect(theme?.motif.length).toBeGreaterThanOrEqual(2);
    }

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
