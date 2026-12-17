import { AppSettings, SavedPlace } from "./settings";
import { PrayerLocation, authorityPlace, locationName } from "./PrayerTimeData";
import supportsHanafiAsr, { AsrMethod } from "./PrayerTimes";

/**
 * The places the reader looks at besides their own (MEL-429): the month
 * view's chips, and the Places screen.
 */

/** A place's short name, as a chip shows it: "Jeddah", "London". */
export function placeName(location: PrayerLocation): string {
  return authorityPlace(location)?.name ?? locationName(location);
}

export type PlaceChoice = {
  location: PrayerLocation;
  asrMethod: AsrMethod;
  // The reader's own place: the one their reminders and widgets use.
  own: boolean;
};

/**
 * What the month view offers, in order: the reader's own place first, then
 * the places they added, each once.
 */
export function placeChoices(settings: AppSettings): Array<PlaceChoice> {
  const choices: Array<PlaceChoice> = [];
  if (settings.location != null) {
    choices.push({ location: settings.location, asrMethod: settings.asrMethod, own: true });
  }
  for (const place of settings.places ?? []) {
    if (choices.some((choice) => choice.location === place.location)) continue;
    choices.push({ ...place, asrMethod: asrFor(place), own: false });
  }
  return choices;
}

/** Hanafi only where the timetable prints it; Standard everywhere else. */
function asrFor(place: SavedPlace): AsrMethod {
  return supportsHanafiAsr(place.location) ? place.asrMethod : AsrMethod.Shafi;
}

/**
 * The settings as they read for `location`: its times, Asr, Hijri
 * calendar and clock, with everything else the reader's own. For showing another
 * place without saving anything.
 */
export function settingsAt(settings: AppSettings, choice: PlaceChoice): AppSettings {
  if (choice.own) return settings;
  return {
    ...settings,
    location: choice.location,
    asrMethod: choice.asrMethod,
    // In its own clock, as its timetable prints it: someone looking at
    // Jeddah's month wants Jeddah's times, whatever their own clock says.
    showTimesInDeviceZone: false,
  };
}
