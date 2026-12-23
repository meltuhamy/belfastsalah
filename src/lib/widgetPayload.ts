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

import { SunSize, isNormalSunSize } from "./sunSize";
import { SunSink, sanitizeSunSink } from "./sunSink";
import {
  createPrayerTimes,
  Prayer,
  PrayerDayTimes,
  PrayerTimes,
  prayerToString,
} from "./PrayerTimes";
import { locationName, locationTimeZone } from "./PrayerTimeData";
import { AppSettings } from "./settings";
import { homeName } from "./places";
import {
  HijriCalendar,
  HijriDates,
  HijriDayStart,
  HijriOverrides,
  hijriCalendarFor,
  hijriDate,
  hijriDateShortLabel,
  hijriDay,
  supportsHijri,
} from "./hijri";
import {
  WidgetNotice,
  announcementDays,
  announcementNotices,
  announcementsFor,
  overridesFor,
} from "./announcements";
import { resolveDisplayTimeZone } from "./displayZone";
import {
  formatDateInZone,
  formatDatePartsInZone,
  getZonedDateParts,
  shiftZonedDay,
  zonedTime,
} from "./timeZone";
import { formatClockTime, uses24Hour } from "./timeFormat";
import { stripCells, stripOffset } from "./prayerStrip";
import { SkyColours, skyColourTable, skyPoints } from "./sky";
import { skyPlaceFor } from "./realSky";

/** Bump when the shape changes, so an old widget ignores a payload it cannot read. */
export const WIDGET_PAYLOAD_VERSION = 7;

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
   * The row's dates in both calendars, as finished text in parts (MEL-394):
   * the first from the row's start, each after it from its `from`. A new one
   * wherever either calendar's date turns while the row is on show - the
   * Hijri date at the place's Maghrib, or at its midnight; a night row's
   * Gregorian date at the reader's midnight, as `dateAfter` - so the widgets
   * pick strings and never count a Hijri date themselves. Without Umm
   * al-Qura there is no Hijri part, and the widgets show the Gregorian date
   * alone. `dateLabel` and `dateAfter` stay for a widget reading this as an
   * older version would.
   */
  dates: Array<WidgetDates>;
  /**
   * The day's ten sky points as epoch milliseconds, in SKY_PHASES order -
   * the times skyAtTimes in src/lib/sky.ts works from. A Sky widget runs the
   * same calculation natively from these and `skyColours`.
   */
  sky: Array<number>;
};

/**
 * One stretch of a row's dates, in parts. A widget's Calendar choice (the
 * app's Show dates, made concrete) picks the calendars and their order, and
 * its Show day and Show year whether the weekday goes before the first line
 * and each calendar's year after its own date: "Tue 1 Dec 2026" over
 * "22 Jumada II 1448" at most. The weekday is the Gregorian day's, as on the
 * day card.
 *
 * `hijri` and `hijriYear` are absent from an engine without Umm al-Qura:
 * then the widgets show the Gregorian date alone.
 */
export type WidgetDates = {
  /** Epoch ms this stretch starts at; absent on the row's first. */
  from?: number;
  /** "Tue" */
  weekday: string;
  /** "1 Dec" */
  gregorian: string;
  /** "2026" */
  gregorianYear: string;
  /** "22 Jumada II", under a Gregorian date or beside a lock screen's prayer. */
  hijri?: string;
  /** "1448" */
  hijriYear?: string;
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
   * (skyPlaceFor). Null in a payload written before there was a Sea sky.
   */
  place: { lat: number; lon: number } | null;
  /**
   * Settings' Show dates, which a widget left on "Match the app" follows,
   * and whose order "Both" takes (MEL-394).
   */
  hijriDates: HijriDates;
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
  /**
   * The sun size prototype (MEL-405, sunSize.ts): the sun's scale at Shuruq,
   * Duhr, Asr and Maghrib, eased between them by each day's own times. Only
   * written when it is not 1 at all four, so the shape is otherwise
   * unchanged and an older widget reads it as it always did.
   */
  sunSize?: SunSize;
  /**
   * How Sea's sun sets and rises (MEL-405, sunSink.ts): held clear of the
   * sea through the afternoon and sinking over `seconds` before Maghrib,
   * and eased up over as long after Shuruq, as the card draws it. Only
   * written when the sink is on; without it a widget keeps the timetable's
   * path, as it did before.
   */
  sunSink?: SunSink;
  /**
   * The moment the widgets should treat as now, epoch milliseconds, while
   * the debug day preview is on. Absent when the clock is real.
   */
  previewAt?: number;
  /**
   * Ask and greeting lines for the Hijri date (MEL-393), payload version 7.
   * A version 6 payload has none. `from` and `to` are epoch milliseconds.
   * The widgets draw `text` in place of the Hijri date between them, and
   * redraw at each end. An ask's `link` opens Home.
   */
  notices?: Array<WidgetNotice>;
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
  return createPrayerTimes(settings.location, settings.asrMethod, settings.method);
}

