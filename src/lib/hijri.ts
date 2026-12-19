import { getZonedDateParts, ZonedDateParts } from "./timeZone";
import { DIANET_DELTAS } from "./hijriDiyanetDeltas";
import type { AppSettings } from "./settings";
import { isTurkish } from "./PrayerTimeData";

/**
 * The Hijri date, as the place's own calendar counts it (MEL-391).
 *
 * Umm al-Qura comes live from Intl's ICU data, so no calendar is generated
 * here: Chrome 24 and Safari 10 added it, and every engine Capacitor runs on
 * has it. Diyanet's published calendar agrees with it for most months; where
 * it does not, its month begins a day earlier or later, which
 * hijriDiyanetDeltas holds. Settings' ±2 days move the Gregorian day
 * before either is asked.
 *
 * On an engine without Umm al-Qura there is no Hijri date at all
 * (supportsHijri): an engine that cannot count it returns the Gregorian date
 * rather than failing, so an unchecked date would be silently wrong. Nothing
 * Hijri is shown there - no line on Home, no divider on Next 7 days, and no
 * Hijri section in Settings - and /settings/hijri sends the reader back.
 *
 * The date turns at the place's Maghrib (hijriDay), as the mosque's own day
 * does, or at midnight when chosen instead.
 */

export type HijriCalendar = "diyanet" | "umalqura";
export type HijriDayStart = "maghrib" | "midnight";
export type HijriDates = "gregorian" | "gregorian-first" | "hijri-first";

/** A day of a Hijri month. Month 1 to 12, as the designs name them. */
export type HijriDate = { year: number; month: number; day: number };

export const HIJRI_DATES: Array<HijriDates> = [
  "gregorian",
  "gregorian-first",
  "hijri-first",
];

export const hijriDatesLabels: Record<HijriDates, string> = {
  gregorian: "Gregorian only",
  "gregorian-first": "Gregorian first",
  "hijri-first": "Hijri first",
};

export const HIJRI_CALENDARS: Array<HijriCalendar> = ["diyanet", "umalqura"];

/** Each calendar's own name, and the country whose mosque timetable uses it. */
export const hijriCalendarLabels: Record<
  HijriCalendar,
  { name: string; place: string }
> = {
  diyanet: { name: "Diyanet", place: "Turkey" },
  umalqura: { name: "Umm al-Qura", place: "Saudi Arabia" },
};

export const HIJRI_DAY_STARTS: Array<HijriDayStart> = ["maghrib", "midnight"];

export const hijriDayStartLabels: Record<HijriDayStart, string> = {
  maghrib: "Maghrib",
  midnight: "Midnight",
};

/** ±2 days: enough to correct a sighting without losing track of the day. */
export const HIJRI_ADJUSTMENT_LIMIT = 2;

/**
 * Our own spellings, as the designs write them ("Jumada II", "Shaʿban", "Dhu
 * al-Qaʿdah"). Intl's are "Dhuʻl-Qiʻdah" with "AH", so only the numbers
 * come from it (MEL-392 has the picker).
 */
export const HIJRI_MONTH_NAMES = [
  "Muharram",
  "Safar",
  "Rabi al-Awwal",
  "Rabi al-Thani",
  "Jumada I",
  "Jumada II",
  "Rajab",
  "Shaʿban",
  "Ramadan",
  "Shawwal",
  "Dhu al-Qaʿdah",
  "Dhu al-Hijjah",
];

