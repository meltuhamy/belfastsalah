import { getDaysInMonth } from "date-fns";
import { createPrayerPlaces } from "prayer-places";
import { loadBundledPack } from "prayer-places/bundled";
import {
  authorityPlace,
  getDay,
  PrayerData,
  PrayerLocation,
  locationTimeZone
} from "./PrayerTimeData";
import { getZonedDateParts, middayOn, shiftZonedDay } from "./timeZone";
import { CalculatedMethodId, MethodId, calculateDay, laterAsrDelay } from "./calculationMethods";

// Re-exported so callers can keep importing it from either module. It used to
// be declared separately in both, which made two nominally distinct types.
export { PrayerLocation };

export enum Prayer {
  Fajr,
  Shuruq,
  Duhr,
  Asr,
  Maghrib,
  Isha
}

export enum AsrMethod {
  Earlier = "earlier",
  Later = "later"
}

export type PrayerDay = Array<Prayer>;
export type PrayerMonth = Array<PrayerDay>;
export type PrayerYear = Array<PrayerMonth>;

export class PrayerTime {
  prayer: Prayer;
  time: Date;

  constructor(prayer: PrayerData, year: number) {
    this.prayer = prayer.prayer;
    this.time = prayer.toDate(year);
  }

  /** A time that is already an instant: an authority place's, from prayer-places. */
  static at(prayer: Prayer, time: Date): PrayerTime {
    const t = Object.create(PrayerTime.prototype) as PrayerTime;
    t.prayer = prayer;
    t.time = time;
    return t;
  }
}
export type PrayerDayTimes = [
  PrayerTime,
  PrayerTime,
  PrayerTime,
  PrayerTime,
  PrayerTime,
  PrayerTime
];

export type PrayerTimesConfig = {
  getDay: (date: Date) => Promise<PrayerDayTimes>;
  // The timetable's own zone, which is what decides where one day ends and the
  // next begins - not wherever the device happens to be.
  timeZone: string;
};

export class PrayerTimes {
  config: PrayerTimesConfig;

  constructor(config: PrayerTimesConfig) {
    this.config = config;
  }

  async getDay(date: Date) {
    return await this.config.getDay(date);
  }

  // given a time, get the next prayer after it
  async getNext(dateOrPrayerTime: Date | PrayerTime) {
    const date =
      dateOrPrayerTime instanceof Date
        ? dateOrPrayerTime
        : dateOrPrayerTime.time;
    const prayerDay = await this.getDay(date);
    for (let i = 0; i < prayerDay.length; i++) {
      if (prayerDay[i].time > date) {
        return prayerDay[i];
      }
    }

    // haven't found next prayer of this day, get fajr of next day
    const nextDay = shiftZonedDay(date, this.config.timeZone, 1);
    const nextPrayerDay = await this.getDay(nextDay);
    return nextPrayerDay[Prayer.Fajr];
  }

  async getPrev(dateOrPrayerTime: Date | PrayerTime) {
    const date =
      dateOrPrayerTime instanceof Date
        ? dateOrPrayerTime
        : dateOrPrayerTime.time;
    const prayerDay = await this.getDay(date);
    for (let i = prayerDay.length - 1; i >= 0; i--) {
      if (prayerDay[i].time < date) {
        return prayerDay[i];
      }
    }

    // haven't found next prayer of this day, get isha of prev day
    const prevDay = shiftZonedDay(date, this.config.timeZone, -1);
    const prevPrayerDay = await this.getDay(prevDay);
    return prevPrayerDay[Prayer.Isha];
  }

  async getMonth(month: number, year: number): Promise<Array<PrayerDayTimes>> {
    const numDays = getDaysInMonth(new Date(Date.UTC(year, month, 1, 12)));
    const promises = [];
    for (let i = 0; i < numDays; i++) {
      // Midday keeps each lookup inside its own calendar day in the
      // timetable's zone, whatever the device is set to.
      promises.push(this.getDay(middayOn(year, month, i + 1, this.config.timeZone)));
    }
    return await Promise.all(promises);
  }
}

