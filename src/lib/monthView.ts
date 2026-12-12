import { getMonthNames } from "./dateUtils";
import { ZonedDateParts } from "./timeZone";
import {
  HIJRI_MONTH_NAMES,
  HijriCalendar,
  HijriDate,
  HijriOverrides,
  hijriDate,
  hijriMonthSpan,
  hijriMonthName,
  nextDay,
} from "./hijri";
import { SHORT_MONTHS } from "./nextDays";

/**
 * The month screen's whole month, in either calendar (MEL-392).
 *
 * The screen has its own Gregorian / Hijri toggle. In Gregorian mode the days
 * are the Gregorian month's, with the Hijri day under each; in Hijri mode they
 * are the Hijri month's - built from the timetable's own days, since a Hijri
 * month is not a Gregorian one - with the Gregorian date under each. A
 * separator row names the other calendar's month where it begins mid-table,
 * as Next 7 days does on Home.
 *
 * Pure calendar arithmetic, like nextDays.ts: the caller reads today in the
 * timetable's zone, so the device's clock plays no part. The Hijri date of a
 * day is its own daytime one; nothing here turns at Maghrib, since a table of
 * days must not change in the middle of an evening.
 */

export type MonthCalendarMode = "gregorian" | "hijri";

/** Which calendar the Hijri days come from, and how far they are moved. */
export type MonthHijriOptions = {
  calendar: HijriCalendar;
  adjustment: number;
  overrides?: HijriOverrides;
};

export type MonthDay = {
  kind: "day";
  /** "2026-12-10": stable across the once-a-second re-render. */
  key: string;
  /** Gregorian, with `month` 0 for January as Date has it. */
  year: number;
  month: number;
  day: number;
  /** "Thu" */
  weekday: string;
  /** The day's own Hijri date, or null when there is no Hijri calendar. */
  hijri: HijriDate | null;
  isToday: boolean;
};

export type MonthDivider = {
  kind: "divider";
  key: string;
  /** "Rajab 1448", "December 2026". */
  label: string;
};

export type MonthEntry = MonthDay | MonthDivider;

export type MonthView = {
  mode: MonthCalendarMode;
  /** Of the calendar on show: 0-based Gregorian, 1-based Hijri. */
  year: number;
  month: number;
  /** "December 2026", "Jumada II 1448". */
  title: string;
  /** The month in the other calendar: "Jumada II – Rajab 1448". */
  other: string | null;
  entries: Array<MonthEntry>;
};

export type ShownMonth = { year: number; month: number };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** A month as its own calendar names it: "December 2026", "Jumada II 1448". */
export function monthTitle(
  mode: MonthCalendarMode,
  year: number,
  month: number
): string {
  const names = mode === "hijri" ? HIJRI_MONTH_NAMES : getMonthNames();
  return `${names[mode === "hijri" ? month - 1 : month]} ${year}`;
}

/** A month `by` months on, across the turn of a year in either calendar. */
export function stepMonth(
  mode: MonthCalendarMode,
  { year, month }: ShownMonth,
  by: number
): ShownMonth {
  if (mode === "hijri") {
    const index = year * 12 + (month - 1) + by;
    return {
      year: Math.floor(index / 12),
      month: (((index % 12) + 12) % 12) + 1,
    };
  }
  const index = year * 12 + month + by;
  return { month: ((index % 12) + 12) % 12, year: Math.floor(index / 12) };
}

function hijriRangeLabel(first: HijriDate, last: HijriDate): string {
  if (first.year === last.year && first.month === last.month) {
    return `${HIJRI_MONTH_NAMES[first.month - 1]} ${first.year}`;
  }
  if (first.year === last.year) {
    return `${HIJRI_MONTH_NAMES[first.month - 1]} – ${
      HIJRI_MONTH_NAMES[last.month - 1]
    } ${last.year}`;
  }
  return `${HIJRI_MONTH_NAMES[first.month - 1]} ${first.year} – ${
    HIJRI_MONTH_NAMES[last.month - 1]
  } ${last.year}`;
}

/** "11 Nov – 9 Dec 2026", or across the turn of a year "20 Dec 2026 – 18 Jan 2027". */
function gregorianRangeLabel(first: MonthDay, last: MonthDay): string {
  const start = `${first.day} ${SHORT_MONTHS[first.month]}`;
  const end = `${last.day} ${SHORT_MONTHS[last.month]} ${last.year}`;
  return first.year === last.year ? `${start} – ${end}` : `${start} ${first.year} – ${end}`;
}

