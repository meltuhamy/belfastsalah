import { describe, expect, it } from "vitest";
import {
  MonthView,
  gregorianMonthView,
  hijriMonthView,
  monthSpanLabel,
  monthTitle,
  stepMonth,
} from "./monthView";

// The month screen's model (MEL-392). Dates and month lengths come from Umm
// al-Qura through Intl: 10 December 2026 is 1 Rajab 1448, which is the
// boundary the rest of the app's tests use too.

const UMM_AL_QURA = { calendar: "umalqura" as const, adjustment: 0 };
const TODAY = { year: 2026, month: 12, day: 15 };

/** Each entry as a line: a day's date, or the divider's label. */
function lines(view: MonthView): Array<string> {
  return view.entries.map((entry) =>
    entry.kind === "divider"
      ? `-- ${entry.label}`
      : `${entry.year}-${String(entry.month + 1).padStart(2, "0")}-${String(
          entry.day
        ).padStart(2, "0")}`
  );
}

function days(view: MonthView) {
  return view.entries.filter((entry) => entry.kind === "day");
}

describe("a Gregorian month", () => {
  it("gives every day the calendar has, with the Hijri day under it", () => {
    const view = gregorianMonthView(2026, 11, UMM_AL_QURA, TODAY);
    expect(view.title).toBe("December 2026");
    expect(days(view)).toHaveLength(31);
    expect(days(view)[0]).toMatchObject({
      day: 1,
      weekday: "Tue",
      hijri: { year: 1448, month: 6, day: 21 },
    });
    expect(days(view)[30]).toMatchObject({
      day: 31,
      hijri: { year: 1448, month: 7, day: 22 },
    });
  });

  it("divides the table where the Hijri month begins", () => {
    const view = gregorianMonthView(2026, 11, UMM_AL_QURA, TODAY);
    const rows = lines(view);
    expect(rows).toContain("-- Rajab 1448");
    // Directly before the 10th, which is its first.
    expect(rows[rows.indexOf("-- Rajab 1448") + 1]).toBe("2026-12-10");
  });

  it("names the Hijri months it runs through", () => {
    const view = gregorianMonthView(2026, 11, UMM_AL_QURA, TODAY);
    expect(view.other).toBe("Jumada II – Rajab 1448");
  });

  it("names both Hijri years when the Hijri year turns", () => {
    // 1 June 2027 is 26 Dhu al-Hijjah 1448, and the month ends in Muharram.
    const view = gregorianMonthView(2027, 5, UMM_AL_QURA, TODAY);
    expect(view.other).toBe("Dhu al-Hijjah 1448 – Muharram 1449");
  });

  it("marks today, and only today", () => {
    const view = gregorianMonthView(2026, 11, UMM_AL_QURA, TODAY);
    expect(days(view).filter((day) => day.isToday)).toMatchObject([
      { day: 15 },
    ]);
  });

  it("is Gregorian alone on an engine with no Hijri calendar", () => {
    const view = gregorianMonthView(2026, 11, null, TODAY);
    expect(days(view)).toHaveLength(31);
    expect(days(view)[0].hijri).toBeNull();
    expect(view.other).toBeNull();
    expect(lines(view).some((line) => line.startsWith("--"))).toBe(false);
  });
});

describe("a Hijri month", () => {
  it("is built from the Gregorian days it covers", () => {
    const view = hijriMonthView(1448, 7, UMM_AL_QURA, TODAY);
    expect(view?.title).toBe("Rajab 1448");
    expect(days(view!)).toHaveLength(30);
    expect(lines(view!)[0]).toBe("2026-12-10");
    const all = lines(view!);
    expect(all[all.length - 1]).toBe("2027-01-08");
    expect(days(view!)[0].hijri).toEqual({ year: 1448, month: 7, day: 1 });
    expect(days(view!)[29].hijri).toEqual({ year: 1448, month: 7, day: 30 });
  });

  it("spans two Gregorian months and crosses the year", () => {
    const view = hijriMonthView(1448, 7, UMM_AL_QURA, TODAY);
    const rows = lines(view!);
    expect(rows).toContain("-- January 2027");
    // Exactly where the Gregorian month turns.
    expect(rows[rows.indexOf("-- January 2027") + 1]).toBe("2027-01-01");
    expect(view!.other).toBe("10 Dec 2026 – 8 Jan 2027");
  });

  it("has 29 days when the calendar says so", () => {
    // Jumada II 1448 runs 11 November to 9 December 2026.
    const view = hijriMonthView(1448, 6, UMM_AL_QURA, TODAY);
    expect(days(view!)).toHaveLength(29);
    expect(days(view!)[0].key).toBe("2026-11-11");
    expect(days(view!)[28].key).toBe("2026-12-09");
    expect(view!.other).toBe("11 Nov – 9 Dec 2026");
  });

  it("moves with the adjustment, as every other Hijri date does", () => {
    const view = hijriMonthView(1448, 7, {
      calendar: "umalqura",
      adjustment: 1,
    }, TODAY);
    expect(lines(view!)[0]).toBe("2026-12-09");
    expect(days(view!)[0].hijri?.day).toBe(1);
  });

  it("is null when there is no Hijri calendar", () => {
    expect(hijriMonthView(1448, 7, null, TODAY)).toBeNull();
  });
});

describe("the month picker", () => {
  it("steps a month either way in either calendar, across the year", () => {
    expect(stepMonth("gregorian", { year: 2026, month: 0 }, -1)).toEqual({
      year: 2025,
      month: 11,
    });
    expect(stepMonth("gregorian", { year: 2026, month: 11 }, 1)).toEqual({
      year: 2027,
      month: 0,
    });
    expect(stepMonth("hijri", { year: 1448, month: 1 }, -1)).toEqual({
      year: 1447,
      month: 12,
    });
    expect(stepMonth("hijri", { year: 1448, month: 12 }, 1)).toEqual({
      year: 1449,
      month: 1,
    });
  });

  it("names a month as its own calendar does", () => {
    expect(monthTitle("gregorian", 2026, 11)).toBe("December 2026");
    expect(monthTitle("hijri", 1448, 7)).toBe("Rajab 1448");
    expect(monthSpanLabel("hijri", 1448, 7, UMM_AL_QURA)).toBe(
      "10 Dec 2026 – 8 Jan 2027"
    );
    expect(monthSpanLabel("gregorian", 2026, 11, null)).toBeNull();
  });
});
