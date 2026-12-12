import { useEffect, useRef, useState } from "react";
import { AsrMethod, PrayerDayTimes, PrayerLocation, PrayerTime, createPrayerTimes } from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import { getZonedDateParts } from "./timeZone";

export type PreviewTimes = { key: string; today: PrayerDayTimes; prev: PrayerTime; next: PrayerTime };

/**
 * The day, last prayer and next one at the preview's moment, from the
 * timetable code the app uses, fetched again whenever the moment leaves the
 * stretch between them or the place changes. Its own, so the app's times are
 * left alone.
 */
export function usePreviewTimes(location: PrayerLocation, asr: AsrMethod, now: number): PreviewTimes | null {
  const [times, setTimes] = useState<PreviewTimes | null>(null);
  const zone = timetableZoneFor(location);
  const { year, month, day } = getZonedDateParts(new Date(now), zone);
  const place = `${location}|${asr}`;
  const stale =
    times == null ||
    !times.key.startsWith(place) ||
    now >= times.next.time.getTime() ||
    now < times.prev.time.getTime();
  const want = `${place}|${year}-${month}-${day}|${stale ? Math.floor(now / 1000) : "ok"}`;
  const latest = useRef(now);
  latest.current = now;

  useEffect(() => {
    let cancelled = false;
    const at = new Date(latest.current);
    const prayerTimes = createPrayerTimes(location, asr);
    Promise.all([prayerTimes.getDay(at), prayerTimes.getPrev(at), prayerTimes.getNext(at)]).then(
      ([today, prev, next]) => {
        if (!cancelled) setTimes({ key: `${place}|${year}-${month}-${day}`, today, prev, next });
      }
    );
    return () => {
      cancelled = true;
    };
    // `want` names what is needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);

  return times != null && times.key.startsWith(place) ? times : null;
}

