/**
 * What the home screen widgets are given to draw.
 *
 * The widget is native - a launcher-inflated RemoteViews tree - so none of the
 * app's rendering can be reused. Rather than reimplement the timetable in
 * Kotlin and end up with two copies of "which row is today" that can disagree,
 * the app computes everything here and the widget only binds fields to views.
 *
 * That is why each prayer appears twice over. `time` is a display string,
 * already formatted in whichever zone the user reads times in, and goes
 * straight into a TextView. `at` is a UTC instant, which has no timezone to
 * get wrong, and is only ever used as the base for the countdown. The native
 * side never does date arithmetic.
 */

import {
  createPrayerTimes,
  Prayer,
  PrayerDayTimes,
  PrayerTimes,
  prayerToString,
} from "./PrayerTimes";
import { locationNames, locationTimeZones } from "./PrayerTimeData";
import { AppSettings } from "./settings";
import { resolveDisplayTimeZone } from "./displayZone";
import {
  formatDateInZone,
  getZonedDateParts,
  shiftZonedDay,
  zonedTime,
} from "./timeZone";
import { formatClockTime, uses24Hour } from "./timeFormat";
import { stripCells, stripOffset } from "./prayerStrip";
import { SkyColours, skyColourTable, skyPoints } from "./sky";
import { SKY_PLACES } from "./realSky";

/** Bump when the shape changes, so an old widget ignores a payload it cannot read. */
export const WIDGET_PAYLOAD_VERSION = 5;

/** How far ahead to write, so the widget survives the app going unopened. */
export const DEFAULT_HORIZON_DAYS = 90;

export type WidgetPrayer = {
  name: string;
  /** Formatted in the user's display zone, e.g. "05:36". */
  time: string;
};

export type WidgetUpcoming = {
  name: string;
  /** Epoch milliseconds. The countdown's base. */
  at: number;
  /**
   * The same instant as a display string. Carried per entry, not just for
   * today, because a widget set to show the time rather than a countdown
   * still needs it when the next prayer is tomorrow's Fajr.
   */
  time: string;
  /** Index into `days` of the day this prayer belongs to. */
  day: number;
};

export type WidgetDay = {
  /** e.g. "Sun 15 Feb", in the display zone. */
  dateLabel: string;
  /**
   * A night row's date from the reader's midnight on (`at`, epoch ms): the
   * day card's date overnight is the reader's own, turning over at their
   * midnight, so the row says the evening's date until then and this after.
   * Absent on calendar days, and on a night with no midnight before Fajr.
   */
  dateAfter?: { at: number; label: string };
  prayers: Array<WidgetPrayer>;
  /**
   * The day's ten sky points as epoch milliseconds, in SKY_PHASES order -
   * the times skyAtTimes in src/lib/sky.ts works from. A Sky widget runs the
   * same calculation natively from these and `skyColours`.
   */
  sky: Array<number>;
};

export type WidgetPayload = {
  version: number;
  generatedAt: number;
  locationLabel: string;
  /**
   * Which sky the Sky palette draws: the painted one ("sky"), or the real
   * atmosphere and its sea ("sea"), following the app's theme. Sea is the
   * default theme, so this is "sea" for a new install.
   */
  skyStyle: WidgetSkyStyle;
  /**
   * The timetable's reference point, where Sea's sky is seen from
   * (SKY_PLACES). Null in a payload written before there was a Sea sky.
   */
  place: { lat: number; lon: number } | null;
  /**
   * Today and every day after it that `upcoming` reaches into, in order.
   *
   * A widget shows the day of the prayer it is counting down to, so it moves
   * on by itself at each prayer boundary rather than showing whichever day the
   * app was last opened on. Each Fajr then has a display row *after* the
   * calendar days: between Isha and Fajr the app's strip keeps the evening's
   * passed prayers and puts the coming Fajr last (src/lib/prayerStrip.ts), and
   * that Fajr's `day` points at the row. A display row carries the coming
   * day's sky points, so the extra rows make no difference to the sky.
   */
  days: Array<WidgetDay>;
  /** Every prayer still to come within the horizon, earliest first. */
  upcoming: Array<WidgetUpcoming>;
  /** Each sky point's colours, in the same order as every day's `sky`. */
  skyColours: Array<SkyColours>;
};

/**
 * Sea (skyV2) draws the real sky; every other theme keeps the painted one.
 * The widgets are native and cannot read the app's settings, so the style is
 * carried in the payload.
 */
export type WidgetSkyStyle = "sky" | "sea";

function prayerTimesFor(settings: AppSettings): PrayerTimes | null {
  if (settings.location === null) {
    return null;
  }
  return createPrayerTimes(settings.location, settings.asrMethod);
}

/** One day's row, in the clock the user reads times in. */
function widgetDay(
  dayTimes: PrayerDayTimes,
  displayZone: string,
  twentyFourHour: boolean
): WidgetDay {
  return {
    // Dated by its midday prayer: the instant least likely to fall on a
    // different date in the zone the user reads times in.
    dateLabel: formatDateInZone(dayTimes[Prayer.Duhr].time, displayZone),
    prayers: dayTimes.map((p) => ({
      name: prayerToString(p.prayer),
      time: formatClockTime(p.time, displayZone, twentyFourHour),
    })),
    sky: skyPoints(dayTimes).map((p) => p.at),
  };
}

/**
 * The app's night strip (prayerStrip.ts), written as a row the widget can
 * bind: the evening's Shuruq to Isha, then the Fajr being waited for on the
 * end. Taking the six on show from `stripCells` and `stripOffset` keeps the
 * order here the same one the day card uses.
 */
