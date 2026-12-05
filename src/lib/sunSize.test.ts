import { describe, expect, it } from "vitest";
import {
  DEFAULT_SUN_SIZE,
  SUN_SIZE_PRESETS,
  isDefaultSunSize,
  presetById,
  presetFor,
  sanitizeSunSize,
  sunScaleAt,
} from "./sunSize";
import {
  SKY_LOOK,
  SKY_PLACES,
  SkyTimes,
  discElFor,
  discShowing,
  shownSun,
  skyTimesFor,
  sunRadiusFor,
} from "./realSky";
import { AsrMethod, PrayerDayTimes, PrayerLocation, createPrayerTimes } from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import { shiftZonedDay } from "./timeZone";
import { migrateSettings } from "./settings";

const HOUR = 3_600_000;
const times = { shuruq: 7 * HOUR, duhr: 12 * HOUR, asr: 14 * HOUR, maghrib: 16 * HOUR };
const size = { shuruq: 3, duhr: 1, asr: 2, maghrib: 4 };

describe("sunScaleAt", () => {
  it("is each prayer's own size at its time", () => {
    expect(sunScaleAt(times.shuruq, times, size)).toBe(3);
    expect(sunScaleAt(times.duhr, times, size)).toBe(1);
    expect(sunScaleAt(times.asr, times, size)).toBe(2);
    expect(sunScaleAt(times.maghrib, times, size)).toBe(4);
  });

  it("holds Shuruq's before it and Maghrib's after it", () => {
    expect(sunScaleAt(0, times, size)).toBe(3);
    expect(sunScaleAt(23 * HOUR, times, size)).toBe(4);
  });

  it("eases between two prayers, half way at the middle", () => {
    expect(sunScaleAt(9.5 * HOUR, times, size)).toBeCloseTo(2);
    const early = sunScaleAt(7.5 * HOUR, times, size);
    expect(early).toBeLessThan(3);
    expect(early).toBeGreaterThan(2.8);
  });

  it("is 1 with no size", () => {
    expect(sunScaleAt(times.duhr, times, undefined)).toBe(1);
  });
});

describe("sun size settings", () => {
  it("is the usual size for settings saved before it", () => {
    expect(migrateSettings({ theme: "sky" }).sunSize).toEqual(DEFAULT_SUN_SIZE);
  });

  it("keeps a stored size, and makes a broken one safe", () => {
    expect(migrateSettings({ sunSize: size }).sunSize).toEqual(size);
    expect(sanitizeSunSize({ shuruq: "big", duhr: 99, asr: -1 })).toEqual({
      shuruq: 1,
      duhr: 4,
      asr: 0.5,
      maghrib: 1,
    });
  });

  it("names its presets, and finds them again from a size", () => {
    expect(isDefaultSunSize(DEFAULT_SUN_SIZE)).toBe(true);
    for (const preset of SUN_SIZE_PRESETS) {
      expect(presetFor({ ...preset.size })?.id).toBe(preset.id);
      expect(presetById(preset.id)).toBe(preset);
    }
    expect(presetFor(size)).toBeNull();
    expect(presetById("nonsense")).toBeNull();
  });
});

describe("Sea's disc at another size", () => {
  const MINUTE = 60_000;

  async function londonTimes(iso: string): Promise<SkyTimes> {
    const prayerTimes = createPrayerTimes(PrayerLocation.London, AsrMethod.Shafi);
    const zone = timetableZoneFor(PrayerLocation.London);
    const midday = new Date(`${iso}T12:00:00Z`);
    const [y, t, n] = await Promise.all([
      prayerTimes.getDay(shiftZonedDay(midday, zone, -1)),
      prayerTimes.getDay(midday),
      prayerTimes.getDay(shiftZonedDay(midday, zone, 1)),
    ]);
    return skyTimesFor(y as PrayerDayTimes, t, n);
  }

  const showing = (at: number, day: SkyTimes, scale: number) => {
    const radius = sunRadiusFor(scale);
    const sun = shownSun(at, day, SKY_PLACES[PrayerLocation.London]);
    return discShowing(discElFor(at, day, sun.el, radius), radius);
  };

  it("is where it always was at the usual size", async () => {
    const day = await londonTimes("2026-02-15");
    for (const at of [day.shuruq + 30 * MINUTE, day.duhr, day.maghrib - 5 * MINUTE]) {
      const sun = shownSun(at, day, SKY_PLACES[PrayerLocation.London]);
      expect(discElFor(at, day, sun.el, SKY_LOOK.sunRadius)).toBeCloseTo(sun.discEl, 9);
    }
  });

  for (const iso of ["2026-02-15", "2026-06-21", "2026-12-21"]) {
    it(`breaks the horizon at Shuruq and has gone at Maghrib, at every size (${iso})`, async () => {
      const day = await londonTimes(iso);
      for (const scale of [0.5, 1, 2.5, 4]) {
        // Not a sliver of it before Shuruq, nor after Maghrib.
        expect(showing(day.shuruq - 1000, day, scale)).toBe(0);
        expect(showing(day.shuruq, day, scale)).toBeCloseTo(0, 6);
        expect(showing(day.maghrib, day, scale)).toBeCloseTo(0, 6);
        expect(showing(day.maghrib + 1000, day, scale)).toBe(0);
        // Some of it just after Shuruq and just before Maghrib.
        expect(showing(day.shuruq + 20_000, day, scale)).toBeGreaterThan(0);
        expect(showing(day.maghrib - 60_000, day, scale)).toBeGreaterThan(0);
      }
    });
  }
});
