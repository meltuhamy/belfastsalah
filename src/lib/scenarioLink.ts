import { AppSettings, getDefaultSettings } from "./settings";
import { PrayerLocation } from "./PrayerTimes";

/**
 * Settings for a browser that has never set the app up, opened from a link
 * that names a place - a web preview's scenario link, such as
 * /settings/debug/day-card?location=istanbul&at=... (scripts/preview). Such
 * a link should open on what it shows, not on the setup screen, so setup is
 * done for it: the defaults, in that place. Null for any other link, which
 * gets setup as usual.
 */
export function setupFromLink(search: string): AppSettings | null {
  const location = new URLSearchParams(search).get("location");
  if (!Object.values(PrayerLocation).includes(location as PrayerLocation)) return null;
  return {
    ...getDefaultSettings(),
    location: location as PrayerLocation,
    // Straight to what the link shows, without the "your clock is not this
    // place's" prompt first.
    timeZoneNoticeSeen: true,
  };
}
