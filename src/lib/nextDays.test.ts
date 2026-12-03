import { describe, expect, it } from "vitest";
import { nextDays, NextDay } from "./nextDays";

const days = (entries: ReturnType<typeof nextDays>) =>
  entries.filter((e): e is NextDay => e.kind === "day");

describe("nextDays", () => {
  it("starts at today and runs seven days", () => {
    const entries = nextDays({ year: 2026, month: 2, day: 15 });
    expect(days(entries).map((d) => d.label)).toEqual([
      "Sun 15 Feb",
      "Mon 16 Feb",
      "Tue 17 Feb",
      "Wed 18 Feb",
      "Thu 19 Feb",
      "Fri 20 Feb",
      "Sat 21 Feb",
    ]);
    expect(days(entries).map((d) => d.isToday)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(entries.some((e) => e.kind === "divider")).toBe(false);
  });

  it("marks a new month with a divider", () => {
    const entries = nextDays({ year: 2026, month: 11, day: 27 });
    expect(entries.map((e) => (e.kind === "day" ? e.day : e.label))).toEqual([
      27,
      28,
      29,
      30,
      "December",
      1,
      2,
      3,
    ]);
  });

  it("keeps today first on the 31st, and names the new year", () => {
    const entries = nextDays({ year: 2026, month: 12, day: 31 });
    expect(entries[0]).toMatchObject({ kind: "day", day: 31, isToday: true });
    expect(entries[1]).toMatchObject({
      kind: "divider",
      label: "January 2027",
    });
    expect(days(entries)[6]).toMatchObject({
      year: 2027,
      month: 0,
      day: 6,
      weekday: "Wed",
    });
  });

  it("follows the calendar's own February, not the timetable file's", () => {
    // Every non-leap year's file carries a 29 February; the calendar does not.
    const entries = nextDays({ year: 2026, month: 2, day: 27 });
    expect(entries.map((e) => (e.kind === "day" ? e.label : e.label))).toEqual([
      "Fri 27 Feb",
      "Sat 28 Feb",
      "March",
      "Sun 1 Mar",
      "Mon 2 Mar",
      "Tue 3 Mar",
      "Wed 4 Mar",
      "Thu 5 Mar",
    ]);
    expect(days(nextDays({ year: 2028, month: 2, day: 28 }))[1].day).toBe(29);
  });

  it("gives every row a key of its own", () => {
    const entries = nextDays({ year: 2026, month: 12, day: 28 });
    expect(new Set(entries.map((e) => e.key)).size).toBe(entries.length);
  });

  it("writes months as the day card does", () => {
    expect(days(nextDays({ year: 2026, month: 9, day: 1 }))[0].label).toBe(
      "Tue 1 Sept"
    );
  });
});

describe("nextDays with the Hijri date", () => {
  // 7 December 2026 is 27 Jumada II in both calendars, and Rajab 1448 begins
  // on Thursday the 10th.
  const umalqura = {
    dates: "gregorian-first" as const,
    calendar: "umalqura" as const,
    adjustment: 0,
  };

  it("puts the Hijri day under each row", () => {
    const rows = days(nextDays({ year: 2026, month: 12, day: 7 }, 7, umalqura));
    expect(rows.map((d) => d.label)).toEqual([
      "Mon 7 Dec",
      "Tue 8 Dec",
      "Wed 9 Dec",
      "Thu 10 Dec",
      "Fri 11 Dec",
      "Sat 12 Dec",
      "Sun 13 Dec",
    ]);
    expect(rows.map((d) => d.dateLabel)).toEqual([
      "7 Dec",
      "8 Dec",
      "9 Dec",
      "10 Dec",
      "11 Dec",
      "12 Dec",
      "13 Dec",
    ]);
    expect(rows.map((d) => d.hijri?.day)).toEqual([27, 28, 29, 1, 2, 3, 4]);
    expect(rows[3].hijri).toEqual({ year: 1448, month: 7, day: 1 });
    expect(rows[3].hijriLabel).toBe("Thu 1 Rajab");
  });

  it("divides the week where the Hijri month begins", () => {
    const entries = nextDays({ year: 2026, month: 12, day: 7 }, 7, umalqura);
    expect(entries.map((e) => (e.kind === "day" ? e.day : e.label))).toEqual([
      7,
      8,
      9,
      "Rajab 1448",
      10,
      11,
      12,
      13,
    ]);
  });

  it("puts the main calendar's divider first when Hijri is first", () => {
    const entries = nextDays({ year: 2026, month: 12, day: 7 }, 7, {
      ...umalqura,
      dates: "hijri-first",
    });
    expect(entries[3]).toMatchObject({ kind: "divider", label: "Rajab 1448" });
  });

  it("follows Diyanet's month starts", () => {
    // Diyanet's Jumada II begins on 10 November, a day before Umm al-Qura's.
    const entries = nextDays({ year: 2026, month: 11, day: 8 }, 7, {
      ...umalqura,
      calendar: "diyanet",
    });
    expect(entries.map((e) => (e.kind === "day" ? e.day : e.label))).toEqual([
      8,
      9,
      "Jumada II 1448",
      10,
      11,
      12,
      13,
      14,
    ]);
    expect(days(entries)[2].hijri).toEqual({ year: 1448, month: 6, day: 1 });
  });

  it("shows nothing Hijri when the dates are Gregorian only", () => {
    const entries = nextDays({ year: 2026, month: 12, day: 7 });
    expect(days(entries).map((d) => d.hijri)).toEqual(
      Array(7).fill(null)
    );
    expect(entries.some((e) => e.kind === "divider")).toBe(false);
  });
});