/**
 * What a row's dates are worked out from: the zones, and the Hijri settings,
 * or null when there is no Hijri date to show.
 */
type DatesContext = {
  displayZone: string;
  /** The timetable's zone, the place's own calendar: where the Hijri day turns. */
  placeZone: string;
  hijri: {
    calendar: HijriCalendar;
    dayStart: HijriDayStart;
    adjustment: number;
    overrides: HijriOverrides;
  } | null;
};

/**
 * A row's dates at each of `moments` - its start first, then every instant
 * either calendar might turn - keeping only those that change something.
 *
 * `gregorianAt` is an instant on the Gregorian day shown at a moment, in the
 * display zone. The Hijri day is the app's own (useHijri, the day card):
 * the place's day at that moment, turned at that day's Maghrib.
 */
function rowDates(
  moments: Array<number>,
  gregorianAt: (at: number) => Date,
  placeDayAt: (at: number) => PrayerDayTimes,
  context: DatesContext
): Array<WidgetDates> {
  const { hijri, displayZone, placeZone } = context;
  const dates: Array<WidgetDates> = [];
  for (const [index, at] of moments.entries()) {
    const gregorian = formatDatePartsInZone(gregorianAt(at), displayZone);
    const day = placeDayAt(at);
    const date =
      hijri == null
        ? null
        : hijriDate(
            hijriDay(
              getZonedDateParts(day[Prayer.Duhr].time, placeZone),
              new Date(at),
              placeZone,
              day[Prayer.Maghrib].time,
              hijri.dayStart
            ),
            hijri.calendar,
            hijri.adjustment,
            hijri.overrides
          );
    const entry: WidgetDates = {
      ...(index > 0 ? { from: at } : {}),
      weekday: gregorian.weekday,
      gregorian: gregorian.date,
      gregorianYear: gregorian.year,
      ...(date != null
        ? { hijri: hijriDateShortLabel(date), hijriYear: `${date.year}` }
        : {}),
    };
    const last = dates[dates.length - 1];
    if (
      last != null &&
      last.gregorian === entry.gregorian &&
      last.hijri === entry.hijri
    ) {
      continue;
    }
    dates.push(entry);
  }
  return dates;
}

/** The place's midnight that starts `instant`'s next day, as epoch ms. */
function placeMidnightAfter(instant: Date, placeZone: string): number {
  const { year, month, day } = getZonedDateParts(
    shiftZonedDay(instant, placeZone, 1),
    placeZone
  );
  return zonedTime(year, month, day, 0, placeZone).getTime();
}

