import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { findNearest, type IndexedPlace } from "prayer-places";
import { activeFakeLocation } from "./debugLocation";

/** How far a place may be and still be the reader's: its authority's times are for its own area. */
export const NEARBY_KM = 100;

export type NearbyResult =
  | { kind: "found"; place: IndexedPlace; distanceKm: number }
  /** Nothing within NEARBY_KM; the nearest there is, to say how far it is. */
  | { kind: "none"; nearest: IndexedPlace | null; distanceKm: number | null }
  | { kind: "denied" }
  | { kind: "unavailable" };

/** The nearest place to a point that has its own authority's times (prayer-places). */
export function nearestPlaceTo(latitude: number, longitude: number): NearbyResult {
  const nearest = findNearest({ latitude, longitude }, { maxKm: Infinity });
  if (nearest && nearest.distanceKm <= NEARBY_KM) {
    const { distanceKm, ...place } = nearest;
    return { kind: "found", place, distanceKm };
  }
  if (!nearest) return { kind: "none", nearest: null, distanceKm: null };
  const { distanceKm, ...place } = nearest;
  return { kind: "none", nearest: place, distanceKm };
}

/**
 * Where the reader is, roughly - a city is all it needs, so the coarse
 * location, which Android and iOS give without the precise point - and the
 * nearest supported place to it.
 */
export async function locateNearestPlace(): Promise<NearbyResult> {
  // The debug menu's pretend location, without asking for permission.
  const fake = activeFakeLocation();
  if (fake) return nearestPlaceTo(fake.latitude, fake.longitude);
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
      timeout: 20_000,
      maximumAge: 10 * 60_000,
    });
    return nearestPlaceTo(coords.latitude, coords.longitude);
  } catch (error) {
    // The browser's PERMISSION_DENIED, or the plugins' "denied" messages.
    const code = (error as { code?: unknown })?.code;
    const message = String((error as { message?: unknown })?.message ?? error);
    if (code === 1 || /denied|permission/i.test(message)) return { kind: "denied" };
    return { kind: "unavailable" };
  }
}
