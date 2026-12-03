import { useSyncExternalStore } from "react";
import { Preferences } from "@capacitor/preferences";
import type { MonthCalendarMode } from "./monthView";

/**
 * Which calendar the month screen shows, Gregorian or Hijri (MEL-392).
 *
 * The screen remembers it, but it is not a setting: nothing else in the app
 * changes with it, so it is kept in its own Preferences key rather than in
 * AppSettings, which is what settings migrate and sync.
 */

const KEY = "monthCalendar";

let mode: MonthCalendarMode = "gregorian";
const listeners = new Set<() => void>();

function set(value: MonthCalendarMode) {
  if (value === mode) return;
  mode = value;
  listeners.forEach((listener) => listener());
}

// Read once at start-up; until it arrives, Gregorian, which is the default.
void Preferences.get({ key: KEY })
  .then(({ value }) => set(value === "hijri" ? "hijri" : "gregorian"))
  .catch(() => {});

export async function setMonthCalendar(value: MonthCalendarMode): Promise<void> {
  set(value);
  await Preferences.set({ key: KEY, value });
}

export function useMonthCalendar(): [
  MonthCalendarMode,
  (value: MonthCalendarMode) => void
] {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => mode,
    () => "gregorian" as MonthCalendarMode
  );
  return [current, setMonthCalendar];
}
