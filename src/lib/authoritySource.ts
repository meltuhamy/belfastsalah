import { AUTHORITIES, isPointPlace } from "prayer-places";
import { authorityPlace } from "./PrayerTimeData";

/**
 * Whose times an authority's place shows, for the settings screen: "Times as
 * the Umm al-Qura calendar (Saudi Arabia) gives them for Jeddah." Null for
 * the three timetables, which say so themselves.
 */
export function authoritySourceNote(location: string | null): string | null {
  const place = authorityPlace(location);
  if (!place) return null;
  const authority = AUTHORITIES[place.authority];
  // Beyond 100 km of any place, the authority's method at the phone's own point.
  if (isPointPlace(place))
    return `Times calculated at your location in ${place.name} with the ${authority.name} method.`;
  // The UK's cities have no authority: their times are a method's (MEL-429).
  if (isMethodOnly(place.authority)) return `Times calculated for ${place.name} with the ${authority.name} method.`;
  return `Times as the ${authority?.name ?? place.authority} gives them for ${place.name}.`;
}

/**
 * Places whose times are always a calculation method's, with no published table shipped: the UK's cities,
 * Pakistan's towns beyond Jamia Banuri's places, mainland India's towns, Nigeria, Ethiopia, Sudan, Iraq,
 * Niger, Afghanistan, China, Syria, Tanzania, Mali, Senegal, Russia, Tatarstan, Dagestan, Somalia, Burkina Faso,
 * Côte d'Ivoire, Guinea, Libya, Azerbaijan, Tajikistan, Kyrgyzstan, Chad, the Philippines, Sierra Leone, Mauritania, the Gambia, Turkmenistan, the United States, France (Lyon's shared timetable included), Italy, every other country's fallback (`world-<cc>`) and Yemen (whose six cities each have a method fitted to the ministry's table, not the table itself).
 */
export function isMethodOnly(authority: string): boolean {
  return authority === "uk" || authority === "pakistan" || authority === "india" || authority === "nigeria" || authority === "ethiopia" || authority === "sudan" || authority === "iraq" || authority === "yemen" || authority === "niger" || authority === "afghanistan" || authority === "china" || authority === "syria" || authority === "tanzania" || authority === "mali" || authority === "senegal" || authority === "russia" || authority === "tatarstan" || authority === "dagestan" || authority === "somalia" || authority === "burkinafaso" || authority === "cotedivoire" || authority === "guinea" || authority === "libya" || authority === "azerbaijan" || authority === "tajikistan" || authority === "kyrgyzstan" || authority === "chad" || authority === "philippines" || authority === "sierraleone" || authority === "mauritania" || authority === "gambia" || authority === "turkmenistan" || authority === "france" || authority === "lyon" || authority === "unitedstates" || authority === "italy" || authority === "palestine" || authority.startsWith("world-");
}

/**
 * Whether a place's times are calculated, not published: a method-only place, or a point where no place is
 * within 100 km (prayer-places' point places: Iran beyond its provincial capitals, Kazakhstan's steppe).
 */
export function isCalculatedPlace(place: { authority: string; key: string }): boolean {
  return isMethodOnly(place.authority) || isPointPlace(place);
}

/** The method a calculated place's times are, so the method screen does not list it twice. */
const SAME_AS_METHOD: Record<string, "moonsighting" | "karachi" | "mwl" | "isna" | "tehran"> = {
  uk: "moonsighting",
  pakistan: "karachi",
  india: "karachi",
  nigeria: "mwl",
  ethiopia: "mwl",
  unitedstates: "isna",
  tehran: "tehran",
};

export function sameAsMethod(place: { authority: string; key: string } | null): string | null {
  return place && isCalculatedPlace(place) ? (SAME_AS_METHOD[place.authority] ?? null) : null;
}