export class LondonPrayerTimes extends PrayerTimes {
  constructor(asrMethod: AsrMethod) {
    super({
      timeZone: locationTimeZone(PrayerLocation.London),
      async getDay(date: Date) {
        // The year comes back from the lookup because it is the year in the
        // timetable's zone, which is not always the device's year.
        const { prayers, year } = await getDay(
          date,
          PrayerLocation.London,
          asrMethod
        );
        return prayers.map(p => new PrayerTime(p, year)) as PrayerDayTimes;
      }
    });
  }
}

export class BelfastPrayerTimes extends PrayerTimes {
  constructor() {
    super({
      timeZone: locationTimeZone(PrayerLocation.Belfast),
      async getDay(date: Date) {
        const { prayers, year } = await getDay(
          date,
          PrayerLocation.Belfast,
          AsrMethod.Earlier
        );
        return prayers.map(p => new PrayerTime(p, year)) as PrayerDayTimes;
      }
    });
  }
}

// Diyanet publishes one Asr, the first (a shadow as long as the object), so
// Istanbul always shows that one, whatever the asr setting says.
export class IstanbulPrayerTimes extends PrayerTimes {
  constructor() {
    super({
      timeZone: locationTimeZone(PrayerLocation.Istanbul),
      async getDay(date: Date) {
        const { prayers, year } = await getDay(
          date,
          PrayerLocation.Istanbul,
          AsrMethod.Earlier
        );
        return prayers.map(p => new PrayerTime(p, year)) as PrayerDayTimes;
      }
    });
  }
}

// The packs ship inside the app, each its own chunk, loaded the first time a
// place of that authority is shown.
const prayerPlaces = createPrayerPlaces({ loadPack: loadBundledPack });

/**
 * A local authority's own times for one of its places: the nearest supported
 * place to the reader (prayer-places). The authority's method at its own
 * point, plus that year's corrections where its published table has been
 * checked, so the minutes are the ones the authority prints. Instants, not a
 * table's clock strings: east of UTC+5 Fajr falls on the UTC day before.
 * Each authority publishes one Asr, so there is no asr switch.
 */
export class AuthorityPrayerTimes extends PrayerTimes {
  constructor(placeId: string) {
    const place = authorityPlace(placeId);
    if (!place) throw new Error(`Unknown place ${placeId}`);
    super({
      timeZone: place.timeZone,
      async getDay(date: Date) {
        const { year, month, day } = getZonedDateParts(date, place.timeZone);
        const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const { times } = await prayerPlaces.timesFor(place, iso);
        return [times.fajr, times.sunrise, times.dhuhr, times.asr, times.maghrib, times.isha].map((t, i) =>
          PrayerTime.at(i as Prayer, t)
        ) as PrayerDayTimes;
      }
    });
  }
}

/** Where a place's times come from, for settings to name: its authority and whether they are its printed table. */
export async function authoritySourceFor(placeId: string, date: Date) {
  const place = authorityPlace(placeId);
  if (!place) return null;
  const { year, month, day } = getZonedDateParts(date, place.timeZone);
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const { status, source } = await prayerPlaces.timesFor(place, iso);
  return { status, ...source };
}

/**
 * A place's times by one of the well-known calculation methods rather than its
 * own authority's (MEL-429): for someone whose mosque follows another. Either
 * Asr, whatever the place's own timetable prints.
 */
export class CalculatedPrayerTimes extends PrayerTimes {
  constructor(location: PrayerLocation, method: CalculatedMethodId, asrMethod: AsrMethod) {
    super({
      timeZone: locationTimeZone(location),
      async getDay(date: Date) {
        return calculateDay(location, method, asrMethod === AsrMethod.Later, date).map((t, i) =>
          PrayerTime.at(i as Prayer, t)
        ) as PrayerDayTimes;
      }
    });
  }
}

