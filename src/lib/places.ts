import { AppSettings, SavedPlace } from "./settings";
import { PrayerLocation, authorityPlace, locationName } from "./PrayerTimeData";
import { AsrMethod, defaultAsr } from "./PrayerTimes";
import { MethodId } from "./calculationMethods";

/**
 * The reader's places (MEL-429): home, which is Current location or one of
 * them, the month view's chips, and the Places screen.
 *
 * `location`, `asrMethod` and `method` in the settings are always home's,
 * resolved here, so the rest of the app (reminders, widgets, the home screen)
 * reads them as it always has.
 */

/** A place's short name, as a chip shows it: "Jeddah", "London". */
export function placeName(location: PrayerLocation): string {
  return authorityPlace(location)?.name ?? locationName(location);
}

/**
 * The name Current location goes by: in Turkey the province, "Istanbul",
 * whichever of its districts' times the phone is on, so moving about the
 * city changes the times and not the name. Elsewhere each place is a town
 * already: its own name.
 */
export function followedName(location: PrayerLocation): string {
  const place = authorityPlace(location);
  return place?.authority === "diyanet" && place.region ? place.region : placeName(location);
}

/** Which timetable Current location is on, where that is more than its name: "Çekmeköy, Istanbul". */
export function followedDetail(location: PrayerLocation): string {
  const own = placeName(location);
  const shown = followedName(location);
  return own === shown ? own : `${own}, ${shown}`;
}

/** Home's name as the today card shows it. */
export function homeName(settings: AppSettings): string | null {
  if (settings.location == null) return null;
  return homeOf(settings) === "current" ? followedName(settings.location) : locationName(settings.location);
}

/** What home is. Older settings have none: their location, fixed. */
export function homeOf(settings: AppSettings): "current" | PrayerLocation | null {
  return settings.home ?? settings.location;
}

/**
 * The reader's places, in order. A fixed home is always one of them, also in
 * settings saved before there were places, or by setup.
 */
export function savedPlaces(settings: AppSettings): Array<SavedPlace> {
  const places = (settings.places ?? []).map(withValidAsr);
  const home = homeOf(settings);
  if (home != null && home !== "current" && !places.some((p) => p.location === home)) {
    places.unshift(
      withValidAsr({
        location: home,
        asrMethod: settings.asrMethod,
        method: settings.method ?? "official",
      })
    );
  }
  return places;
}

/** A place with its method filled in. Every place offers both Asrs (MEL-429). */
function withValidAsr(place: SavedPlace): SavedPlace {
  return { location: place.location, method: place.method ?? "official", asrMethod: place.asrMethod };
}

/** The settings a place has: its own if added, else its official times and the Asr they print. */
export function placeSettings(settings: AppSettings, location: PrayerLocation): SavedPlace {
  return (
    savedPlaces(settings).find((p) => p.location === location) ?? {
      location,
      asrMethod: defaultAsr(location),
      method: "official",
    }
  );
}

/**
 * Settings with `location`, `asrMethod` and `method` set to home's, and the
 * places written out whole. Every change to home, the places or where the
 * phone is goes through this.
 */
export function resolveHome(settings: AppSettings): AppSettings {
  const places = savedPlaces(settings);
  const resolved = { ...settings, places };
  const home = homeOf(settings);
  if (home == null) return resolved;
  // Current location before the phone has been found: home stays where it is.
  const at = home === "current" ? settings.currentPlace ?? settings.location : home;
  if (at == null) return resolved;
  const place = placeSettings(resolved, at);
  return { ...resolved, location: at, asrMethod: place.asrMethod, method: place.method ?? "official" };
}

/** Home set to Current location or one of the places. */
export function chooseHome(settings: AppSettings, home: "current" | PrayerLocation): AppSettings {
  return resolveHome({ ...settings, places: savedPlaces(settings), home });
}

/**
 * Home moved straight to a place, adding it if need be: the debug menu's
 * shortcuts, which skip the Places screen.
 */
export function moveHomeTo(settings: AppSettings, location: PrayerLocation): AppSettings {
  return chooseHome(addPlace(settings, location), location);
}

/** The phone found in `location`, for Current location. */
export function foundAt(settings: AppSettings, location: PrayerLocation): AppSettings {
  return resolveHome({
    ...settings,
    places: savedPlaces(settings),
    currentPlace: location,
  });
}

