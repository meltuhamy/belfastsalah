import { useSyncExternalStore } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Preferences } from "@capacitor/preferences";
import {
  AsrMethod,
  Prayer,
  PrayerLocation,
  createPrayerTimes,
} from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import {
  formatDatePartsInZone,
  formatTimeInZone,
  zonedTime,
} from "./timeZone";
import {
  HijriCalendar,
  defaultHijriCalendar,
  hijriMonthSpan,
  nextDay,
} from "./hijri";
import { AppSettings } from "./settings";
import {
  installPinnedClock,
  onClockChange,
  pinnedAt,
} from "./clock";
import { WidgetPayload, setWidgetPreviewAttacher } from "./widgetPayload";

/**
 * The debug menu's day preview (MEL-420).
 *
 * The same pin the Preview a day screen sets, and that
 * `belfastsalah://debug/at` sets. While it is on, every screen and the
 * widget payload read it instead of the real clock. Release builds compile
 * this module out.
 */

/** The link a bot opens. No `t` clears the pin. */
export const DEBUG_AT_URL = "belfastsalah://debug/at";

const STORAGE_KEY = "debugDayPreview";

export type DebugAtLink =
  | { kind: "pin"; at: number; location: PrayerLocation | null }
  | { kind: "clear"; location: PrayerLocation | null };

export type DebugPreset = {
  id: string;
  label: string;
  /** Epoch milliseconds. */
  at: number;
};

let pinnedMs: number | null = null;

/** The line on screen while a moment is pinned: "Previewing Mon 8 Mar 2027 18:30". */
export function previewMarkerLabel(at: number, timeZone: string): string {
  const parts = formatDatePartsInZone(new Date(at), timeZone);
  const time = formatTimeInZone(new Date(at), timeZone);
  return `Previewing ${parts.weekday} ${parts.date} ${parts.year} ${time}`;
}

/**
 * `t` as an instant. A wall time such as 2027-03-08T18:30 is read in
 * `timeZone`. A time with Z or an offset is that instant.
 */
export function parseWallClock(text: string, timeZone: string): number | null {
  const trimmed = text.trim();
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? null : parsed;
  }
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (match == null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] == null ? 0 : Number(match[6]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  return (
    zonedTime(year, month, day, hour * 60 + minute, timeZone).getTime() +
    second * 1000
  );
}

function locationParam(value: string | null): PrayerLocation | null {
  if (value == null) return null;
  const needle = value.trim().toLowerCase();
  return (
    (Object.values(PrayerLocation) as Array<string>).find(
      (item) => item === needle
    ) as PrayerLocation | undefined
  ) ?? null;
}

/**
 * `belfastsalah://debug/at?t=2027-03-08T18:30&loc=london`.
 *
 * Null when it is not this link, or `t` is present and not a time: a bad
 * link must not clear a pin. No `t`, or an empty one, clears. `loc` is the
 * place; an unknown one is ignored. A wall time with no zone is read in the
 * link's place, or in `fallback` when the link names none.
 */
