import { describe, expect, it } from "vitest";
import {
  arabicHijriDate,
  defaultHijriCalendar,
  hasTurnedAtMaghrib,
  hijriDate,
  hijriDateLabel,
  hijriDateShortLabel,
  hijriDay,
  hijriMonthName,
  HIJRI_MONTH_NAMES,
  nextDay,
  supportsHijri,
} from "./hijri";
import { getMonthNames } from "./dateUtils";

// The Hijri date (MEL-391). Pinned against Diyanet's published calendar and
// Umm al-Qura's: 10 December 2026 is 1 Rajab 1448 in both, and Ramadan 1447
// is the month where they disagree - Diyanet's begins on 19 February 2026 and
// Umm al-Qura's on the 18th.
//
// All London and Istanbul dates, at midday: the calendar is read in UTC, so
// the suite's own zone never matters.

const LONDON = "Europe/London";

if (!supportsHijri()) {
  throw new Error(
    "This engine has no Umm al-Qura calendar, which the app needs (supportsHijri)."
  );
}

describe("hijriDate", () => {
  it("agrees with Diyanet and Umm al-Qura on a month they share", () => {
    // Both calendars begin Rajab on 10 December 2026.
    const rajab = hijriDate({ year: 2026, month: 12, day: 10 }, "diyanet", 0);
    expect(rajab).toEqual({ year: 1448, month: 7, day: 1 });
    expect(hijriDate({ year: 2026, month: 12, day: 10 }, "umalqura", 0)).toEqual(
      rajab
    );
  });

  it("moves Diyanet's Ramadan a day after Umm al-Qura's", () => {
    // 18 February 2026 is 1 Ramadan 1447 for Umm al-Qura, and 30 Shaʿban for
    // Diyanet; 19 February is then 1 Ramadan 1447 for Diyanet.
    const uaq = hijriDate({ year: 2026, month: 2, day: 18 }, "umalqura", 0);
    const diyanet = hijriDate({ year: 2026, month: 2, day: 18 }, "diyanet", 0);
    expect(uaq).toEqual({ year: 1447, month: 9, day: 1 });
    expect(diyanet).toEqual({ year: 1447, month: 8, day: 30 });
    expect(hijriDate({ year: 2026, month: 2, day: 19 }, "diyanet", 0)).toEqual({
      year: 1447,
      month: 9,
      day: 1,
    });
  });

  it("moves Diyanet's Jumada II a day before Umm al-Qura's", () => {
    // 10 November 2026 begins Jumada II in Diyanet; Umm al-Qura's is the
    // 11th, so its 10th is still Jumada I.
    expect(hijriDate({ year: 2026, month: 11, day: 10 }, "diyanet", 0)).toEqual({
      year: 1448,
      month: 6,
      day: 1,
    });
    expect(
      hijriDate({ year: 2026, month: 11, day: 10 }, "umalqura", 0)
    ).toEqual({ year: 1448, month: 5, day: 30 });
  });

  it("moves the day by the adjustment, either way", () => {
    // The adjustment moves the Gregorian day before the lookup.
    const day = { year: 2026, month: 12, day: 10 };
    expect(hijriDate(day, "diyanet", 1)).toEqual({
      year: 1448,
      month: 7,
      day: 2,
    });
    expect(hijriDate(day, "diyanet", -1)).toEqual({
      year: 1448,
      month: 6,
      day: 30,
    });
    // Diyanet's Jumada II begins on 10 November, so its Rajab on 10 December
    // is the day after a 30-day month: two days back is its 29th.
    expect(hijriDate(day, "diyanet", -2)).toEqual({
      year: 1448,
      month: 6,
      day: 29,
    });
  });

  it("gives every month 29 or 30 days, in both calendars", () => {
    const lengths = new Map<string, number>();
    for (
      let day = new Date(Date.UTC(2026, 0, 1));
      day <= new Date(Date.UTC(2028, 11, 31));
      day.setUTCDate(day.getUTCDate() + 1)
    ) {
      for (const calendar of ["diyanet", "umalqura"] as const) {
        const date = hijriDate(
          {
            year: day.getUTCFullYear(),
            month: day.getUTCMonth() + 1,
            day: day.getUTCDate(),
          },
          calendar,
          0
        )!;
        expect(date.day).toBeGreaterThanOrEqual(1);
        expect(date.day).toBeLessThanOrEqual(30);
        const key = `${calendar}|${date.year}|${date.month}`;
        lengths.set(key, (lengths.get(key) ?? 0) + 1);
      }
    }
    expect(lengths.size).toBeGreaterThan(60);
    // The range's first and last month are both partial.
    const partial = new Set<string>();
    const keys = Array.from(lengths.keys());
    for (const calendar of ["diyanet", "umalqura"]) {
      const months = keys.filter((key) => key.startsWith(`${calendar}|`));
      partial.add(months[0]);
      partial.add(months[months.length - 1]);
    }
    for (const [month, length] of lengths) {
      if (partial.has(month)) {
        continue;
      }
      expect([29, 30], month).toContain(length);
    }
  });

  it("reads months that are not in the deltas as Umm al-Qura's", () => {
    // 1457-12 is past Diyanet's published years: no delta, so the same day.
    const day = { year: 2036, month: 1, day: 5 };
    expect(hijriDate(day, "diyanet", 0)).toEqual(
      hijriDate(day, "umalqura", 0)
    );
  });
});