/** A place added at the end of the list, on its official times. Nothing if it is there already. */
export function addPlace(settings: AppSettings, location: PrayerLocation): AppSettings {
  const places = savedPlaces(settings);
  if (places.some((p) => p.location === location)) return resolveHome({ ...settings, places });
  return resolveHome({
    ...settings,
    places: [...places, { location, asrMethod: defaultAsr(location), method: "official" }],
  });
}

/**
 * A place's method and Asr changed. A place that is not one of the reader's
 * yet (Current location's city) is added with them, so they apply whenever
 * the phone is there.
 */
export function setPlaceSettings(
  settings: AppSettings,
  location: PrayerLocation,
  change: { method?: MethodId; asrMethod?: AsrMethod }
): AppSettings {
  const places = savedPlaces(settings);
  const old = placeSettings(settings, location);
  const updated = withValidAsr({ ...old, ...change });
  const at = places.findIndex((p) => p.location === location);
  const next = at === -1 ? [...places, updated] : places.map((p, i) => (i === at ? updated : p));
  return resolveHome({ ...settings, places: next });
}

/**
 * A place's method and Asr, saved from its screen. Current location's city,
 * not one of the places, is added only if they differ from its official
 * times and the Asr those print: choosing those changes nothing.
 */
export function savePlaceSettings(
  settings: AppSettings,
  location: PrayerLocation,
  chosen: { method: MethodId; asrMethod: AsrMethod }
): AppSettings {
  const saved = savedPlaces(settings).some((p) => p.location === location);
  if (!saved && chosen.method === "official" && chosen.asrMethod === defaultAsr(location)) return settings;
  return setPlaceSettings(settings, location, chosen);
}

/**
 * Setup's answers as they are saved. Found by "Nearest to me", home is
 * Current location, and an Asr or method chosen there for the place found is
 * that place's, kept as its screen would keep it: otherwise the next change
 * to home or the places reads the place's own settings, and puts it back on
 * the Asr its official times print.
 */
export function finishSetup(settings: AppSettings): AppSettings {
  if (settings.home !== "current" || settings.location == null) return settings;
  return savePlaceSettings(settings, settings.location, {
    method: settings.method ?? "official",
    asrMethod: settings.asrMethod,
  });
}

/** A place removed. Home cannot be: choose another first. */
export function removePlace(settings: AppSettings, location: PrayerLocation): AppSettings {
  if (homeOf(settings) === location) return settings;
  return resolveHome({
    ...settings,
    places: savedPlaces(settings).filter((p) => p.location !== location),
  });
}

/** Whether Current location is one of the places: the phone is in it. */
export function currentIsSaved(settings: AppSettings): boolean {
  const here = settings.currentPlace;
  return here != null && savedPlaces(settings).some((p) => p.location === here);
}


export type PlaceChoice = {
  location: PrayerLocation;
  asrMethod: AsrMethod;
  method: MethodId;
  // The reader's own place: home, the one their reminders and widgets use.
  own: boolean;
};

/**
 * What the month view offers, in order: home first, then the reader's other
 * places, each once.
 */
export function placeChoices(settings: AppSettings): Array<PlaceChoice> {
  const choices: Array<PlaceChoice> = [];
  if (settings.location != null) {
    choices.push({
      location: settings.location,
      asrMethod: settings.asrMethod,
      method: settings.method ?? "official",
      own: true,
    });
  }
  for (const place of savedPlaces(settings)) {
    if (choices.some((choice) => choice.location === place.location)) continue;
    choices.push({ ...place, method: place.method ?? "official", own: false });
  }
  return choices;
}

/**
 * The settings as they read for a place: its times, method, Asr, Hijri
 * calendar and clock, with everything else the reader's own. For showing
 * another place without saving anything.
 */
export function settingsAt(settings: AppSettings, choice: PlaceChoice): AppSettings {
  if (choice.own) return settings;
  return {
    ...settings,
    location: choice.location,
    asrMethod: choice.asrMethod,
    method: choice.method,
    // In its own clock, as its timetable prints it: someone looking at
    // Jeddah's month wants Jeddah's times, whatever their own clock says.
    showTimesInDeviceZone: false,
  };
}
