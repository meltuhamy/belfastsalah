import { AppSettings, asrMethodFrom, getDefaultSettings } from "./settings";
import { AsrMethod, defaultAsr } from "./PrayerTimes";
import { isKnownLocation } from "./PrayerTimeData";
import { THEMES } from "./theme";
import { TIME_FORMATS } from "./timeFormat";
import { HIJRI_CALENDARS, HIJRI_DATES, HIJRI_DAY_STARTS } from "./hijri";

/**
 * Settings for a browser that has never set the app up, opened from a link
 * that names a place - a web preview's scenario link, such as
 * /settings/debug/day-card?location=istanbul&at=... (scripts/preview), or
 * one that says how the app should be set up. Such a link opens on what it
 * shows, not on the setup screen, so setup is done for it: the defaults, in
 * that place, with any other setting the link names (`settingsFromLink`).
 * Null for any other link, which gets setup as usual.
 *
 * Only ever a first setup: a link does not change settings already made.
 */
export function setupFromLink(search: string): AppSettings | null {
  const params = new URLSearchParams(search);
  const location = params.get("location");
  if (!isKnownLocation(location)) return null;
  return {
    ...getDefaultSettings(),
    // Straight to what the link shows, without the "your clock is not this
    // place's" prompt first, unless the link asks for it.
    timeZoneNoticeSeen: true,
    ...settingsFromLink(params),
    location,
  };
}

/**
 * The settings a link names, each by its own name in AppSettings and checked
 * against the values it can take; anything else is ignored:
 *
 * `?location=london&theme=light&asrMethod=later&timeFormat=12`
 *
 * Booleans are `true` or `false`. A later Asr is dropped for a place
 * whose timetable has only one Asr, as the settings screen would.
 */
export function settingsFromLink(params: URLSearchParams): Partial<AppSettings> {
  const settings: Partial<AppSettings> = {};
  const location = params.get("location");
  // A timetable's name, or an authority's place as `<authority>:<key>`.
  if (isKnownLocation(location)) settings.location = location;
  const theme = params.get("theme");
  if (isOneOf(theme, THEMES)) settings.theme = theme;
  const asrMethod = params.get("asrMethod");
  if (asrMethod != null && [...Object.values(AsrMethod), "shafi", "hanafi"].includes(asrMethod)) {
    // Links made before MEL-429 name the Asr "shafi" or "hanafi".
    settings.asrMethod = asrMethodFrom(asrMethod, settings.location ?? null);
  } else if (settings.location != null) {
    // The Asr the place's official times print (MEL-429).
    settings.asrMethod = defaultAsr(settings.location);
  }
  const timeFormat = params.get("timeFormat");
  if (isOneOf(timeFormat, TIME_FORMATS)) settings.timeFormat = timeFormat;
  const hijriDates = params.get("hijriDates");
  if (isOneOf(hijriDates, HIJRI_DATES)) settings.hijriDates = hijriDates;
  const hijriCalendar = params.get("hijriCalendar");
  if (isOneOf(hijriCalendar, HIJRI_CALENDARS)) settings.hijriCalendar = hijriCalendar;
  const hijriDayStart = params.get("hijriDayStart");
  if (isOneOf(hijriDayStart, HIJRI_DAY_STARTS)) settings.hijriDayStart = hijriDayStart;
  const hijriAdjustment = params.get("hijriAdjustment");
  if (hijriAdjustment != null && /^[-+]?[0-2]$/.test(hijriAdjustment)) {
    settings.hijriAdjustment = Number(hijriAdjustment);
  }
  for (const key of [
    "notify",
    "keepAwake",
    "showTimesInDeviceZone",
    "timeZoneNoticeSeen",
  ] as const) {
    const value = params.get(key);
    if (value === "true" || value === "false") settings[key] = value === "true";
  }
  return settings;
}

function isOneOf<T extends string>(
  value: string | null,
  values: ReadonlyArray<T>
): value is T {
  return value != null && (values as ReadonlyArray<string>).includes(value);
}