/**
 * The month in the other calendar, for the header under its name: the Hijri
 * months a Gregorian one runs through, or the Gregorian days a Hijri one
 * covers. Null when there is no Hijri calendar to name.
 */
export function monthSpanLabel(
  mode: MonthCalendarMode,
  year: number,
  month: number,
  hijri: MonthHijriOptions | null
): string | null {
  if (hijri == null) {
    return null;
  }
  if (mode === "hijri") {
    const span = hijriMonthSpan(year, month, hijri.calendar, hijri.adjustment, hijri.overrides);
    if (span == null) {
      return null;
    }
    const first = dayOf(span.start);
    const last = dayOf(nextDay(span.start, span.days - 1));
    return gregorianRangeLabel(first, last);
  }
  const days = gregorianDays(year, month);
  const first = hijriDate(days[0], hijri.calendar, hijri.adjustment, hijri.overrides);
  const last = hijriDate(days[days.length - 1], hijri.calendar, hijri.adjustment, hijri.overrides);
  if (first == null || last == null) {
    return null;
  }
  return hijriRangeLabel(first, last);
}

/** A day of a Gregorian month, as the month's own calendar counts it. */
function dayOf({ year, month, day }: ZonedDateParts): MonthDay {
  return {
    kind: "day",
    key: `${year}-${pad(month)}-${pad(day)}`,
    year,
    month: month - 1,
    day,
    weekday: WEEKDAYS[new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay()],
    hijri: null,
    isToday: false,
  };
}

/** Every day of a Gregorian month, from the calendar rather than a file. */
function gregorianDays(year: number, month: number): Array<ZonedDateParts> {
  const count = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate();
  return Array.from({ length: count }, (_, i) => ({
    year,
    month: month + 1,
    day: i + 1,
  }));
}

/** Whether a Gregorian day is the timetable's today. */
function isToday(day: ZonedDateParts, today: ZonedDateParts): boolean {
  return (
    day.year === today.year && day.month === today.month && day.day === today.day
  );
}

/**
 * A Gregorian month's days, with the Hijri day under each and a separator
 * where the Hijri month begins.
 */
export function gregorianMonthView(
  year: number,
  month: number,
  hijri: MonthHijriOptions | null,
  today: ZonedDateParts
): MonthView {
  const entries: Array<MonthEntry> = [];
  for (const day of gregorianDays(year, month)) {
    // Only when there is a calendar to show: on an engine without Umm al-Qura
    // the table is Gregorian alone, as the rest of the app is.
    const hijriDateOfDay =
      hijri == null ? null : hijriDate(day, hijri.calendar, hijri.adjustment, hijri.overrides);
    if (hijriDateOfDay != null && hijriDateOfDay.day === 1 && day.day > 1) {
      entries.push({
        kind: "divider",
        key: `divider-hijri-${hijriDateOfDay.year}-${pad(hijriDateOfDay.month)}`,
        label: `${hijriMonthName(hijriDateOfDay)} ${hijriDateOfDay.year}`,
      });
    }
    entries.push({
      ...dayOf(day),
      hijri: hijriDateOfDay,
      isToday: isToday(day, today),
    });
  }
  return {
    mode: "gregorian",
    year,
    month,
    title: monthTitle("gregorian", year, month),
    other: monthSpanLabel("gregorian", year, month, hijri),
    entries,
  };
}

/**
 * A Hijri month's days, with the Gregorian date under each and a separator
 * where the Gregorian month begins. Null when the calendar cannot place the
 * month or there is no Hijri calendar at all.
 */
export function hijriMonthView(
  year: number,
  month: number,
  hijri: MonthHijriOptions | null,
  today: ZonedDateParts
): MonthView | null {
  if (hijri == null) {
    return null;
  }
  const span = hijriMonthSpan(year, month, hijri.calendar, hijri.adjustment, hijri.overrides);
  if (span == null) {
    return null;
  }
  const names = getMonthNames();
  const entries: Array<MonthEntry> = [];
  for (let i = 0; i < span.days; i++) {
    const day = nextDay(span.start, i);
    if (day.day === 1 && i > 0) {
      entries.push({
        kind: "divider",
        key: `divider-${day.year}-${pad(day.month)}`,
        label: `${names[day.month - 1]} ${day.year}`,
      });
    }
    entries.push({
      ...dayOf(day),
      hijri: { year, month, day: i + 1 },
      isToday: isToday(day, today),
    });
  }
  return {
    mode: "hijri",
    year,
    month,
    title: monthTitle("hijri", year, month),
    other: monthSpanLabel("hijri", year, month, hijri),
    entries,
  };
}
