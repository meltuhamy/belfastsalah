import { places as authorityPlaces, type IndexedPlace } from "prayer-places";
import { PrayerLocation, TIMETABLE_LOCATIONS, locationName } from "./PrayerTimeData";
import { officialSource } from "./calculationMethods";

/** One place "Add a place" can find. */
export type PlaceResult = {
  location: PrayerLocation;
  name: string;
  region?: string;
  country: string;
  source: string;
};

/** Lower case, without accents, for matching "kokshetau" to "Kökşetau". */
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .toLowerCase();
}

const TIMETABLE_COUNTRIES: Record<string, string> = {
  london: "GB",
  belfast: "GB",
  istanbul: "TR",
};

// The Istanbul timetable is Diyanet's Istanbul, so that place is listed once.
const SAME_AS_TIMETABLE = new Set(["diyanet:9541"]);

let index: Array<{ result: PlaceResult; text: string }> | null = null;

function searchIndex() {
  if (index) return index;
  const timetables: Array<PlaceResult> = TIMETABLE_LOCATIONS.map((location) => ({
    location,
    name: locationName(location),
    country: TIMETABLE_COUNTRIES[location],
    source: officialSource(location),
  }));
  const others: Array<PlaceResult> = authorityPlaces
    .filter((place: IndexedPlace) => !SAME_AS_TIMETABLE.has(place.id))
    .map((place: IndexedPlace) => ({
      location: place.id as PrayerLocation,
      name: place.name,
      region: place.region && place.region !== place.name ? place.region : undefined,
      country: place.country,
      source: officialSource(place.id as PrayerLocation),
    }));
  index = [...timetables, ...others].map((result) => ({
    result,
    text: fold([result.name, result.region, countryName(result.country), result.country].join(" ")),
  }));
  return index;
}

const displayNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

/** "United Kingdom" for "GB". */
export function countryName(code: string): string {
  return displayNames?.of(code) ?? code;
}

/** Places whose name, region or country has every word typed, names first. */
export function searchPlaces(query: string, limit = 60): Array<PlaceResult> {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const matches = searchIndex().filter(({ text }) => words.every((word) => text.includes(word)));
  const startsName = (r: PlaceResult) => fold(r.name).startsWith(words[0]);
  return matches
    .map(({ result }) => result)
    .sort((a, b) => Number(startsName(b)) - Number(startsName(a)))
    .slice(0, limit);
}

/** Every place in a country, by name. */
export function placesIn(country: string): Array<PlaceResult> {
  return searchIndex()
    .map(({ result }) => result)
    .filter((result) => result.country === country)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The countries with places, by name. */
export function countries(): Array<{ code: string; name: string }> {
  const codes = [...new Set(searchIndex().map(({ result }) => result.country))];
  return codes.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));
}
