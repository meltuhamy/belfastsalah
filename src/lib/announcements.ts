import { AppSettings } from "./settings";
import { isTurkish } from "./PrayerTimeData";
import { ZonedDateParts, formatDateInZone, getZonedDateParts, zonedTime } from "./timeZone";
import {
  HijriCalendar,
  HijriOverrides,
  HIJRI_MONTH_NAMES,
  hijriCalendarFor,
  hijriDate,
  hijriMonthKey,
  hijriMonthStart,
  nextDay,
  supportsHijri,
} from "./hijri";

/**
 * Ramadan and Eid announcements (MEL-393).
 *
 * A place is either sighting (London, Belfast) or calculated (Istanbul).
 * That is the place, not the calendar. Sighting asks once, at Maghrib on the
 * 29th of Sha'ban, Ramadan and Dhu al-Qaʿdah, and a Yes or a No stores a
 * one-month override that hijri.ts reads. Calculated never asks. Both show
 * a greeting from Maghrib on the eve until Maghrib on the day.
 *
 * Every instant here is one the caller looked up. The app passes the debug
 * day preview's clock, never Date.now().
 */

const RAMADAN = 9;
const SHAWWAL = 10;
const DHUL_HIJJAH = 12;
/** The months whose start the 29th question decides. */
const ASK_MONTHS = [RAMADAN, SHAWWAL, DHUL_HIJJAH];

const DAY_MS = 86_400_000;

/** Where a notice's tap opens: Home, which is where the card is. */
export const ANNOUNCEMENT_HOME = "/";

export type AnnouncementPolicy = "sighting" | "calculated";

export function announcementPolicy(
  location: string | null
): AnnouncementPolicy | null {
  if (location == null) return null;
  // Turkey's months begin by Diyanet's calculation; elsewhere by sighting.
  return isTurkish(location) ? "calculated" : "sighting";
}

export type LocationAnnouncements = {
  /** "1448-10" -> days from the calendar's own start, -2 to 2. 0 is an answer. */
  boundaries: Record<string, number>;
  /** Greeting windows the reader closed, "shawwal-1448" and the like. */
  dismissed: string[];
};

export const EMPTY_ANNOUNCEMENTS: LocationAnnouncements = {
  boundaries: {},
  dismissed: [],
};

export function announcementsFor(settings: AppSettings): LocationAnnouncements {
  const location = settings.location;
  if (location == null || settings.hijriAnnouncements == null) {
    return EMPTY_ANNOUNCEMENTS;
  }
  const stored = settings.hijriAnnouncements[location];
  if (stored == null) return EMPTY_ANNOUNCEMENTS;
  return {
    boundaries: { ...(stored.boundaries ?? {}) },
    dismissed: [...(stored.dismissed ?? [])],
  };
}

export function overridesFor(settings: AppSettings): HijriOverrides {
  return announcementsFor(settings).boundaries;
}

function answered(stored: LocationAnnouncements, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(stored.boundaries, key);
}

function write(
  settings: AppSettings,
  next: LocationAnnouncements
): AppSettings {
  const location = settings.location;
  if (location == null) return settings;
  return {
    ...settings,
    hijriAnnouncements: {
      ...settings.hijriAnnouncements,
      [location]: next,
    },
  };
}

/**
 * Drops the answers after `key` that its change has made impossible: a month
 * is 29 or 30 days, and a later answer was one of those two counted from where
 * its month began then. The calendar's date stands for a dropped one.
 */
function withoutImpossible(settings: AppSettings, key: string): AppSettings {
  const calendar = hijriCalendarFor(settings);
  const stored = announcementsFor(settings);
  let boundaries: HijriOverrides = stored.boundaries;
  // "1448-09" sorts as it counts: the year has four digits, the month two.
  for (const later of Object.keys(boundaries).sort()) {
    if (later <= key) continue;
    const [year, month] = later.split("-").map(Number);
    const prev = previousMonth(year, month);
    const start = hijriMonthStart(year, month, calendar, boundaries);
    const before = hijriMonthStart(prev.year, prev.month, calendar, boundaries);
    if (start == null || before == null) continue;
    const days = daysBetween(before, start);
    if (days < 29 || days > 30) boundaries = without(boundaries, later);
  }
  return write(settings, { ...stored, boundaries: { ...boundaries } });
}

