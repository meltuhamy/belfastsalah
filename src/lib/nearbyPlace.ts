import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import {
  BORDER_KM,
  countriesIn,
  distanceKm as kmBetween,
  findNearest,
  insideM25,
  pointPlaceAt,
  type IndexedPlace,
} from "prayer-places";
import { activeFakeLocation } from "./debugLocation";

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
// whose timetable it is. London's and Belfast's cover the city around them,
// where prayer-places' calculated UK cities are left out (its tools/uk.ts):
// London's is everywhere inside the M25, the area London Salah Times says it
// is for, and Belfast's 10 km around its point. Outer London is London's, not
// the nearest small town's.
const TIMETABLE_PLACES: Array<
  IndexedPlace & {
    covers: (point: { latitude: number; longitude: number }) => boolean;
  }
> = [
  {
    id: "london",
    authority: "london",
    key: "london",
    name: "London",
    country: "GB",
    timeZone: "Europe/London",
    latitude: 51.5073,
    longitude: -0.12755,
    covers: insideM25,
  },
  {
    id: "belfast",
    authority: "belfast",
    key: "belfast",
    name: "Belfast",
    country: "GB",
    timeZone: "Europe/London",
    latitude: 54.5973,
    longitude: -5.9301,
    covers: (point) =>
      kmBetween(point, { latitude: 54.5973, longitude: -5.9301 }) <= 10,
  },
];
const SAME_AS_TIMETABLE: Record<string, string> = {
  "diyanet:9541": "istanbul",
};

/** The phone's own time zone, which says which country it is in near a border. */
function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/**
 * The nearest place to a point that has its own times: a timetable or an
 * authority's place (prayer-places). Near a border, a place in the phone's own
 * country (by its time zone) wins over a nearer one across it, within
 * prayer-places' BORDER_KM: Woodlands is Singapore's, not Johor Bahru's.
 * Null: no time zone, the nearest of all.
 */
export function nearestPlaceTo(
  latitude: number,
  longitude: number,
  timeZone: string | null = deviceTimeZone() ?? null
): NearbyResult {
  const point = { latitude, longitude };
  let nearest = findNearest(point, {
    maxKm: Infinity,
    timeZone: timeZone ?? undefined,
  });
  // A place the border rule chose is only beaten by a timetable in the same country.
  const own = timeZone ? countriesIn(timeZone) : new Set<string>();
  const chosenAtBorder = !!nearest && own.has(nearest.country);
  for (const { covers, ...place } of TIMETABLE_PLACES) {
    const km = kmBetween(point, place);
    if (covers(point)) return { kind: "found", place, distanceKm: km };
    if (chosenAtBorder && !own.has(place.country)) continue;
    if (!nearest || km < nearest.distanceKm)
      nearest = { ...place, distanceKm: km };
  }
  if (nearest && SAME_AS_TIMETABLE[nearest.id]) {
    nearest = { ...nearest, id: SAME_AS_TIMETABLE[nearest.id] };
  }
  const here = pointPlaceAt(point, timeZone ?? undefined);
  // A place on a clock the phone's country doesn't keep (Jerusalem's, on Jordan's in the Jordanian ministry's
  // table) only stands for its own town: beyond BORDER_KM of it, Hebron and Gaza are calculated at the phone's point.
  const otherClock =
    !!here &&
    !!nearest &&
    "timeZone" in nearest &&
    pointPlaceAt(nearest, nearest.timeZone)?.country !== here.country;
  // A country not looked at yet (a world- row) never beats a place on the phone's own clock: Serbia's row spans
  // Kosovo, which shares its clock, and Prishtina keeps the Islamic Community of Kosovo's Takvim.
  const onlyFallback =
    !!here &&
    !!nearest &&
    here.authority.startsWith("world-") &&
    "timeZone" in nearest &&
    nearest.timeZone === timeZone;
  if (
    nearest &&
    nearest.distanceKm <= (otherClock ? BORDER_KM : NEARBY_KM) &&
    (!here || nearest.country === here.country || onlyFallback)
  ) {
    const { distanceKm, ...place } = nearest;
    return { kind: "found", place, distanceKm };
  }
  // Beyond 100 km of any place (or where the only place within 100 km is across a border) -
  // all of Nigeria, Ethiopia and Sudan, Iran beyond its provincial capitals, Kazakhstan's steppe -
  // the authority's method at the phone's own point.
  if (here) return { kind: "found", place: here, distanceKm: 0 };
  if (!nearest) return { kind: "none", nearest: null, distanceKm: null };
  const { distanceKm, ...place } = nearest;
  return { kind: "none", nearest: place, distanceKm };
}

// One lookup at a time: following the phone on launch and the Places screen can both ask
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
        if (result.kind === "found" || result.kind === "none")
          lastFound = { result, at: Date.now() };
        else if (
          result.kind === "unavailable" &&
          lastFound &&
          Date.now() - lastFound.at < RECENT_MS
        ) {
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
  if (fake) return nearestPlaceTo(fake.latitude, fake.longitude);
  try {
    // The web asks when the position is read; only the apps have a separate permission step.
    if (Capacitor.isNativePlatform()) {
      let state = (await Geolocation.checkPermissions()).coarseLocation;
      if (state !== "granted") {
        state = (
          await Geolocation.requestPermissions({
            permissions: ["coarseLocation"],
          })
        ).coarseLocation;
      }
      if (state !== "granted") return { kind: "denied" };
    }
    const { coords } = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      timeout: 15_000,
      maximumAge: 10 * 60_000,
    });
    return nearestPlaceTo(coords.latitude, coords.longitude);
  } catch (error) {
    // The browser's PERMISSION_DENIED, or the plugins' "denied" messages.
    const code = (error as { code?: unknown })?.code;
    const message = String((error as { message?: unknown })?.message ?? error);
    if (code === 1 || /denied|permission/i.test(message))
      return { kind: "denied" };
    return { kind: "unavailable" };
  }
}
