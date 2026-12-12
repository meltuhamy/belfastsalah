import { getMonthNames } from "./dateUtils";
import { formatDateInZone, ZonedDateParts } from "./timeZone";
import {
  HijriCalendar,
  HijriDate,
  HijriDates,
  HijriOverrides,
  hijriDate,
  hijriDateShortLabel,
  hijriMonthName,
} from "./hijri";

/**
 * The days the home screen's Next 7 days card shows, from today (MEL-363),
 * and the Hijri date under each (MEL-391).
 *
 * Today is always the first row, so it is on screen without scrolling on the
 * 31st as on the 1st. Where the run of days crosses into a new month a
 * divider names it, with the year too when the year turns over as well - in
 * either calendar, since the Hijri month can begin midweek as well.
 *
 * Pure calendar arithmetic on the timetable's own calendar date - the caller
 * reads that in the timetable's zone - so the device's clock plays no part.
 * The Hijri date is the day's own, daytime one: a row never turns at
 * Maghrib, so it does not change in the middle of an evening.
 */

export type NextDay = {
  kind: "day";
  /** "2026-11-27": stable across the once-a-second re-render. */
  key: string;
  year: number;
  /** 0 for January, as Date and getMonth have it. */
  month: number;
  day: number;
  /** "Fri" */
  weekday: string;
  /** "Fri 27 Nov" */
  label: string;
  /** "27 Nov", for the small line under a Hijri date. */
  dateLabel: string;
  /** The day's own Hijri date, or null when only the Gregorian is shown. */
  hijri: HijriDate | null;
  /** "Fri 27 Jumada II", the main date when Hijri is first. */
  hijriLabel: string | null;
  isToday: boolean;
};

export type NextDaysDivider = {
  kind: "divider";
  key: string;
  /** "December", "January 2027", "Rajab 1448", or "Rajab 1449". */
  label: string;
};

export type NextDaysEntry = NextDay | NextDaysDivider;

/**
 * Which calendar the Hijri day comes from, and how far it is moved. Null
 * when the dates are Gregorian only, and nothing Hijri is shown at all.
 */
export type HijriOptions = {
  dates: HijriDates;
  calendar: HijriCalendar;
  adjustment: number;
  overrides?: HijriOverrides;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// From the formatter the day card writes its date with, so both cards say
// "Sept" for September, as en-GB does. The month screen writes its dates
// with them too (MEL-392).
export const SHORT_MONTHS = getMonthNames().map(
  (_, m) =>
    formatDateInZone(new Date(Date.UTC(2026, m, 1, 12)), "UTC").split(" ")[2]
);

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** The `count` days from `today`, with a divider before each new month. */
export function nextDays(
  today: ZonedDateParts,
  count = 7,
  hijri: HijriOptions | null = null
): Array<NextDaysEntry> {
  const entries: Array<NextDaysEntry> = [];
  for (let i = 0; i < count; i++) {
    // Midday UTC on the calendar day, so the arithmetic never meets a clock
    // change; Date.UTC rolls the day over into the next month and year.
    const date = new Date(
      Date.UTC(today.year, today.month - 1, today.day + i, 12)
    );
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    const weekday = WEEKDAYS[date.getUTCDay()];
    const dayHijri =
      hijri == null
        ? null
        : hijriDate(
            { year, month: month + 1, day },
            hijri.calendar,
            hijri.adjustment,
            hijri.overrides
          );
    // A divider before the row on the first of a month in either calendar,
    // the main calendar's first.
    const dividers: Array<NextDaysDivider> = [];
    if (i > 0 && day === 1) {
      const name = getMonthNames()[month];
      dividers.push({
        kind: "divider",
        key: `divider-${year}-${pad(month + 1)}`,
        label: year === today.year ? name : `${name} ${year}`,
      });
    }
    if (i > 0 && dayHijri != null && dayHijri.day === 1) {
      dividers.push({
        kind: "divider",
        key: `divider-hijri-${dayHijri.year}-${pad(dayHijri.month)}`,
        label: `${hijriMonthName(dayHijri)} ${dayHijri.year}`,
      });
    }
    if (hijri?.dates === "hijri-first") {
      dividers.reverse();
    }
    entries.push(...dividers);
    entries.push({
      kind: "day",
      key: `${year}-${pad(month + 1)}-${pad(day)}`,
      year,
      month,
      day,
      weekday,
      label: `${weekday} ${day} ${SHORT_MONTHS[month]}`,
      dateLabel: `${day} ${SHORT_MONTHS[month]}`,
      hijri: dayHijri,
      hijriLabel:
        dayHijri == null
          ? null
          : `${weekday} ${hijriDateShortLabel(dayHijri)}`,
      isToday: i === 0,
    });
  }
  return entries;
}