export function answerBoundary(
  settings: AppSettings,
  key: string,
  delta: number
): AppSettings {
  const stored = announcementsFor(settings);
  return withoutImpossible(
    write(settings, {
      ...stored,
      boundaries: { ...stored.boundaries, [key]: delta },
    }),
    key
  );
}

export function clearBoundary(settings: AppSettings, key: string): AppSettings {
  const stored = announcementsFor(settings);
  const boundaries = { ...stored.boundaries };
  delete boundaries[key];
  return withoutImpossible(write(settings, { ...stored, boundaries }), key);
}

export function dismissGreeting(settings: AppSettings, id: string): AppSettings {
  const stored = announcementsFor(settings);
  if (stored.dismissed.includes(id)) return settings;
  return write(settings, {
    ...stored,
    dismissed: [...stored.dismissed, id],
  });
}

export type MaghribLookup = (day: ZonedDateParts) => Date | null;

export type AnnouncementCard =
  | {
      kind: "ask";
      monthKey: string;
      title: string;
      yesLabel: string;
      noLabel: string;
      yesDelta: number;
      noDelta: number;
      /** Dhu al-Hijjah's buttons name the Eid date and fill the width. */
      stacked: boolean;
    }
  | {
      kind: "line";
      text: string;
      action: "undo" | "dismiss";
      monthKey: string | null;
      dismissId: string | null;
    };

export type WidgetNotice = {
  from: number;
  to: number;
  /** What the date line reads. An ask already includes " ›". */
  text: string;
  kind: "ask" | "greeting";
  /** "/" opens Home. Null when the line is not a prompt. */
  link: string | null;
};

type When = {
  now: Date;
  timeZone: string;
  calendar: HijriCalendar;
  /** Settings' ±days, which moves every date the app shows. */
  adjustment: number;
  stored: LocationAnnouncements;
  maghribOn: MaghribLookup;
};

function dayNumber(day: ZonedDateParts): number {
  return Math.round(Date.UTC(day.year, day.month - 1, day.day) / DAY_MS);
}

function daysBetween(from: ZonedDateParts, to: ZonedDateParts): number {
  return dayNumber(to) - dayNumber(from);
}

function civil(day: ZonedDateParts, timeZone: string): string {
  return formatDateInZone(
    zonedTime(day.year, day.month, day.day, 12 * 60, timeZone),
    timeZone
  );
}

