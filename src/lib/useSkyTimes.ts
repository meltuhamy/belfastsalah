import { useEffect, useState } from "react";
import { useSettings } from "./useSettings";
import { createPrayerTimes, Prayer, PrayerDayTimes } from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import { shiftZonedDay } from "./timeZone";
import { SkyTimes, skyTimesFor } from "./realSky";

/**
 * The times Sea is fitted to (realSky.ts): today's, and the Isha before
 * and the Fajr after from the neighbouring days, fetched whenever today
 * changes. Null until they are on hand for this place.
 *
 * When only the day changes, the last day's times stand until the new ones
 * arrive: they run to the Fajr after, so they still cover the minutes after
 * midnight, and returning null there unmounted Sea's sky (PrayerDayCard) -
 * a new WebGL context and the card blinking to its night floor as it faded
 * back in, every midnight.
 */
export function useSkyTimes(today: PrayerDayTimes | null): SkyTimes | null {
  const [settings] = useSettings();
  const location = settings?.location ?? null;
  const asrMethod = settings?.asrMethod ?? null;
  const method = settings?.method ?? "official";
  const [times, setTimes] = useState<{ key: string; place: string; times: SkyTimes } | null>(null);
  const dayKey = today?.[Prayer.Duhr].time.getTime() ?? 0;
  const place = `${location}-${asrMethod}-${method}`;
  const key = `${dayKey}-${place}`;

  useEffect(() => {
    if (today == null || location === null || asrMethod === null) return;
    let cancelled = false;
    const prayerTimes = createPrayerTimes(location, asrMethod, method);
    const zone = timetableZoneFor(location);
    const midday = today[Prayer.Duhr].time;
    Promise.all([
      prayerTimes.getDay(shiftZonedDay(midday, zone, -1)),
      prayerTimes.getDay(shiftZonedDay(midday, zone, 1)),
    ]).then(([yesterday, tomorrow]) => {
      if (!cancelled) setTimes({ key, place, times: skyTimesFor(yesterday, today, tomorrow) });
    });
    return () => {
      cancelled = true;
    };
    // `key` is made of these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (today == null) return null;
  return times?.place === place ? times.times : null;
}
