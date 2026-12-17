import { AsrMethod, PrayerLocation } from "./PrayerTimes";
import { MethodId, methodName } from "./calculationMethods";
import { authorityPlace, locationName } from "./PrayerTimeData";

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
  return asrMethod === AsrMethod.Hanafi ? "Hanafi Asr" : "Standard Asr";
}

/** The method's name, and whether it is the place's official one. */
export function methodLabel(location: PrayerLocation, method: MethodId | undefined) {
  return { name: methodName(method, location), official: (method ?? "official") === "official" };
}

export { placeName } from "./places";