function previousMonth(year: number, month: number): { year: number; month: number } {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

function without(overrides: HijriOverrides, key: string): HijriOverrides {
  if (!(key in overrides)) return overrides;
  const next = { ...overrides };
  delete next[key];
  return next;
}

/**
 * The question lasts from one Maghrib to the next, so from midnight the day it
 * asks about is today. Still saying "tomorrow" then, a truthful Yes would put
 * Eid a day early.
 */
function askTitle(month: number, today: boolean): string {
  const when = today ? "today" : "tomorrow";
  if (month === RAMADAN) return `Ramadan ${when}?`;
  if (month === SHAWWAL) return `Eid ${when}?`;
  return `Dhul Hijjah ${when}?`;
}

function greetingWords(month: number): string {
  return month === RAMADAN ? "Ramadan Mubarak" : "Eid Mubarak";
}

/**
 * What an answer says, from the month it starts and the day that 1st falls on.
 * Dhu al-Hijjah names Eid al-Adha, ten days on, so nobody counts.
 */
function answerWords(
  month: number,
  start: ZonedDateParts,
  tonight: boolean,
  timeZone: string
): string {
  if (month === DHUL_HIJJAH) {
    return `Eid al-Adha on ${civil(nextDay(start, 9), timeZone)}`;
  }
  if (tonight) return greetingWords(month);
  const when = civil(start, timeZone);
  return month === RAMADAN ? `Ramadan on ${when}` : `Eid on ${when}`;
}

/**
 * The day a month's 1st is shown on: Settings' ±days included, so the 29th
 * the question is asked on is the 29th the reader sees.
 */
function shownStart(
  year: number,
  month: number,
  calendar: HijriCalendar,
  adjustment: number,
  overrides: HijriOverrides
): ZonedDateParts | null {
  const start = hijriMonthStart(year, month, calendar, overrides);
  return start == null ? null : nextDay(start, -adjustment);
}

type AskWindow = {
  kind: "ask";
  monthKey: string;
  month: number;
  from: number;
  to: number;
  /** The place's midnight, when the day asked about becomes today. */
  midnight: number;
  yesLabel: string;
  noLabel: string;
  yesDelta: number;
  noDelta: number;
  stacked: boolean;
  /** The day the new month's 1st falls on, for each answer. */
  startFor: (delta: number) => ZonedDateParts;
  /** True when that start is the night the question was asked. */
  tonight: (delta: number) => boolean;
};

type GreetingWindow = {
  kind: "greeting";
  id: string;
  from: number;
  to: number;
  text: string;
};

function yearsAround(
  now: Date,
  timeZone: string,
  calendar: HijriCalendar,
  overrides: HijriOverrides
): Array<number> {
  const today = getZonedDateParts(now, timeZone);
  const years = new Set<number>();
  for (const shift of [-120, -40, 0, 40, 120]) {
    const date = hijriDate(nextDay(today, shift), calendar, 0, overrides);
    if (date == null) continue;
    years.add(date.year - 1);
    years.add(date.year);
    years.add(date.year + 1);
  }
  return [...years];
}

function askWindow(
  year: number,
  month: number,
  calendar: HijriCalendar,
  adjustment: number,
  overrides: HijriOverrides,
  timeZone: string,
  maghribOn: MaghribLookup
): AskWindow | null {
  const monthKey = hijriMonthKey(year, month);
  const bare = without(overrides, monthKey);
  const prev = previousMonth(year, month);
  const prevStart = shownStart(prev.year, prev.month, calendar, adjustment, bare);
  // The calendar's own start, which is what a stored delta is counted from:
  // not one an earlier month's answer has pushed along.
  const calendarStart = shownStart(year, month, calendar, adjustment, {});
  if (prevStart == null || calendarStart == null) return null;
  const twentyNinth = nextDay(prevStart, 28);
  const from = maghribOn(twentyNinth);
  const to = maghribOn(nextDay(twentyNinth, 1));
  if (from == null || to == null || to.getTime() <= from.getTime()) return null;
  const yesDay = nextDay(twentyNinth, 1);
  const noDay = nextDay(twentyNinth, 2);
  const yesDelta = daysBetween(calendarStart, yesDay);
  const noDelta = daysBetween(calendarStart, noDay);
  const stacked = month === DHUL_HIJJAH;
  const yesLabel = stacked
    ? `Yes, Eid ${civil(nextDay(yesDay, 9), timeZone)}`
    : "Yes";
  const noLabel = stacked
    ? `No, Eid ${civil(nextDay(noDay, 9), timeZone)}`
    : "No";
  return {
    kind: "ask",
    monthKey,
    month,
    from: from.getTime(),
    to: to.getTime(),
    midnight: zonedTime(yesDay.year, yesDay.month, yesDay.day, 0, timeZone).getTime(),
    yesLabel,
    noLabel,
    yesDelta,
    noDelta,
    stacked,
    startFor: (delta) => nextDay(calendarStart, delta),
    tonight: (delta) => daysBetween(yesDay, nextDay(calendarStart, delta)) === 0,
  };
}

function monthEve(
  year: number,
  month: number,
  calendar: HijriCalendar,
  adjustment: number,
  overrides: HijriOverrides,
  maghribOn: MaghribLookup,
  id: string,
  text: string
): GreetingWindow | null {
  const start = shownStart(year, month, calendar, adjustment, overrides);
  if (start == null) return null;
  const from = maghribOn(nextDay(start, -1));
  const to = maghribOn(start);
  if (from == null || to == null || to.getTime() <= from.getTime()) return null;
  return { kind: "greeting", id, from: from.getTime(), to: to.getTime(), text };
}

function adhaEve(
  year: number,
  calendar: HijriCalendar,
  adjustment: number,
  overrides: HijriOverrides,
  maghribOn: MaghribLookup
): GreetingWindow | null {
  const start = shownStart(year, DHUL_HIJJAH, calendar, adjustment, overrides);
  if (start == null) return null;
  const from = maghribOn(nextDay(start, 8));
  const to = maghribOn(nextDay(start, 9));
  if (from == null || to == null || to.getTime() <= from.getTime()) return null;
  return {
    kind: "greeting",
    id: `adha-${year}`,
    from: from.getTime(),
    to: to.getTime(),
    text: "Eid Mubarak",
  };
}

function collect(when: When): { asks: Array<AskWindow>; greetings: Array<GreetingWindow> } {
  const overrides = when.stored.boundaries;
  const asks: Array<AskWindow> = [];
  const greetings: Array<GreetingWindow> = [];
  for (const year of yearsAround(when.now, when.timeZone, when.calendar, overrides)) {
    for (const month of ASK_MONTHS) {
      const ask = askWindow(
        year,
        month,
        when.calendar,
        when.adjustment,
        overrides,
        when.timeZone,
        when.maghribOn
      );
      if (ask != null) asks.push(ask);
    }
    const ramadan = monthEve(
      year,
      RAMADAN,
      when.calendar,
      when.adjustment,
      overrides,
      when.maghribOn,
      `ramadan-${year}`,
      greetingWords(RAMADAN)
    );
    const shawwal = monthEve(
      year,
      SHAWWAL,
      when.calendar,
      when.adjustment,
      overrides,
      when.maghribOn,
      `shawwal-${year}`,
      greetingWords(SHAWWAL)
    );
    const adha = adhaEve(
      year,
      when.calendar,
      when.adjustment,
      overrides,
      when.maghribOn
    );
    for (const greeting of [ramadan, shawwal, adha]) {
      if (greeting != null) greetings.push(greeting);
    }
  }
  return { asks, greetings };
}

function open(from: number, to: number, now: number): boolean {
  return now >= from && now < to;
}

/**
 * The card on Home at this moment, or null when there is nothing to say.
 * Nothing on an engine without Umm al-Qura.
 */
export function announcementCard(
  when: When & { location: string | null }
): AnnouncementCard | null {
  const policy = announcementPolicy(when.location);
  if (policy == null || !supportsHijri()) return null;
  const now = when.now.getTime();
  const { asks, greetings } = collect(when);
  if (policy === "sighting") {
    const ask = asks.find((window) => open(window.from, window.to, now));
    if (ask != null) {
      if (!answered(when.stored, ask.monthKey)) {
        return {
          kind: "ask",
          monthKey: ask.monthKey,
          title: askTitle(ask.month, now >= ask.midnight),
          yesLabel: ask.yesLabel,
          noLabel: ask.noLabel,
          yesDelta: ask.yesDelta,
          noDelta: ask.noDelta,
          stacked: ask.stacked,
        };
      }
      const delta = when.stored.boundaries[ask.monthKey];
      return {
        kind: "line",
        text: answerWords(
          ask.month,
          ask.startFor(delta),
          ask.tonight(delta),
          when.timeZone
        ),
        action: "undo",
        monthKey: ask.monthKey,
        dismissId: null,
      };
    }
  }
  const greeting = greetings.find(
    (window) =>
      open(window.from, window.to, now) && !when.stored.dismissed.includes(window.id)
  );
  if (greeting == null) return null;
  return {
    kind: "line",
    text: greeting.text,
    action: "dismiss",
    monthKey: null,
    dismissId: greeting.id,
  };
}

/**
 * The notices a widget payload carries: an ask while a sighting place has
 * not answered, and a greeting on the eve, in every place. An ask is preferred
 * where the two overlap. Istanbul is never given an ask.
 */
export function announcementNotices(
  when: When & { location: string | null; until: number }
): Array<WidgetNotice> {
  const policy = announcementPolicy(when.location);
  if (policy == null || !supportsHijri()) return [];
  const now = when.now.getTime();
  const { asks, greetings } = collect(when);
  const notices: Array<WidgetNotice> = [];
  if (policy === "sighting") {
    for (const ask of asks) {
      if (ask.to <= now || ask.from >= when.until) continue;
      if (answered(when.stored, ask.monthKey)) continue;
      for (const [from, to, today] of [
        [ask.from, ask.midnight, false],
        [ask.midnight, ask.to, true],
      ] as const) {
        if (to <= now || from >= when.until) continue;
        notices.push({
          from,
          to,
          text: `${askTitle(ask.month, today)} ›`,
          kind: "ask",
          link: ANNOUNCEMENT_HOME,
        });
      }
    }
  }
  for (const greeting of greetings) {
    if (greeting.to <= now || greeting.from >= when.until) continue;
    if (when.stored.dismissed.includes(greeting.id)) continue;
    notices.push({
      from: greeting.from,
      to: greeting.to,
      text: greeting.text,
      kind: "greeting",
      link: null,
    });
  }
  notices.sort((a, b) => a.from - b.from || a.to - b.to);
  return notices;
}

/** The notice to draw at this instant. An ask hides a greeting it overlaps. */
export function noticeAt(
  notices: Array<WidgetNotice>,
  nowMs: number
): WidgetNotice | null {
  let greeting: WidgetNotice | null = null;
  for (const notice of notices) {
    if (nowMs < notice.from || nowMs >= notice.to) continue;
    if (notice.kind === "ask") return notice;
    greeting = notice;
  }
  return greeting;
}

export type BoundaryRow = {
  key: string;
  title: string;
  detail: string;
  otherDelta: number | null;
  otherLabel: string;
};

/**
 * The answered boundaries, for the Hijri date screen. Each can be moved to
 * the other of the two days a 29th question allows, or cleared.
 */
export function boundaryRows(
  settings: AppSettings,
  timeZone: string
): Array<BoundaryRow> {
  if (!supportsHijri() || settings.location == null) return [];
  const stored = announcementsFor(settings);
  const calendar = hijriCalendarFor(settings);
  const adjustment = settings.hijriAdjustment;
  const rows: Array<BoundaryRow> = [];
  const keys = Object.keys(stored.boundaries).sort();
  for (const key of keys) {
    const match = /^(\d+)-(\d+)$/.exec(key);
    if (match == null) continue;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const delta = stored.boundaries[key];
    const bare = without(stored.boundaries, key);
    const calendarStart = shownStart(year, month, calendar, adjustment, {});
    const prev = previousMonth(year, month);
    const prevStart = shownStart(prev.year, prev.month, calendar, adjustment, bare);
    if (calendarStart == null || prevStart == null) continue;
    const yesDay = nextDay(nextDay(prevStart, 28), 1);
    const yesDelta = daysBetween(calendarStart, yesDay);
    const noDelta = yesDelta + 1;
    const start = nextDay(calendarStart, delta);
    const other = delta === yesDelta ? noDelta : delta === noDelta ? yesDelta : null;
    rows.push({
      key,
      title: `${HIJRI_MONTH_NAMES[month - 1]} ${year}`,
      // Always the date here, never "Eid Mubarak": it is what the buttons move.
      detail: answerWords(month, start, false, timeZone),
      otherDelta: other,
      otherLabel:
        other == null ? "" : other > delta ? "A day later" : "A day earlier",
    });
  }
  return rows;
}

/**
 * The Gregorian days whose Maghrib an announcement window needs, around
 * `now`, so a caller can look those times up and no others.
 */
export function announcementDays(
  now: Date,
  timeZone: string,
  calendar: HijriCalendar,
  adjustment: number,
  overrides: HijriOverrides = {}
): Array<ZonedDateParts> {
  if (!supportsHijri()) return [];
  const seen = new Set<string>();
  const days: Array<ZonedDateParts> = [];
  const add = (day: ZonedDateParts | null) => {
    if (day == null) return;
    const key = `${day.year}-${day.month}-${day.day}`;
    if (seen.has(key)) return;
    seen.add(key);
    days.push(day);
  };
  for (const year of yearsAround(now, timeZone, calendar, overrides)) {
    for (const month of ASK_MONTHS) {
      const bare = without(overrides, hijriMonthKey(year, month));
      const prev = previousMonth(year, month);
      const prevStart = shownStart(prev.year, prev.month, calendar, adjustment, bare);
      if (prevStart != null) {
        const twentyNinth = nextDay(prevStart, 28);
        add(twentyNinth);
        add(nextDay(twentyNinth, 1));
      }
      const start = shownStart(year, month, calendar, adjustment, overrides);
      if (start != null) {
        add(nextDay(start, -1));
        add(start);
      }
    }
    const dhul = shownStart(year, DHUL_HIJJAH, calendar, adjustment, overrides);
    if (dhul != null) {
      add(nextDay(dhul, 8));
      add(nextDay(dhul, 9));
    }
  }
  return days;
}
