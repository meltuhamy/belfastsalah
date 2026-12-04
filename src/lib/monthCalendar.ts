import { useSyncExternalStore } from "react";
import { Preferences } from "@capacitor/preferences";
import { MonthCalendarMode } from "./monthView";

/**
 * Which calendar the month screen shows (MEL-397): its Gregorian / Hijri
 * toggle, remembered for that screen alone.
 *
 * It used to be the app's "Show dates" setting, so choosing Hijri there put
 * Hijri first on Home too. Now it is its own Preferences key, like debug
 * mode, and changes nothing else. Until it is first chosen the screen opens
 * on the calendar "Show dates" puts first.
 */

const KEY = "monthCalendar";

let chosen: MonthCalendarMode | null = null;
const listeners = new Set<() => void>();

function set(value: MonthCalendarMode | null) {
  if (value === chosen) return;
  chosen = value;
  listeners.forEach((listener) => listener());
}

function parse(value: string | null): MonthCalendarMode | null {
  return value === "hijri" || value === "gregorian" ? value : null;
}

// Read once at start-up; until it arrives, nothing has been chosen.
void Preferences.get({ key: KEY })
  .then(({ value }) => {
    // A choice made before the read came back is the newer one.
    if (chosen == null) set(parse(value));
  })
  .catch(() => {});

export async function setMonthCalendar(
  value: MonthCalendarMode
): Promise<void> {
  set(value);
  await Preferences.set({ key: KEY, value });
}

/** The month screen's own choice, or null if it has never been made. */
export function useMonthCalendar(): MonthCalendarMode | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => chosen,
    () => null
  );
}
