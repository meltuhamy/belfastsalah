import { useSyncExternalStore } from "react";
import { Preferences } from "@capacitor/preferences";
import { isDebugModeOn } from "./debugMode";

/**
 * A pretend location for "Nearest to me", set from the debug menu's Places
 * screen (PlacesDebugPage): the whole flow - the search, the alerts, the
 * chosen place's times - can then be tried for Almaty or Casablanca from a
 * desk in London.
 *
 * Only while debug mode is on: turning that off brings the real location back
 * without clearing anything here.
 */

export type FakeLocation = {
  /** What the debug screen calls the point: "Almaty", or "51.5, -0.12". */
  label: string;
  latitude: number;
  longitude: number;
};

const KEY = "debugFakeLocation";

let fake: FakeLocation | null = null;
const listeners = new Set<() => void>();

function set(value: FakeLocation | null) {
  fake = value;
  listeners.forEach((listener) => listener());
}

void Preferences.get({ key: KEY })
  .then(({ value }) => {
    if (value == null) return;
    const parsed = JSON.parse(value) as FakeLocation;
    if (Number.isFinite(parsed?.latitude) && Number.isFinite(parsed?.longitude)) set(parsed);
  })
  .catch(() => {});

/** The pretend location, while debug mode is on; otherwise null. */
export function activeFakeLocation(): FakeLocation | null {
  return isDebugModeOn() ? fake : null;
}

/** Pretend to be at a point, or (null) go back to the real location. */
export async function setFakeLocation(value: FakeLocation | null): Promise<void> {
  set(value);
  if (value) await Preferences.set({ key: KEY, value: JSON.stringify(value) }).catch(() => {});
  else await Preferences.remove({ key: KEY }).catch(() => {});
}

export function useFakeLocation(): FakeLocation | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => fake,
    () => null
  );
}

/**
 * Points to pretend to be at, one or more per authority, and some that
 * should find nothing or sit on a border. Coordinates are the city's, not an
 * authority's place, so the nearest-place search does real work.
 */
export const FAKE_LOCATION_PRESETS: ReadonlyArray<FakeLocation> = [
  { label: "Makkah", latitude: 21.4225, longitude: 39.8262 },
  { label: "Cairo", latitude: 30.0444, longitude: 31.2357 },
  { label: "Casablanca", latitude: 33.5731, longitude: -7.5898 },
  { label: "Algiers", latitude: 36.7538, longitude: 3.0588 },
  { label: "Tunis", latitude: 36.8065, longitude: 10.1815 },
  { label: "Jakarta", latitude: -6.2088, longitude: 106.8456 },
  { label: "Almaty", latitude: 43.2389, longitude: 76.8897 },
  { label: "Astana (far north, long summer twilight)", latitude: 51.1694, longitude: 71.4491 },
  { label: "Bandar Seri Begawan", latitude: 4.9031, longitude: 114.9398 },
  { label: "Doha", latitude: 25.2854, longitude: 51.531 },
  { label: "Kuwait City", latitude: 29.3759, longitude: 47.9774 },
  { label: "Amman", latitude: 31.9539, longitude: 35.9106 },
  { label: "Dubai", latitude: 25.2048, longitude: 55.2708 },
  { label: "Muscat", latitude: 23.588, longitude: 58.3829 },
  { label: "Tehran", latitude: 35.6892, longitude: 51.389 },
  { label: "Karachi", latitude: 24.8607, longitude: 67.0011 },
  { label: "Malé", latitude: 4.1755, longitude: 73.5093 },
  { label: "Tirana", latitude: 41.3275, longitude: 19.8187 },
  { label: "Istanbul", latitude: 41.0082, longitude: 28.9784 },
  { label: "Ankara", latitude: 39.9334, longitude: 32.8597 },
  { label: "Aleppo (border: Turkey's places are nearest)", latitude: 36.2021, longitude: 37.1343 },
  { label: "London (none: a timetable, not a place)", latitude: 51.5074, longitude: -0.1278 },
  { label: "Mid-Atlantic (nothing near)", latitude: 30, longitude: -40 },
];
