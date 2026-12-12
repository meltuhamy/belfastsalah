import { useContext } from "react";
import { AppContext } from "../State";
import { useSettings } from "./useSettings";
import { timetableZoneFor } from "./PrayerTimeData";
import { getZonedDateParts, ZonedDateParts } from "./timeZone";
import { Prayer, PrayerDayTimes } from "./PrayerTimes";
import {
  HijriDate,
  hijriCalendarFor,
  hijriDate,
  hijriDay,
  supportsHijri,
} from "./hijri";
import { overridesFor } from "./announcements";

/** A place's Maghrib on the day the times are for, or null until loaded. */
export function maghribOn(times: PrayerDayTimes | null): Date | null {
  return times == null ? null : times[Prayer.Maghrib].time;
}

export type TodayHijri = {
  /** The Gregorian day the Hijri date belongs to. */
  day: ZonedDateParts;
  /** The Hijri date of that day, with the setting's adjustment. */
  date: HijriDate;
};

/**
 * Today's Hijri date, as the designs show it on the Hijri date screen and in
 * the settings row under it (MEL-391).
 *
 * It turns at the place's own Maghrib - the one on the timetable, read from
 * the times already on hand - or at midnight when chosen instead. Null until
 * settings have loaded, and on an engine that cannot count a Hijri date.
 */
export function useTodayHijri(): TodayHijri | null {
  const { state } = useContext(AppContext);
  const [settings] = useSettings();
  if (settings == null || !supportsHijri()) {
    return null;
  }
  // The place's own day, whatever zone the times are shown in: the times on
  // hand are the timetable's today.
  const timeZone = timetableZoneFor(settings.location);
  const today = getZonedDateParts(state.tick, timeZone);
  const day = hijriDay(
    today,
    state.tick,
    timeZone,
    maghribOn(state.currentTimes.today),
    settings.hijriDayStart
  );
  const date = hijriDate(
    day,
    hijriCalendarFor(settings),
    settings.hijriAdjustment,
    overridesFor(settings)
  );
  return date == null ? null : { day, date };
}
