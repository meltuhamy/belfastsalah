import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  HighLatitudeRule,
  Madhab,
  PrayerTimes as AdhanTimes,
} from "adhanfork";
import { AUTHORITIES } from "prayer-places";
import {
  PrayerLocation,
  authorityPlace,
  isTimetableLocation,
  locationTimeZone,
} from "./PrayerTimeData";
import { getZonedDateParts } from "./timeZone";

/**
 * How a place's times are worked out (MEL-429): its own authority's times,
 * "official", or one of the well-known calculation methods at the place's
 * point, for someone whose mosque follows another.
 */
export type MethodId = "official" | CalculatedMethodId;

/** The calculation methods offered, in the order the method screen lists them. */
export const CALCULATED_METHODS = [
  { id: "mwl", name: "Muslim World League", params: CalculationMethod.MuslimWorldLeague },
  { id: "isna", name: "ISNA (North America)", params: CalculationMethod.NorthAmerica },
  { id: "egypt", name: "Egyptian General Authority of Survey", params: CalculationMethod.Egyptian },
  { id: "karachi", name: "University of Islamic Sciences, Karachi", params: CalculationMethod.Karachi },
  { id: "ummalqura", name: "Umm al-Qura", params: CalculationMethod.UmmAlQura },
  { id: "moonsighting", name: "Moonsighting Committee", params: CalculationMethod.MoonsightingCommittee },
  { id: "dubai", name: "Dubai", params: CalculationMethod.Dubai },
  { id: "kuwait", name: "Kuwait", params: CalculationMethod.Kuwait },
  { id: "qatar", name: "Qatar", params: CalculationMethod.Qatar },
  { id: "singapore", name: "Singapore", params: CalculationMethod.Singapore },
  { id: "tehran", name: "University of Tehran", params: CalculationMethod.Tehran },
  { id: "turkey", name: "Diyanet (Turkey)", params: CalculationMethod.Diyanet },
] as const;

export type CalculatedMethodId = (typeof CALCULATED_METHODS)[number]["id"];

export function isMethodId(value: unknown): value is MethodId {
  return value === "official" || CALCULATED_METHODS.some((method) => method.id === value);
}

/** A method's name, as the settings show it. Official is the place's own source. */
export function methodName(method: MethodId | undefined, location: PrayerLocation): string {
  if (method == null || method === "official") return officialSource(location);
  return CALCULATED_METHODS.find((m) => m.id === method)?.name ?? method;
}

const TIMETABLE_SOURCES: Record<string, string> = {
  london: "London Unified Prayer Timetable",
  belfast: "Belfast Islamic Centre",
  istanbul: "Diyanet (Turkey)",
};

/** Whose times a place's official ones are: its timetable or its authority. */
export function officialSource(location: PrayerLocation): string {
  if (isTimetableLocation(location)) return TIMETABLE_SOURCES[location];
  const place = authorityPlace(location);
  return (place && AUTHORITIES[place.authority]?.name) ?? location;
}

// The three timetables' points: the London timetable's Charing Cross, the
// Belfast Islamic Centre, and Diyanet's Istanbul (londonCalculation.ts,
// istanbulCalculation.ts).
const TIMETABLE_POINTS: Record<string, [number, number]> = {
  london: [51.5073, -0.12755],
  belfast: [54.5973, -5.9301],
  istanbul: [41.014, 28.972],
};

/** Where a place is, for a calculation and for finding the nearest place. */
export function placePoint(location: PrayerLocation): [number, number] | null {
  if (isTimetableLocation(location)) return TIMETABLE_POINTS[location];
  const place = authorityPlace(location);
  return place ? [place.latitude, place.longitude] : null;
}

let ummAlQuraMonth: Intl.DateTimeFormat | null | undefined;

/** Whether a calendar day (read with the local getters, as adhan passes it) is in Ramadan. */
function isRamadan(date: Date): boolean {
  if (ummAlQuraMonth === undefined) {
    try {
      ummAlQuraMonth = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { month: "numeric", timeZone: "UTC" });
      // An engine without the calendar falls back to the Gregorian month.
      if (ummAlQuraMonth.resolvedOptions().calendar !== "islamic-umalqura") ummAlQuraMonth = null;
    } catch {
      ummAlQuraMonth = null;
    }
  }
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  return ummAlQuraMonth?.format(day) === "9";
}

/** What a method's angles are: "Fajr 18°, Isha 17°", "Fajr 18.5°, Isha 90 min". */
export function methodDetail(method: CalculatedMethodId): string {
  const params = CALCULATED_METHODS.find((m) => m.id === method)!.params();
  const interval = typeof params.ishaInterval === "number" ? params.ishaInterval : 0;
  const isha =
    method === "ummalqura"
      ? `${interval} min (120 in Ramadan)`
      : interval > 0
        ? `${interval} min`
        : `${params.ishaAngle}°`;
  const season = method === "moonsighting" ? ", adjusted by season" : "";
  return `Fajr ${params.fajrAngle}°, Isha ${isha}${season}`;
}

/** The method's settings at a point, with the Asr asked for. */
export function calculationParameters(
  method: CalculatedMethodId,
  hanafi: boolean,
  point: Coordinates
): CalculationParameters {
  const params = CALCULATED_METHODS.find((m) => m.id === method)!.params();
  if (method === "ummalqura") {
    // Umm al-Qura's Isha is two hours after Maghrib in Ramadan, not the
    // usual ninety minutes; adhan's method leaves that out.
    params.ishaInterval = (date: Date) => (isRamadan(date) ? 120 : 90);
  }
  params.madhab = hanafi ? Madhab.Hanafi : Madhab.Shafi;
  // Far north, twilight can last all night in summer: the method's own
  // answer for that latitude rather than no Isha at all.
  params.highLatitudeRule = HighLatitudeRule.recommended(point);
  return params;
}

/**
 * One day's six times for a place by a calculation method, as instants.
 * `date` is any moment of the day, read in the place's own calendar.
 */
export function calculateDay(
  location: PrayerLocation,
  method: CalculatedMethodId,
  hanafi: boolean,
  date: Date
): [Date, Date, Date, Date, Date, Date] {
  const [latitude, longitude] = placePoint(location)!;
  const point = new Coordinates(latitude, longitude);
  const { year, month, day } = getZonedDateParts(date, locationTimeZone(location));
  // adhan reads the calendar day with the local getters: a day, not a moment.
  const times = new AdhanTimes(point, new Date(year, month - 1, day), calculationParameters(method, hanafi, point));
  return [times.fajr, times.sunrise, times.dhuhr, times.asr, times.maghrib, times.isha];
}

/**
 * How much later Hanafi Asr is than the first Asr, on a place's calendar day,
 * in milliseconds: for official times that print only the first (MEL-429).
 * Asr is the sun's position alone, so the method's angles do not matter.
 */
export function hanafiAsrDelay(location: PrayerLocation, date: Date): number {
  const [latitude, longitude] = placePoint(location)!;
  const point = new Coordinates(latitude, longitude);
  const { year, month, day } = getZonedDateParts(date, locationTimeZone(location));
  const local = new Date(year, month - 1, day);
  const asr = (madhab: string) => {
    const params = CalculationMethod.MuslimWorldLeague();
    params.madhab = madhab as typeof params.madhab;
    return new AdhanTimes(point, local, params).asr.getTime();
  };
  return asr(Madhab.Hanafi) - asr(Madhab.Shafi);
}