/** The same months in Arabic, for the date under the English one. */
const HIJRI_MONTHS_ARABIC = [
  "محرم",
  "صفر",
  "ربيع الأول",
  "ربيع الآخر",
  "جمادى الأولى",
  "جمادى الآخرة",
  "رجب",
  "شعبان",
  "رمضان",
  "شوال",
  "ذو القعدة",
  "ذو الحجة",
];

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Turkey's own calendar is Diyanet's (Istanbul and Diyanet's districts); everywhere else Umm al-Qura. */
export function defaultHijriCalendar(location: string | null): HijriCalendar {
  return isTurkish(location) ? "diyanet" : "umalqura";
}

/** The calendar in force: the place's own until one is chosen in settings. */
export function hijriCalendarFor(settings: AppSettings): HijriCalendar {
  return settings.hijriCalendar ?? defaultHijriCalendar(settings.location);
}

const HIJRI_CALENDAR = "islamic-umalqura";
const DAY_MS = 86_400_000;

let formatter: Intl.DateTimeFormat | null | undefined;

/**
 * The formatter that reads Umm al-Qura dates, or null on an engine without
 * that calendar.
 *
 * Formatted in UTC and asked with a UTC instant, so the date is never shifted
 * by the device's zone. Built once: the card and the week are read on every
 * render, which is once a second.
 */
function hijriFormatter(): Intl.DateTimeFormat | null {
  if (formatter !== undefined) {
    return formatter;
  }
  try {
    const built = new Intl.DateTimeFormat(`en-GB-u-ca-${HIJRI_CALENDAR}`, {
      timeZone: "UTC",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    // An engine can name a calendar it does not have and fall back quietly.
    formatter =
      built.resolvedOptions().calendar === HIJRI_CALENDAR ? built : null;
  } catch {
    formatter = null;
  }
  return formatter;
}

/** A calendar day as a whole number of days since 1 January 1970. */
function dayNumber(day: ZonedDateParts): number {
  return Math.round(Date.UTC(day.year, day.month - 1, day.day) / DAY_MS);
}

function dateOfDayNumber(number: number): ZonedDateParts {
  const date = new Date(number * DAY_MS);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

/** The day `days` after this one, across any month and year boundary. */
export function nextDay(day: ZonedDateParts, days: number): ZonedDateParts {
  return dateOfDayNumber(dayNumber(day) + days);
}

const umalquraCache = new Map<number, HijriDate | null>();

/**
 * Umm al-Qura's date for a day, read off Intl rather than generated. Kept once
 * read: the announcements look up the same few month starts on every render,
 * which is once a second.
 */
function umalquraDay(number: number): HijriDate | null {
  let date = umalquraCache.get(number);
  if (date === undefined) {
    date = readUmalquraDay(number);
    umalquraCache.set(number, date);
  }
  return date;
}

function readUmalquraDay(number: number): HijriDate | null {
  const reading = hijriFormatter();
  if (reading == null) {
    return null;
  }
  const parts: Record<string, string> = {};
  for (const part of reading.formatToParts(new Date(number * DAY_MS))) {
    if (part.type !== "literal") {
      parts[part.type] = part.value;
    }
  }
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  if (!(year > 0) || !(month >= 1 && month <= 12) || !(day >= 1 && day <= 30)) {
    return null;
  }
  return { year, month, day };
}

let supported: boolean | undefined;

/**
 * Whether this engine can count a Hijri date at all.
 *
 * Asked of a known date rather than of resolvedOptions alone: an engine can
 * name the calendar and still count the Gregorian one. 10 December 2026 is 1
 * Rajab 1448, which Diyanet and Umm al-Qura agree on, so the answer does not
 * depend on the deltas.
 */
export function supportsHijri(): boolean {
  if (supported === undefined) {
    const known = umalquraDay(dayNumber({ year: 2026, month: 12, day: 10 }));
    supported =
      known != null && known.year === 1448 && known.month === 7 && known.day === 1;
  }
  return supported;
}

type HijriMonth = { start: number; year: number; month: number };

/** The Umm al-Qura month a day falls in, and the day its first is. */
function monthOf(number: number): HijriMonth | null {
  const date = umalquraDay(number);
  if (date == null) {
    return null;
  }
  return {
    start: number - (date.day - 1),
    year: date.year,
    month: date.month,
  };
}

/** A month is 29 or 30 days: its 30th day is its last, or the next first. */
function followingMonth(month: HijriMonth): HijriMonth | null {
  return monthOf(month.start + 30);
}

function precedingMonth(month: HijriMonth): HijriMonth | null {
  return monthOf(month.start - 1);
}

/** "1448-10" is Shawwal 1448. Announcement overrides are keyed the same way. */
export function hijriMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Days a month's start is moved from the calendar's own, one boundary at a
 * time (MEL-393). "1448-10": 1 means Shawwal 1448 begins a day later than
 * Umm al-Qura, or than Diyanet where that calendar already differs. A missing
 * month is not moved. The months on either side keep their own starts, unless
 * that would leave a month of 28 or 31 days (`startOf`).
 */
export type HijriOverrides = Readonly<Record<string, number>>;

/** How many months back an announcement can still push a start along. */
const CARRY_MONTHS = 4;

/**
 * The day a month starts: where its announcement put it, or the calendar's
 * own day. A month is always 29 or 30 days, so when the month before was
 * announced a day late and has only 29 in the calendar, this one starts a day
 * late too, rather than end Ramadan after 28 days.
 */
function startOf(
  month: HijriMonth,
  calendar: HijriCalendar,
  overrides: HijriOverrides,
  carry = CARRY_MONTHS
): number {
  const key = hijriMonthKey(month.year, month.month);
  const own =
    month.start + (calendar === "diyanet" ? (DIANET_DELTAS[key] ?? 0) : 0);
  const announced = overrides[key];
  if (announced != null) return own + announced;
  if (carry === 0 || Object.keys(overrides).length === 0) return own;
  const before = precedingMonth(month);
  if (before == null) return own;
  const previous = startOf(before, calendar, overrides, carry - 1);
  return Math.min(Math.max(own, previous + 29), previous + 30);
}

function overridesKey(overrides: HijriOverrides): string {
  const keys = Object.keys(overrides);
  if (keys.length === 0) return "";
  keys.sort();
  return keys.map((key) => `${key}=${overrides[key]}`).join(",");
}

/**
 * The Umm al-Qura month a Hijri year and month begin on, found from the
 * calendar rather than generated: 1 Rajab 1448 is 10 December 2026, and the
 * average month is 29.53 days, so the estimate below lands within a few weeks
 * of any month's first and a short search settles it.
 */
const monthStartCache = new Map<string, HijriMonth | null>();

function umalquraMonthStart(year: number, month: number): HijriMonth | null {
  const key = `${year}-${month}`;
  if (monthStartCache.has(key)) {
    return monthStartCache.get(key) ?? null;
  }
  const known = dayNumber({ year: 2026, month: 12, day: 10 });
  const months = year * 12 + (month - 1) - (1448 * 12 + 6);
  const guess = known + Math.round(months * 29.530588);
  let found: HijriMonth | null = null;
  for (let offset = -45; offset <= 45 && found == null; offset++) {
    const number = guess + offset;
    const date = umalquraDay(number);
    if (date == null || date.year !== year || date.month !== month) {
      continue;
    }
    found = { start: number - (date.day - 1), year, month };
  }
  monthStartCache.set(key, found);
  return found;
}

export type HijriMonthSpan = {
  /** The Gregorian day its first falls on, moved by the adjustment. */
  start: ZonedDateParts;
  /** 29 or 30 days. */
  days: number;
};

/**
 * The Gregorian day a Hijri month's 1st falls on, after the calendar's own
 * delta and any announcement overrides, before Settings' ±day adjustment.
 *
 * Null on an engine without Umm al-Qura, and for a month the calendar cannot
 * place.
 */
export function hijriMonthStart(
  year: number,
  month: number,
  calendar: HijriCalendar,
  overrides: HijriOverrides = {}
): ZonedDateParts | null {
  if (!supportsHijri() || !(month >= 1 && month <= 12)) {
    return null;
  }
  const base = umalquraMonthStart(year, month);
  if (base == null) {
    return null;
  }
  return dateOfDayNumber(startOf(base, calendar, overrides));
}

/**
 * The Gregorian days a Hijri month is made of (MEL-392). The next month's
 * 1st ends it. The adjustment moves the first day, as it does everywhere
 * else. An override on either start changes the length of just that boundary.
 */
export function hijriMonthSpan(
  year: number,
  month: number,
  calendar: HijriCalendar,
  adjustment: number,
  overrides: HijriOverrides = {}
): HijriMonthSpan | null {
  const started = hijriMonthStart(year, month, calendar, overrides);
  if (started == null) {
    return null;
  }
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const next = hijriMonthStart(nextYear, nextMonth, calendar, overrides);
  if (next == null) {
    return null;
  }
  const days = dayNumber(next) - dayNumber(started);
  if (days < 28 || days > 31) {
    return null;
  }
  return { start: dateOfDayNumber(dayNumber(started) - adjustment), days };
}

const dateCache = new Map<string, HijriDate | null>();

/**
 * The Hijri date of a Gregorian day, in `calendar`, and `adjustment` days on.
 *
 * Null on an engine without Umm al-Qura. Cached by day, since the day card
 * and the week ask again every second with the same answer.
 */
export function hijriDate(
  day: ZonedDateParts,
  calendar: HijriCalendar,
  adjustment: number,
  overrides: HijriOverrides = {}
): HijriDate | null {
  // supportsHijri, not the formatter's name: an engine can claim the calendar
  // and still count the Gregorian one, and those numbers must not be shown
  // as a Hijri date.
  if (!supportsHijri()) return null;
  // The adjustment moves the day before the lookup, as the designs' "+1 day"
  // shows the next day's date: a month's start is never moved, so a day is
  // never read out of a month that has it. An announcement override is the
  // exception, and it moves exactly one month's start (MEL-393).
  const number = dayNumber(day) + adjustment;
  const key = `${number}-${calendar}-${overridesKey(overrides)}`;
  if (dateCache.has(key)) {
    return dateCache.get(key) ?? null;
  }
  const date = calculateHijriDate(number, calendar, overrides);
  dateCache.set(key, date);
  return date;
}

function calculateHijriDate(
  number: number,
  calendar: HijriCalendar,
  overrides: HijriOverrides
): HijriDate | null {
  const base = monthOf(number);
  if (base == null) {
    return null;
  }
  // The month itself, the one before and the one after: a month's start
  // moves a day either way in either calendar, so the day is in one of the
  // three. Read off Umm al-Qura's, which is where the deltas are counted
  // from.
  const months = [
    precedingMonth(base),
    base,
    followingMonth(base),
  ].filter((month): month is HijriMonth => month != null);
  let chosen: HijriMonth | null = null;
  let first = 0;
  for (const month of months) {
    const start = startOf(month, calendar, overrides);
    if (start <= number) {
      chosen = month;
      first = start;
    }
  }
  if (chosen == null) {
    return null;
  }
  return { year: chosen.year, month: chosen.month, day: number - first + 1 };
}

/** "22 Jumada II 1448". Years are Hijri only, as the designs have them. */
export function hijriDateLabel(date: HijriDate): string {
  return `${date.day} ${HIJRI_MONTH_NAMES[date.month - 1]} ${date.year}`;
}

/** "22 Jumada II", for a line under a Gregorian date. */
export function hijriDateShortLabel(date: HijriDate): string {
  return `${date.day} ${HIJRI_MONTH_NAMES[date.month - 1]}`;
}

/** The month's own name: "Jumada II" for the Month button. */
export function hijriMonthName(date: HijriDate): string {
  return HIJRI_MONTH_NAMES[date.month - 1];
}

function arabicNumber(value: number): string {
  return String(value).replace(/[0-9]/g, (digit) => ARABIC_DIGITS[Number(digit)]);
}

/** The date in Arabic, as "٢٢ جمادى الآخرة ١٤٤٨". */
export function arabicHijriDate(date: HijriDate): string {
  return `${arabicNumber(date.day)} ${
    HIJRI_MONTHS_ARABIC[date.month - 1]
  } ${arabicNumber(date.year)}`;
}

/**
 * Whether a place's Maghrib on this day has passed, so the day has turned.
 *
 * Only that day's own Maghrib counts: at one in the morning the last one was
 * yesterday's, and the day turned then. Both are read in the timetable's
 * zone, the place's own calendar: read in the device's, when times are shown
 * in it, the place's Maghrib can fall on another day than the one asked
 * about, and the date went back a day between the place's midnight and the
 * device's.
 */
export function hasTurnedAtMaghrib(
  day: ZonedDateParts,
  now: Date,
  timeZone: string,
  maghrib: Date | null
): boolean {
  if (maghrib == null || now.getTime() < maghrib.getTime()) {
    return false;
  }
  const onDay = (instant: Date) => {
    const parts = getZonedDateParts(instant, timeZone);
    return (
      parts.year === day.year &&
      parts.month === day.month &&
      parts.day === day.day
    );
  };
  return onDay(now) && onDay(maghrib);
}

/**
 * The day whose Hijri date is the place's own at this moment: after its
 * Maghrib the next day, and at midnight the day itself.
 *
 * `day` is the Gregorian day on show - the day card's strip day, or today -
 * so the evening turns that day and no other.
 */
export function hijriDay(
  day: ZonedDateParts,
  now: Date,
  timeZone: string,
  maghrib: Date | null,
  dayStart: HijriDayStart
): ZonedDateParts {
  if (dayStart !== "maghrib") {
    return day;
  }
  return hasTurnedAtMaghrib(day, now, timeZone, maghrib)
    ? nextDay(day, 1)
    : day;
}
