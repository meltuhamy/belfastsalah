import { Preferences } from "@capacitor/preferences";
import { AsrMethod, PrayerLocation, defaultAsr } from "./PrayerTimes";
import { isKnownLocation } from "./PrayerTimeData";
import { Theme } from "./theme";
import { TimeFormat } from "./timeFormat";
import { HijriCalendar, HijriDates, HijriDayStart } from "./hijri";
import { migrateReminders, PrayerReminders, defaultReminders } from "./prayerReminders";
import { DEFAULT_SUN_SIZE, SunSize, sanitizeSunSize } from "./sunSize";
import { SunSink } from "./sunSink";
import { MethodId, isMethodId } from "./calculationMethods";

import debounce from "./debounce";

const STORAGE_KEY = "settings";

const saveCallbacks: Array<() => void> = [];

export type AppSettings = {
  // Prayer Notifications: the switch for all reminders.
  notify: boolean;
  // Each prayer's reminder: on or off, minutes before or after, and sound.
  // Settings saved before this existed had one lead time (notifyMinutes) for
  // every prayer, which migrateSettings carries over.
  reminders: PrayerReminders;
  asrMethod: AsrMethod;
  // Light, dark, follow the device, or dark between Maghrib and sunrise.
  theme: Theme;
  // System follows the phone's own 12/24-hour switch; the other two override
  // it. Missing in settings saved by older versions, which reads as System.
  timeFormat: TimeFormat;
  location: PrayerLocation | null;
  // False shows the timetable's own clock, which is what the mosque prints.
  showTimesInDeviceZone: boolean;
  // Whether the one-off "your device isn't on London time" prompt has been
  // answered. Missing in settings saved by older versions, which reads as
  // false, so the prompt appears once for anyone it applies to.
  timeZoneNoticeSeen: boolean;
  // Keeps the screen on while the app is in front: the lantern beside the
  // settings cog on the home screen. Missing in older settings, which reads
  // as off, the phone's own behaviour.
  keepAwake: boolean;
  // Which calendars the dates on screen are: the Gregorian alone, the
  // Gregorian with the Hijri date under it, or the Hijri with the Gregorian
  // under it. Missing in older settings, which read as Gregorian first, as a
  // new install does (MEL-391).
  hijriDates: HijriDates;
  // The Hijri calendar, or null for the place's own: Diyanet in Istanbul,
  // the mosque timetables' Umm al-Qura everywhere else.
  hijriCalendar: HijriCalendar | null;
  // When the Hijri date turns: the place's Maghrib, or midnight.
  hijriDayStart: HijriDayStart;
  // Days the calculated date is moved, -2 to 2: a sighting corrected.
  hijriAdjustment: number;
  // Announced month starts, per place (MEL-393): a boundary's delta, and the
  // greetings the reader has closed. Missing in older settings, which is no
  // answers. The place decides sighting or calculated; this only stores what
  // was answered there.
  hijriAnnouncements?: Partial<
    Record<
      PrayerLocation,
      { boundaries: Record<string, number>; dismissed: string[] }
    >
  >;
  // How big the sun is drawn at each of Shuruq, Duhr, Asr and Maghrib, 1 being
  // its usual size: a prototype, set from the day card preview (MEL-405).
  // Missing in older settings, which reads as DEFAULT_SUN_SIZE, huge at the
  // horizon, as a new install gets.
  sunSize: SunSize;
  // How Sea's sun sets: kept above the sea, then sinking over the last
  // `seconds` before Maghrib (sunSink.ts, MEL-405). A prototype; missing
  // reads as DEFAULT_SUN_SINK.
  sunSink?: SunSink;
  // How `location`'s times are worked out: its own authority's ("official",
  // or missing) or a calculation method the reader chose (MEL-429). Like
  // `location` and `asrMethod`, it is home's, which reminders and widgets use.
  method?: MethodId;
  // The reader's places (MEL-429), in the Places screen's order: each keeps
  // its own method and Asr. The month view offers them as chips. Missing in
  // older settings, which reads as none.
  places?: Array<SavedPlace>;
  // What home is: "current", which follows the phone's location, or one of
  // `places`. Missing in older settings, which reads as `location`, fixed, as
  // it always was. `location`, `asrMethod` and `method` are always home's,
  // resolved (places.ts resolveHome), so nothing else needs to know.
  home?: "current" | PrayerLocation;
  // The place the phone was last found in, for Current location.
  currentPlace?: PrayerLocation | null;
};

