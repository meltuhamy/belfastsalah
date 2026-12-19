import { useContext, useEffect, useState } from "react";
import { AppContext } from "../State";
import { useSettings } from "./useSettings";
import { timetableZoneFor } from "./PrayerTimeData";
import { Prayer, createPrayerTimes } from "./PrayerTimes";
import { getZonedDateParts, zonedTime, ZonedDateParts } from "./timeZone";
import { hijriCalendarFor } from "./hijri";
import {
  AnnouncementCard,
  MaghribLookup,
  announcementCard,
  announcementDays,
  announcementsFor,
  answerBoundary,
  clearBoundary,
  dismissGreeting,
  overridesFor,
} from "./announcements";

const DAY_MS = 86_400_000;

function dayNumber(day: ZonedDateParts): number {
  return Math.round(Date.UTC(day.year, day.month - 1, day.day) / DAY_MS);
}

/**
 * The announcement card for the place at the clock the app is showing,
 * which is the debug day preview's pin while that is on.
 */
export function useAnnouncement(): {
  card: AnnouncementCard | null;
  answer: (monthKey: string, delta: number) => void;
  undo: (monthKey: string) => void;
  dismiss: (id: string) => void;
} {
  const { state } = useContext(AppContext);
  const [settings, setSettings] = useSettings();
  const location = settings?.location ?? null;
  const zone = timetableZoneFor(location);
  const today = getZonedDateParts(state.tick, zone);
  const todayKey = `${today.year}-${today.month}-${today.day}`;
  const asr = settings?.asrMethod;
  const method = settings?.method ?? "official";
  const calendar = settings == null ? null : hijriCalendarFor(settings);
  const adjustment = settings?.hijriAdjustment ?? 0;
  const overridesKey = settings == null ? "" : JSON.stringify(overridesFor(settings));
  const [lookup, setLookup] = useState<MaghribLookup>(() => () => null);

  useEffect(() => {
    if (location == null || asr == null || calendar == null || settings == null) {
      setLookup(() => () => null);
      return;
    }
    let live = true;
    const wanted = announcementDays(
      state.tick,
      zone,
      calendar,
      adjustment,
      overridesFor(settings)
    ).filter((day) => Math.abs(dayNumber(day) - dayNumber(today)) <= 4);
    const times = createPrayerTimes(location, asr, method);
    void (async () => {
      const map = new Map<string, Date>();
      for (const day of wanted) {
        const midday = zonedTime(day.year, day.month, day.day, 12 * 60, zone);
        const row = await times.getDay(midday).catch(() => null);
        const at = row?.[Prayer.Maghrib]?.time;
        if (at != null) map.set(`${day.year}-${day.month}-${day.day}`, at);
      }
      if (!live) return;
      setLookup(
        () => (day: ZonedDateParts) =>
          map.get(`${day.year}-${day.month}-${day.day}`) ?? null
      );
    })();
    return () => {
      live = false;
    };
    // The day, the place and the answers. Not the once-a-second tick: the
    // Maghrib times of these days do not change during one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, asr, method, calendar, adjustment, todayKey, overridesKey, zone]);

  const card =
    settings == null || location == null || calendar == null
      ? null
      : announcementCard({
          now: state.tick,
          location,
          timeZone: zone,
          calendar,
          adjustment,
          stored: announcementsFor(settings),
          maghribOn: lookup,
        });

  const save = (next: NonNullable<typeof settings>) => {
    setSettings(next, { quiet: true });
  };

  return {
    card,
    answer: (monthKey, delta) => {
      if (settings != null) save(answerBoundary(settings, monthKey, delta));
    },
    undo: (monthKey) => {
      if (settings != null) save(clearBoundary(settings, monthKey));
    },
    dismiss: (id) => {
      if (settings != null) save(dismissGreeting(settings, id));
    },
  };
}