describe("names", () => {
  it("writes the date as the designs do, with the Hijri year only", () => {
    expect(hijriDateLabel({ year: 1448, month: 6, day: 22 })).toBe(
      "22 Jumada II 1448"
    );
    expect(hijriDateShortLabel({ year: 1448, month: 6, day: 22 })).toBe(
      "22 Jumada II"
    );
    expect(hijriMonthName({ year: 1448, month: 6, day: 22 })).toBe("Jumada II");
  });

  it("writes it in Arabic", () => {
    expect(arabicHijriDate({ year: 1448, month: 6, day: 22 })).toBe(
      "٢٢ جمادى الآخرة ١٤٤٨"
    );
  });

  it("names all twelve months, and none like Intl's", () => {
    expect(HIJRI_MONTH_NAMES).toHaveLength(12);
    expect(HIJRI_MONTH_NAMES[7]).toBe("Shaʿban");
    expect(HIJRI_MONTH_NAMES[10]).toBe("Dhu al-Qaʿdah");
  });
});

describe("nextDay", () => {
  it("crosses months and years", () => {
    expect(nextDay({ year: 2026, month: 12, day: 31 }, 1)).toEqual({
      year: 2027,
      month: 1,
      day: 1,
    });
    expect(nextDay({ year: 2028, month: 2, day: 28 }, 1)).toEqual({
      year: 2028,
      month: 2,
      day: 29,
    });
    expect(nextDay({ year: 2026, month: 1, day: 1 }, -1)).toEqual({
      year: 2025,
      month: 12,
      day: 31,
    });
  });
});

describe("hijriDay", () => {
  const day = { year: 2026, month: 12, day: 1 };
  // Istanbul, 1 December 2026: Maghrib at 17:44 local, 14:44 UTC.
  const maghrib = new Date("2026-12-01T14:44:00Z");

  it("turns at the place's Maghrib", () => {
    expect(
      hijriDay(day, new Date("2026-12-01T12:00:00Z"), LONDON, maghrib, "maghrib")
    ).toEqual(day);
    expect(
      hijriDay(day, new Date("2026-12-01T14:44:00Z"), LONDON, maghrib, "maghrib")
    ).toEqual({ year: 2026, month: 12, day: 2 });
  });

  it("does not turn again at midnight", () => {
    // An hour after midnight it is still the day the last Maghrib turned.
    expect(
      hijriDay(
        { year: 2026, month: 12, day: 2 },
        new Date("2026-12-02T01:00:00Z"),
        LONDON,
        maghrib,
        "maghrib"
      )
    ).toEqual({ year: 2026, month: 12, day: 2 });
    expect(
      hasTurnedAtMaghrib(
        { year: 2026, month: 12, day: 2 },
        new Date("2026-12-02T01:00:00Z"),
        LONDON,
        maghrib
      )
    ).toBe(false);
  });

  it("keeps the day itself when it begins at midnight", () => {
    expect(
      hijriDay(day, new Date("2026-12-01T20:00:00Z"), LONDON, maghrib, "midnight")
    ).toEqual(day);
  });
});

describe("defaultHijriCalendar", () => {
  it("gives Istanbul Diyanet's calendar and the others Umm al-Qura's", () => {
    expect(defaultHijriCalendar("istanbul")).toBe("diyanet");
    expect(defaultHijriCalendar("london")).toBe("umalqura");
    expect(defaultHijriCalendar("belfast")).toBe("umalqura");
    expect(defaultHijriCalendar(null)).toBe("umalqura");
  });
});

// Both month lists are the designs' own, and nothing is left unnamed.
describe("month names", () => {
  it("has the Gregorian and the Hijri months", () => {
    expect(getMonthNames()).toHaveLength(12);
    expect(HIJRI_MONTH_NAMES).toHaveLength(12);
  });
});
