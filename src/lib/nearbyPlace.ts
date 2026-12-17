import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { distanceKm as kmBetween, findNearest, placeById, type IndexedPlace } from "prayer-places";
import { activeFakeLocation } from "./debugLocation";
import { diyanetKeyAt, inTurkeyBox } from "./turkeyDistricts";

/** How far a place may be and still be the reader's: its authority's times are for its own area. */
export const NEARBY_KM = 100;

export type NearbyResult =
  | { kind: "found"; place: IndexedPlace; distanceKm: number }
  /** Nothing within NEARBY_KM; the nearest there is, to say how far it is. */
  | { kind: "none"; nearest: IndexedPlace | null; distanceKm: number | null }
  | { kind: "denied" }
  | { kind: "unavailable" };

// The three timetables, which prayer-places does not list: London and
// Belfast at their timetables' points, and Istanbul, Diyanet's place 9541,
// whose timetable it is.
const TIMETABLE_PLACES: Array<IndexedPlace> = [
  { id: "london", authority: "london", key: "london", name: "London", country: "GB", timeZone: "Europe/London", latitude: 51.5073, longitude: -0.12755 },
  { id: "belfast", authority: "belfast", key: "belfast", name: "Belfast", country: "GB", timeZone: "Europe/London", latitude: 54.5973, longitude: -5.9301 },
];
const SAME_AS_TIMETABLE: Record<string, string> = { "diyanet:9541": "istanbul" };

/** The nearest place to a point that has its own times: a timetable or an authority's place (prayer-places). */
export function nearestPlaceTo(latitude: number, longitude: number): NearbyResult {
  const point = { latitude, longitude };
  let nearest = findNearest(point, { maxKm: Infinity });
  for (const place of TIMETABLE_PLACES) {
    const km = kmBetween(point, place);
    if (!nearest || km < nearest.distanceKm) nearest = { ...place, distanceKm: km };
  }
  if (nearest && SAME_AS_TIMETABLE[nearest.id]) {
    nearest = { ...nearest, id: SAME_AS_TIMETABLE[nearest.id] };
  }
  if (nearest && nearest.distanceKm <= NEARBY_KM) {
    const { distanceKm, ...place } = nearest;
    return { kind: "found", place, distanceKm };
  }
  if (!nearest) return { kind: "none", nearest: null, distanceKm: null };
  const { distanceKm, ...place } = nearest;
  return { kind: "none", nearest: place, distanceKm };
}

/**
 * The place whose times apply at a point: in Turkey, the Diyanet place of
 * the district it is in (turkeyDistricts.ts); elsewhere, the nearest place.
 */
export async function placeAt(latitude: number, longitude: number): Promise<NearbyResult> {
  if (inTurkeyBox(latitude, longitude)) {
    const key = await diyanetKeyAt(latitude, longitude);
    const found = key ? placeById(`diyanet:${key}`) : undefined;
    if (found) {
      const place = SAME_AS_TIMETABLE[found.id] ? { ...found, id: SAME_AS_TIMETABLE[found.id] } : found;
      return { kind: "found", place, distanceKm: kmBetween({ latitude, longitude }, found) };
    }
  }
  return nearestPlaceTo(latitude, longitude);
}

// One lookup at a time: the move prompt and the Places screen can both ask
// at once, and two position requests on Android can leave one waiting until
// it times out. The second asker shares the first one's answer.
let inFlight: Promise<NearbyResult> | null = null;
// The last place found, and when: a lookup that times out soon after one that
// worked gives that instead of "couldn't find your location".
let lastFound: { result: NearbyResult; at: number } | null = null;
const RECENT_MS = 15 * 60_000;

export function locateNearestPlace(): Promise<NearbyResult> {
  if (!inFlight) {
    inFlight = lookUp()
      .then((result) => {
        if (result.kind === "found" || result.kind === "none") lastFound = { result, at: Date.now() };
        else if (result.kind === "unavailable" && lastFound && Date.now() - lastFound.at < RECENT_MS) {
          return lastFound.result;
        }
        return result;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

/**
 * Where the reader is, roughly - a city is all it needs, so the coarse
 * location, which Android and iOS give without the precise point - and the
 * nearest supported place to it.
 */
async function lookUp(): Promise<NearbyResult> {
  // The debug menu's pretend location, without asking for permission.
  const fake = activeFakeLocation();
  if (fake) return placeAt(fake.latitude, fake.longitude);
  try {
    // The web asks when the position is read; only the apps have a separate permission step.
    if (Capacitor.isNativePlatform()) {
      let state = (await Geolocation.checkPermissions()).coarseLocation;
      if (state !== "granted") {
        state = (await Geolocation.requestPermissions({ permissions: ["coarseLocation"] })).coarseLocation;
      }
      if (state !== "granted") return { kind: "denied" };
    }
    const { coords } = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      timeout: 15_000,
      maximumAge: 10 * 60_000,
    });
    return await placeAt(coords.latitude, coords.longitude);
  } catch (error) {
    // The browser's PERMISSION_DENIED, or the plugins' "denied" messages.
    const code = (error as { code?: unknown })?.code;
    const message = String((error as { message?: unknown })?.message ?? error);
    if (code === 1 || /denied|permission/i.test(message)) return { kind: "denied" };
    return { kind: "unavailable" };
  }
}
