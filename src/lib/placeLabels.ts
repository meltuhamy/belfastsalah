import { AsrMethod, PrayerLocation, asrAdjusted, defaultAsr } from "./PrayerTimes";
import { MethodId, methodName } from "./calculationMethods";
import { authorityPlace, locationName } from "./PrayerTimeData";
import { isCalculatedPlace } from "./authoritySource";

/** A place's name and region, as a list shows it: "Jeddah, Makkah". */
const TIMETABLE_REGIONS: Record<string, string> = {
  london: "England",
  belfast: "Northern Ireland",
};

export function placeLabel(location: PrayerLocation): string {
  const place = authorityPlace(location);
  if (!place) {
    const region = TIMETABLE_REGIONS[location];
    return region ? `${locationName(location)}, ${region}` : locationName(location);
  }
  return place.region && place.region !== place.name ? `${place.name}, ${place.region}` : place.name;
}

export function asrLabel(asrMethod: AsrMethod): string {
  return asrMethod === AsrMethod.Later ? "Later Asr" : "Earlier Asr";
}

/**
 * The Asr as a place's rows show it (MEL-429), or null to show none. Official
 * times say nothing while the Asr is the one they start with; any other is
 * named, and called adjusted where it is worked out from the printed one.
 * A calculation method always names its Asr.
 */
export function asrShown(location: PrayerLocation, method: MethodId | undefined, asrMethod: AsrMethod): string | null {
  if ((method ?? "official") !== "official") return asrLabel(asrMethod);
  if (asrMethod === defaultAsr(location)) return null;
  return asrAdjusted(location, method, asrMethod) ? `${asrLabel(asrMethod)}, adjusted` : asrLabel(asrMethod);
}

/** The method's name, and whether it is the place's official one. */
export function methodLabel(location: PrayerLocation, method: MethodId | undefined) {
  return { name: methodName(method, location), official: (method ?? "official") === "official" };
}

/**
 * The badge on a place's own times: "Official", or "Calculated" where no
 * authority or timetable stands behind them, only a method (the UK's cities).
 */
export function officialBadge(location: PrayerLocation): string {
  const place = authorityPlace(location);
  return place && isCalculatedPlace(place) ? "Calculated" : "Official";
}

export { placeName } from "./places";