function nightRow(
  evening: PrayerDayTimes,
  coming: PrayerDayTimes,
  displayZone: string,
  twentyFourHour: boolean
): WidgetDay {
  const offset = stripOffset({ kind: "night", fajr: coming[Prayer.Fajr] });
  // As on the day card overnight: the reader's own date, which turns over at
  // their midnight - the evening's date from Isha, the coming day's after.
  const isha = evening[Prayer.Isha].time;
  const fajr = coming[Prayer.Fajr].time;
  const dateLabel = formatDateInZone(isha, displayZone);
  const fajrLabel = formatDateInZone(fajr, displayZone);
  const { year, month, day } = getZonedDateParts(fajr, displayZone);
  const midnight = zonedTime(year, month, day, 0, displayZone).getTime();
  return {
    dateLabel,
    ...(fajrLabel !== dateLabel && midnight > isha.getTime()
      ? { dateAfter: { at: midnight, label: fajrLabel } }
      : {}),
    prayers: stripCells({ days: [evening, coming], offset })
      .slice(offset, offset + 6)
      .map((p) => ({
        name: prayerToString(p.prayer),
        time: formatClockTime(p.time, displayZone, twentyFourHour),
      })),
    // The row borrows the coming day's sky points, so a Sky widget paints
    // exactly what it did when Fajr pointed at that day's ordinary row.
    sky: skyPoints(coming).map((p) => p.at),
  };
}

/**
 * Builds the payload, or null before a location has been chosen.
 *
 * Days are counted in the timetable's zone and clock times rendered in the
 * display zone, exactly as the today card does - so the widget and the app
 * cannot disagree about either.
 */
export async function buildWidgetPayload(
  settings: AppSettings | null,
  now: Date,
  horizonDays: number = DEFAULT_HORIZON_DAYS,
  /**
   * The phone's 12/24-hour switch, for the System setting. Defaults to the
   * 24-hour clock so a test that is not about the format stays deterministic;
   * the app always passes the real value.
   */
  deviceUses24Hour: boolean = true
): Promise<WidgetPayload | null> {
  if (settings == null || settings.location === null) {
    return null;
  }
  const prayerTimes = prayerTimesFor(settings);
  if (prayerTimes === null) {
    return null;
  }

  const displayZone = resolveDisplayTimeZone(settings);
  const twentyFourHour = uses24Hour(settings.timeFormat, deviceUses24Hour);
  const timetableZone = locationTimeZones[settings.location];
  const todayParts = getZonedDateParts(now, timetableZone);
  const horizonEnd = now.getTime() + horizonDays * 24 * 60 * 60 * 1000;

  const upcoming: Array<WidgetUpcoming> = [];
  const days: Array<WidgetDay> = [];
  // The timetable rows behind `days`, for the strip's own helpers below.
  const calendarDays: Array<PrayerDayTimes> = [];
  let reachedToday = false;

  // Walk whole months from today's. getMonth already takes its day count from
  // the calendar rather than the data file, which is what keeps a non-leap
  // year's phantom 29 February out of the payload.
  //
  // The loop is bounded by where each month *starts*, not by what has been
  // collected: entries past the horizon are never appended, so a condition
  // looking at the last collected time would never be satisfied.
  let year = todayParts.year;
  let month = todayParts.month - 1; // getMonth is 0-indexed

  while (Date.UTC(year, month, 1) <= horizonEnd) {
    const monthDays = await prayerTimes.getMonth(month, year);

    for (let day = 1; day <= monthDays.length; day++) {
      const dayTimes = monthDays[day - 1];

      if (
        year === todayParts.year &&
        month === todayParts.month - 1 &&
        day === todayParts.day
      ) {
        reachedToday = true;
      }
      if (!reachedToday) {
        continue;
      }

      const ahead = dayTimes.filter((p) => {
        const at = p.time.getTime();
        return at > now.getTime() && at <= horizonEnd;
      });
      // Today is always carried; a later day only if a prayer in it is.
      if (days.length > 0 && ahead.length === 0) {
        continue;
      }

      const index = days.length;
      days.push(widgetDay(dayTimes, displayZone, twentyFourHour));
      calendarDays.push(dayTimes);
      for (const prayerTime of ahead) {
        upcoming.push({
          name: prayerToString(prayerTime.prayer),
          at: prayerTime.time.getTime(),
          time: formatClockTime(prayerTime.time, displayZone, twentyFourHour),
          day: index,
        });
      }
    }

    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }

  // Overnight the strip is not either day on its own: it is the evening's
  // Shuruq to Isha, then the Fajr being waited for last and highlighted. The
  // native side already shows `days[next.day]`, so writing that row here and
  // pointing Fajr at it needs no date arithmetic - or a new reader - on either
  // phone. The shape is unchanged: no WIDGET_PAYLOAD_VERSION bump is needed.
  let yesterday: PrayerDayTimes | null = null;
  for (const entry of upcoming) {
    if (entry.name !== prayerToString(Prayer.Fajr)) continue;
    const coming = calendarDays[entry.day];
    // `days` starts from today in the timetable's zone. After midnight the
    // evening is yesterday, which is not in it; fetch that one day only.
    const evening =
      entry.day > 0
        ? calendarDays[entry.day - 1]
        : (yesterday ??= await prayerTimes.getDay(
            shiftZonedDay(new Date(entry.at), timetableZone, -1)
          ));
    entry.day =
      days.push(nightRow(evening, coming, displayZone, twentyFourHour)) - 1;
  }

  return {
    version: WIDGET_PAYLOAD_VERSION,
    generatedAt: now.getTime(),
    locationLabel: locationNames[settings.location],
    skyStyle: settings.theme === "skyV2" ? "sea" : "sky",
    place: SKY_PLACES[settings.location],
    days,
    upcoming,
    skyColours: skyColourTable(),
  };
}
