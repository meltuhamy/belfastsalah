import { AUTHORITIES } from "prayer-places";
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
  // The UK's cities have no authority: their times are a method's (MEL-429).
  if (isMethodOnly(place.authority)) return `Times calculated for ${place.name} with the ${authority.name} method.`;
  return `Times as the ${authority?.name ?? place.authority} gives them for ${place.name}.`;
}

/**
 * Places whose official times are a calculation method's, with no authority behind them: the UK's cities,
 * Pakistan's towns beyond Jamia Banuri's places, and mainland India's towns.
 */
export function isMethodOnly(authority: string): boolean {
  return authority === "uk" || authority === "pakistan" || authority === "india";
}