/** A place the reader added, with the method and Asr they chose for it. */
export type SavedPlace = {
  location: PrayerLocation;
  asrMethod: AsrMethod;
  // Missing reads as "official".
  method?: MethodId;
};

export function getDefaultSettings(): AppSettings {
  return {
    notify: false,
    // Five minutes before every prayer with the phone's own sound, as
    // reminders always were. An adhan is opt-in.
    reminders: defaultReminders(),
    asrMethod: AsrMethod.Earlier,
    // Sea (skyV2) is the default for a new install: the real sky on the day
    // card, and dark or light by the day's prayer times rather than the
    // device. Settings saved before it keep whatever theme they had, Sky
    // included.
    theme: "skyV2",
    timeFormat: "system",
    location: null,
    showTimesInDeviceZone: false,
    timeZoneNoticeSeen: false,
    keepAwake: false,
    // Gregorian first: both dates on every day, and the Gregorian one the
    // main date. Upgrades and new installs alike.
    hijriDates: "gregorian-first",
    hijriCalendar: null,
    hijriDayStart: "maghrib",
    hijriAdjustment: 0,
    sunSize: DEFAULT_SUN_SIZE,
    method: "official",
    places: [],
  };
}

// What settings looked like before the theme rewrite: a pair of booleans, the
// second only meaningful when the first was on. And before per-prayer
// reminders: one lead time, and briefly one sound plus Fajr's own.
type LegacySettings = {
  nightMode?: boolean;
  nightModeMaghrib?: boolean;
  notifyMinutes?: unknown;
  notifySound?: unknown;
  fajrSound?: unknown;
  keptOver?: unknown;
};

function themeFromLegacy(legacy: LegacySettings): Theme | null {
  if (legacy.nightMode == null) {
    return null;
  }
  if (!legacy.nightMode) {
    return "light";
  }
  // "Dark after Maghrib" became its own theme, which Sky has since replaced.
  return legacy.nightModeMaghrib ? "sky" : "dark";
}

/**
 * An Asr as stored or linked. Before MEL-429 the two were named after the
 * schools, "shafi" and "hanafi": settings saved then, and links made then,
 * still say so. Anything else is the Asr the place's official times print.
 */
export function asrMethodFrom(value: unknown, location: PrayerLocation | null): AsrMethod {
  if (value === AsrMethod.Earlier || value === "shafi") return AsrMethod.Earlier;
  if (value === AsrMethod.Later || value === "hanafi") return AsrMethod.Later;
  return location == null ? AsrMethod.Earlier : defaultAsr(location);
}

/**
 * Brings a stored blob up to the current shape.
 *
 * Fields added since it was written fall back to their defaults, and the old
 * dark-mode booleans map onto the theme they were producing - so an upgrade
 * looks like nothing happened rather than silently resetting someone's
 * appearance. Deliberately does not map an old "off" to "system": it was an
 * explicit setting, even if its initial value came from the device.
 */