/**
 * The timetable for a location. Which class to build is not a decision worth
 * repeating at every call site, and having it in one place is what stops them
 * drifting apart. `method` is the place's: its own times unless the reader
 * chose a calculation method for it.
 */
export function createPrayerTimes(
  location: PrayerLocation,
  asrMethod: AsrMethod,
  method: MethodId = "official"
): PrayerTimes {
  if (method !== "official") {
    return new CalculatedPrayerTimes(location, method, asrMethod);
  }
  const official = officialPrayerTimes(location, asrMethod);
  const printed = printedAsr(location);
  // London's timetable prints both Asrs. Everywhere else prints one: the
  // other is that one, moved by how far apart the two shadows are that day,
  // so the rest stays exactly as the authority prints it.
  if (printed !== "both" && asrMethod !== printed) {
    const sign = asrMethod === AsrMethod.Later ? 1 : -1;
    return new PrayerTimes({
      timeZone: locationTimeZone(location),
      async getDay(date: Date) {
        const day = [...(await official.getDay(date))] as PrayerDayTimes;
        const asr = day[Prayer.Asr];
        day[Prayer.Asr] = PrayerTime.at(
          Prayer.Asr,
          new Date(asr.time.getTime() + sign * laterAsrDelay(location, asr.time))
        );
        return day;
      }
    });
  }
  return official;
}

function officialPrayerTimes(location: PrayerLocation, asrMethod: AsrMethod): PrayerTimes {
  switch (location) {
    case PrayerLocation.London:
      return new LondonPrayerTimes(asrMethod);
    case PrayerLocation.Belfast:
      return new BelfastPrayerTimes();
    case PrayerLocation.Istanbul:
      return new IstanbulPrayerTimes();
    default:
      return new AuthorityPrayerTimes(location);
  }
}

export function prayerToString(prayer: Prayer): string {
  switch (prayer) {
    case Prayer.Fajr:
      return "Fajr";
    case Prayer.Shuruq:
      return "Shuruq";
    case Prayer.Duhr:
      return "Duhr";
    case Prayer.Asr:
      return "Asr";
    case Prayer.Maghrib:
      return "Maghrib";
    case Prayer.Isha:
      return "Isha";
  }
}

// The authorities whose tables print the later Asr (two shadow lengths), as
// prayer-places reproduces them (printedAsr.test.ts checks every authority).
// The rest print the earlier, as do Belfast's and Diyanet's Istanbul tables.
const LATER_ASR_AUTHORITIES: ReadonlySet<string> = new Set(["banuri", "pakistan", "india", "kazakhstan", "bangladesh", "uzbekistan", "afghanistan", "china", "tatarstan", "azerbaijan", "tajikistan", "kyrgyzstan", "turkmenistan"]);

/**
 * Which Asr a place's official times print (MEL-429): London's timetable
 * prints both; every other authority prints one. The other is calculated
 * from it (createPrayerTimes).
 */
export function printedAsr(location: PrayerLocation): AsrMethod | "both" {
  if (location === PrayerLocation.London) return "both";
  const place = authorityPlace(location);
  return place && LATER_ASR_AUTHORITIES.has(place.authority) ? AsrMethod.Later : AsrMethod.Earlier;
}

/** The Asr a place starts with: the one its official times print, London's earlier. */
export function defaultAsr(location: PrayerLocation): AsrMethod {
  const printed = printedAsr(location);
  return printed === "both" ? AsrMethod.Earlier : printed;
}

/**
 * Whether the Asr shown is not the authority's own: official times, a place
 * that prints one Asr, and the other chosen. Calculated methods give either.
 */
export function asrAdjusted(location: PrayerLocation, method: MethodId | undefined, asrMethod: AsrMethod): boolean {
  const printed = printedAsr(location);
  return (method ?? "official") === "official" && printed !== "both" && asrMethod !== printed;
}