/** One day's row, in the clock the user reads times in. */
function widgetDay(
  dayTimes: PrayerDayTimes,
  displayZone: string,
  twentyFourHour: boolean,
  context: DatesContext
): WidgetDay {
  const duhr = dayTimes[Prayer.Duhr].time;
  // The day is on show from its start until Isha, or until Fajr's night row
  // takes over; the Hijri date turns at its Maghrib, the only turn inside it.
  const dates = rowDates(
    [duhr.getTime(), dayTimes[Prayer.Maghrib].time.getTime()],
    () => duhr,
    () => dayTimes,
    context
  );
  return {
    // Dated by its midday prayer: the instant least likely to fall on a
    // different date in the zone the user reads times in.
    dateLabel: formatDateInZone(dayTimes[Prayer.Duhr].time, displayZone),
    prayers: dayTimes.map((p) => ({
      name: prayerToString(p.prayer),
      time: formatClockTime(p.time, displayZone, twentyFourHour),
    })),
    dates,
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
  twentyFourHour: boolean,
  context: DatesContext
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
  const turns = fajrLabel !== dateLabel && midnight > isha.getTime();
  // The row is on show from Isha to Fajr. Its Gregorian date turns at the
  // reader's midnight; its Hijri date, set to turn at midnight, at the
  // place's. The place's day at a moment is whichever of the two it is on.
  const placeMidnight = placeMidnightAfter(
    evening[Prayer.Duhr].time,
    context.placeZone
  );
  const inside = (at: number) => at > isha.getTime() && at < fajr.getTime();
  const dates = rowDates(
    [isha.getTime(), ...[midnight, placeMidnight].filter(inside)].sort(
      (a, b) => a - b
    ),
    (at) => (turns && at >= midnight ? fajr : isha),
    (at) => (at >= placeMidnight ? coming : evening),
    context
  );
  return {
    dateLabel,
    ...(turns ? { dateAfter: { at: midnight, label: fajrLabel } } : {}),
    dates,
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
  const timetableZone = locationTimeZone(settings.location);
  const todayParts = getZonedDateParts(now, timetableZone);
  const horizonEnd = now.getTime() + horizonDays * 24 * 60 * 60 * 1000;
  const datesContext: DatesContext = {
    displayZone,
    placeZone: timetableZone,
    hijri: supportsHijri()
      ? {
          calendar: hijriCalendarFor(settings),
          dayStart: settings.hijriDayStart,
          adjustment: settings.hijriAdjustment,
          overrides: overridesFor(settings),
        }
      : null,
  };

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
      days.push(widgetDay(dayTimes, displayZone, twentyFourHour, datesContext));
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
      days.push(
        nightRow(evening, coming, displayZone, twentyFourHour, datesContext)
      ) - 1;
  }

  const sunSink = sanitizeSunSink(settings.sunSink);
  const notices = await widgetNotices(settings, prayerTimes, now, horizonEnd);

  return attachPreview({
    version: WIDGET_PAYLOAD_VERSION,
    generatedAt: now.getTime(),
    // As the today card names it: following the phone round Istanbul, the
    // city, not each district it passes through (MEL-429).
    locationLabel: homeName(settings) ?? locationName(settings.location),
    skyStyle: settings.theme === "skyV2" ? "sea" : "sky",
    place: skyPlaceFor(settings.location),
    hijriDates: settings.hijriDates,
    days,
    upcoming,
    skyColours: skyColourTable(),
    ...(isNormalSunSize(settings.sunSize) ? {} : { sunSize: settings.sunSize }),
    ...(sunSink.seconds > 0 ? { sunSink } : {}),
    ...(notices.length > 0 ? { notices } : {}),
  });
}

/**
 * Ask and greeting notices whose window meets the written horizon. The
 * Maghrib instants are the timetable's, the same ones the dates turn on.
 */
async function widgetNotices(
  settings: AppSettings,
  prayerTimes: PrayerTimes,
  now: Date,
  horizonEnd: number
): Promise<Array<WidgetNotice>> {
  if (!supportsHijri() || settings.location == null) return [];
  const zone = locationTimeZone(settings.location);
  const calendar = hijriCalendarFor(settings);
  const overrides = overridesFor(settings);
  const days = announcementDays(
    now,
    zone,
    calendar,
    settings.hijriAdjustment,
    overrides
  );
  const maghrib = new Map<string, Date>();
  for (const day of days) {
    const midday = zonedTime(day.year, day.month, day.day, 12 * 60, zone);
    const row = await prayerTimes.getDay(midday).catch(() => null);
    const at = row?.[Prayer.Maghrib]?.time;
    if (at != null) maghrib.set(`${day.year}-${day.month}-${day.day}`, at);
  }
  return announcementNotices({
    now,
    until: horizonEnd,
    location: settings.location,
    timeZone: zone,
    calendar,
    adjustment: settings.hijriAdjustment,
    stored: announcementsFor(settings),
    maghribOn: (day) => maghrib.get(`${day.year}-${day.month}-${day.day}`) ?? null,
  });
}

/**
 * While the debug day preview is on, the attacher adds `previewAt`. With
 * the clock real it leaves the payload unchanged.
 */
let attachPreview = (payload: WidgetPayload): WidgetPayload => payload;

export function setWidgetPreviewAttacher(
  attacher: (payload: WidgetPayload) => WidgetPayload
): void {
  attachPreview = attacher;
}