export function migrateSettings(stored: unknown): AppSettings {
  const {
    nightMode,
    nightModeMaghrib,
    notifyMinutes,
    notifySound,
    fajrSound,
    reminders,
    home,
    currentPlace,
    // The launch prompt's "Keep", gone with the prompt.
    keptOver: _keptOver,
    ...rest
  } = (stored ?? {}) as LegacySettings & Partial<AppSettings>;
  const legacyTheme = themeFromLegacy({ nightMode, nightModeMaghrib });
  const defaults = {
    ...getDefaultSettings(),
    // Settings saved without a theme were following the device, which was
    // the default then. Sky is the default for new installs only, so an
    // upgrade does not change how the app looks.
    theme: "system" as Theme,
  };
  // "Dark after Maghrib" is gone; Sky goes dark at Maghrib too, and has the
  // day's colours besides.
  const storedTheme = (rest as { theme?: string }).theme;
  const theme: Theme | null =
    legacyTheme ?? (storedTheme === "maghrib" ? "sky" : null);
  // A place a later version knew and this one does not is no place at all:
  // setup asks again rather than failing to find its times.
  const location = isKnownLocation(rest.location) ? rest.location : null;
  return {
    ...defaults,
    ...rest,
    location,
    // Settings saved before MEL-429 say "shafi" or "hanafi". Kept as they
    // were, neither is "earlier": London's Asr became the later one, and
    // Belfast's and Istanbul's moved more than an hour before their own.
    asrMethod: asrMethodFrom(rest.asrMethod, location),
    // A saved place this version does not know is dropped too, rather than a
    // chip with no times.
    places: Array.isArray(rest.places)
      ? rest.places
          .filter((place) => isKnownLocation(place?.location))
          .map((place) => ({
            ...place,
            asrMethod: asrMethodFrom(place.asrMethod, place.location),
            method: isMethodId(place.method) ? place.method : "official",
          }))
      : [],
    method: isMethodId(rest.method) ? rest.method : "official",
    // Missing, or one this version does not know, reads as `location`, fixed.
    ...(home === "current" || isKnownLocation(home) ? { home } : {}),
    ...(isKnownLocation(currentPlace) ? { currentPlace } : {}),
    ...(theme === null ? {} : { theme }),
    sunSize: sanitizeSunSize(rest.sunSize),
    reminders: migrateReminders(reminders, { notifyMinutes, notifySound, fajrSound }),
  };
}

async function getSettingsFromStorage(): Promise<AppSettings | null> {
  const appSettings = await Preferences.get({ key: STORAGE_KEY });
  if (!appSettings.value) {
    return null;
  }

  return migrateSettings(JSON.parse(appSettings.value));
}

let settingsCache: AppSettings | null | undefined = undefined;
export async function getSettings(): Promise<AppSettings | null> {
  if (settingsCache === undefined) {
    settingsCache = await getSettingsFromStorage();
  }
  return settingsCache;
}

export type SaveOptions = {
  // A change that announces itself, like the keep-awake toggle, skips the
  // "Your settings have been saved" toast so two toasts do not stack.
  quiet?: boolean;
  // Written at once rather than after the debounce: settings that arrive
  // whole, set up from a link, where nothing else is coming to batch with
  // and a link opened and closed straight away would otherwise be lost.
  now?: boolean;
};

async function saveSettingsToStorage(
  appSettings: AppSettings,
  options: SaveOptions = {}
) {
  await Preferences.set({
    key: STORAGE_KEY,
    value: JSON.stringify(appSettings),
  });
  if (!options.quiet) {
    saveCallbacks.forEach((cb) => cb());
  }
}

const saveSettingsToStorageDebounced = debounce(saveSettingsToStorage, 500);

export async function saveSettings(
  appSettings: AppSettings,
  options: SaveOptions = {}
) {
  settingsCache = appSettings;
  if (options.now) {
    saveSettingsToStorageDebounced.cancel();
    return saveSettingsToStorage(appSettings, options);
  }
  return saveSettingsToStorageDebounced(appSettings, options);
}

export function addSaveListener(callback: () => void) {
  saveCallbacks.push(callback);
}

export function removeSaveListener(callback: () => void) {
  // Guarded: indexOf returns -1 for a callback that was never added, and
  // splice(-1, 1) would drop somebody else's listener instead of nothing.
  const index = saveCallbacks.indexOf(callback);
  if (index !== -1) {
    saveCallbacks.splice(index, 1);
  }
}