export function parseDebugAtUrl(
  raw: string,
  fallback: PrayerLocation | null
): DebugAtLink | null {
  // The whole link, so a release bundle that drops this module no longer
  // contains the path, and a debug bundle still does.
  if (!raw.startsWith(DEBUG_AT_URL)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const path = url.pathname.replace(/\/$/, "");
  if (url.hostname !== "debug" || path !== "/at") return null;
  const location = locationParam(url.searchParams.get("loc"));
  const zone = timetableZoneFor(location ?? fallback);
  if (!url.searchParams.has("t") || url.searchParams.get("t")!.trim() === "") {
    return { kind: "clear", location };
  }
  const at = parseWallClock(url.searchParams.get("t")!, zone);
  if (at == null) return null;
  return { kind: "pin", at, location };
}

/**
 * One minute after Maghrib on the Gregorian day whose midday is that Hijri
 * date, in the place's own calendar. Null when the month cannot be placed.
 */
async function justAfterMaghrib(
  location: PrayerLocation,
  asrMethod: AsrMethod,
  calendar: HijriCalendar,
  year: number,
  month: number,
  day: number
): Promise<number | null> {
  const span = hijriMonthSpan(year, month, calendar, 0);
  if (span == null || day > span.days) return null;
  const gregorian = nextDay(span.start, day - 1);
  const zone = timetableZoneFor(location);
  const midday = zonedTime(
    gregorian.year,
    gregorian.month,
    gregorian.day,
    12 * 60,
    zone
  );
  const times = await createPrayerTimes(location, asrMethod).getDay(midday);
  return times[Prayer.Maghrib].time.getTime() + 60_000;
}

/**
 * The moments worth opening the app on while Ramadan and Eid are the work
 * in hand. Counted in the place's own calendar, for the place's Maghrib.
 */
export async function debugPresets(
  location: PrayerLocation,
  asrMethod: AsrMethod
): Promise<Array<DebugPreset>> {
  const calendar = defaultHijriCalendar(location);
  const specs = [
    {
      id: "ramadan-29",
      label: "29 Ramadan 1448, just after Maghrib",
      year: 1448,
      month: 9,
      day: 29,
    },
    {
      id: "eid-adha-eve",
      label: "Eve of Eid al-Adha 1448",
      year: 1448,
      month: 12,
      day: 9,
    },
  ];
  const presets: Array<DebugPreset> = [];
  for (const spec of specs) {
    const at = await justAfterMaghrib(
      location,
      asrMethod,
      calendar,
      spec.year,
      spec.month,
      spec.day
    );
    if (at != null) presets.push({ id: spec.id, label: spec.label, at });
  }
  return presets;
}

export function usePinnedAt(): number | null {
  return useSyncExternalStore(
    (listener) => onClockChange(listener),
    () => pinnedAt(),
    () => null
  );
}

/** Pins the clock, or clears it. Remembered on the device. */
export async function pinDebugMoment(at: number | null): Promise<void> {
  pinnedMs = at;
  installPinnedClock(at == null ? null : () => pinnedMs);
  if (at == null) {
    await Preferences.remove({ key: STORAGE_KEY }).catch(() => {});
  } else {
    await Preferences.set({ key: STORAGE_KEY, value: String(at) }).catch(
      () => {}
    );
  }
}

/** So a payload written while pinned carries the moment the widgets draw at. */
export function attachWidgetPreview(): void {
  setWidgetPreviewAttacher((payload: WidgetPayload) => {
    const at = pinnedAt();
    return at == null ? payload : { ...payload, previewAt: at };
  });
}

type PreviewHooks = {
  getSettings: () => AppSettings | null;
  setLocation: (location: PrayerLocation) => Promise<void>;
  onChange: () => void;
};

async function applyLink(
  raw: string,
  api: { current: PreviewHooks }
): Promise<void> {
  const parsed = parseDebugAtUrl(
    raw,
    api.current.getSettings()?.location ?? null
  );
  if (parsed == null) return;
  if (parsed.kind === "clear") await pinDebugMoment(null);
  else await pinDebugMoment(parsed.at);
  if (parsed.location != null) await api.current.setLocation(parsed.location);
}

let generation = 0;

/**
 * Restores a pin, and listens for the debug link. Call once from the debug
 * build. The returned function stops listening.
 */
export function startDebugDayPreview(api: {
  current: PreviewHooks;
}): () => void {
  const mine = ++generation;
  attachWidgetPreview();
  let linkApplied = false;

  const stopClock = onClockChange(() => {
    if (generation === mine) api.current.onChange();
  });

  void Preferences.get({ key: STORAGE_KEY })
    .then(({ value }) => {
      if (generation !== mine || linkApplied) return;
      const ms = value == null ? NaN : Number(value);
      if (Number.isFinite(ms)) {
        pinnedMs = ms;
        installPinnedClock(() => pinnedMs);
      }
    })
    .catch(() => {});

  const pending =
    typeof CapacitorApp.addListener === "function"
      ? CapacitorApp.addListener("appUrlOpen", (event) => {
          if (generation !== mine) return;
          linkApplied = true;
          void applyLink(event.url, api);
        })
      : Promise.resolve({ remove: () => Promise.resolve() });

  // A test's stand-in for the plugin has no launch URL. Missing it must not
  // take the screen down.
  const getLaunchUrl = CapacitorApp.getLaunchUrl;
  if (typeof getLaunchUrl === "function") {
    void Promise.resolve()
      .then(() => getLaunchUrl())
      .then((launch) => {
        if (generation !== mine || launch?.url == null) return;
        linkApplied = true;
        return applyLink(launch.url, api);
      })
      .catch(() => {});
  }

  return () => {
    if (generation === mine) generation += 1;
    stopClock();
    void pending.then((handle) => handle.remove()).catch(() => {});
  };
}
