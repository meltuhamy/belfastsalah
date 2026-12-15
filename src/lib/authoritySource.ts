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
  return `Times as the ${authority?.name ?? place.authority} gives them for ${place.name}.`;
}
