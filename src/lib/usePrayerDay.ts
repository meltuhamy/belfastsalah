import { AppContext } from "../State";
import { useContext, useEffect } from "react";
import { useSettings } from "./useSettings";
import { getZonedDateParts } from "./timeZone";
import { timetableZoneFor } from "./PrayerTimeData";
import {
  PrayerLocation,
  AsrMethod,
  PrayerTimes,
  createPrayerTimes
} from "./PrayerTimes";

export function usePrayerDay() {
  const { state, dispatch } = useContext(AppContext);
  const [settings] = useSettings();

  let location: PrayerLocation | null = null;
  let asrMethod: AsrMethod | null = null;

  if (settings) {
    location = settings.location;
    asrMethod = settings.asrMethod;
  }

  const method = settings?.method ?? "official";
  let times: PrayerTimes | null = null;
  if (location !== null && asrMethod !== null) {
    times = createPrayerTimes(location, asrMethod, method);
  }

  // A new day starts at midnight in the timetable's zone. The year and
  // month too: a pinned day in another month can share the day number.
  const zoned = getZonedDateParts(state.tick, timetableZoneFor(location));
  const tickDate = `${zoned.year}-${zoned.month}-${zoned.day}`;

  useEffect(() => {
    if (times === null) return;
    // A slower fetch for the day we just left must not overwrite this one.
    // That happens when the debug preview jumps the clock.
    let cancelled = false;
    times.getDay(state.tick).then((dayTimes) => {
      if (!cancelled) dispatch({ type: "setTodayTimes", payload: dayTimes });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tickDate, location, asrMethod, method]);

  const nextPrayer = state.currentTimes.next;
  const hasPassedNextPrayer =
    nextPrayer !== null && nextPrayer.time.getTime() <= state.tick.getTime();

  useEffect(() => {
    if (times === null) return;
    let cancelled = false;
    times.getNext(state.tick).then((next) => {
      if (!cancelled) dispatch({ type: "setNextPrayer", payload: next });
    });
    times.getPrev(state.tick).then((prev) => {
      if (!cancelled) dispatch({ type: "setPrevPrayer", payload: prev });
    });
    return () => {
      cancelled = true;
    };
    // Again when the day changes, and whenever the next prayer is passed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasPassedNextPrayer, tickDate, location, asrMethod, method]);

  return [state.currentTimes];
}
