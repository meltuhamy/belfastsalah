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
  shuruqLift,
  shuruqRise,
  skyTimesFor,
  sunRadiusFor,
  underWords,
  aimCeiling,
  ceilingFor,
  settleCeiling,
} from "./realSky";
import { AsrMethod, PrayerDayTimes, PrayerLocation, createPrayerTimes } from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import {
  DEFAULT_SUN_SINK,
  SUN_SINK_EASES,
  SunSink,
  sanitizeSunSink,
  sinkEase,
  sinkFromParams,
} from "./sunSink";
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

describe("the sunset before Maghrib (sunSink.ts)", () => {
  const SECOND = 1000;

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

  const showing = (at: number, day: SkyTimes, scale: number, sink: SunSink) => {
    const radius = sunRadiusFor(scale);
    const sun = shownSun(at, day, SKY_PLACES[PrayerLocation.London]);
    return discShowing(discElFor(at, day, sun.el, radius, sink), radius);
  };

  for (const iso of ["2026-02-15", "2026-06-21", "2026-12-21"]) {
    it(`keeps the disc above the sea until the sink, and gone at Maghrib (${iso})`, async () => {
      const day = await londonTimes(iso);
      for (const scale of [0.5, 1, 2.5, 4]) {
        for (const seconds of [10, 60, 300]) {
          for (const { id: ease } of SUN_SINK_EASES) {
            const sink = { seconds, ease };
            const start = day.maghrib - seconds * SECOND;
            // Whole from the Asr to the sink's start...
            for (const at of [day.asr, start - 30 * 60 * SECOND, start]) {
              expect(showing(at, day, scale, sink)).toBe(1);
            }
            // ...going under through it, and gone at Maghrib and after.
            const late = showing(start + (seconds * SECOND * 3) / 4, day, scale, sink);
            expect(late).toBeGreaterThan(0);
            expect(late).toBeLessThan(1);
            expect(showing(day.maghrib, day, scale, sink)).toBeCloseTo(0, 6);
            expect(showing(day.maghrib + SECOND, day, scale, sink)).toBe(0);
          }
        }
      }
    });
  }

  for (const iso of ["2026-02-15", "2026-06-21", "2026-12-21"]) {
    it(`never moves the disc upwards in the afternoon (${iso})`, async () => {
      const day = await londonTimes(iso);
      for (const scale of [1, 4]) {
        let last = Infinity;
        // From a little after Duhr, which is a little after the sun is highest.
        for (let at = day.duhr + 10 * 60 * SECOND; at <= day.maghrib; at += 10 * SECOND) {
          const sun = shownSun(at, day, SKY_PLACES[PrayerLocation.London]);
          const el = discElFor(at, day, sun.el, sunRadiusFor(scale), { seconds: 300, ease: "linger" });
          expect(el).toBeLessThanOrEqual(last + 1e-9);
          last = el;
        }
      }
    });
  }

  it("raises the disc after Shuruq over the sink's length, slowly at first", () => {
    const sink: SunSink = { seconds: 300, ease: "plunge" };
    const day = { ...times, fajr: 5 * HOUR, isha: 18 * HOUR, prevIsha: -6 * HOUR, nextFajr: 29 * HOUR };
    const r = sunRadiusFor(3);
    const lift = 2 * r + 1;
    const at = (minutes: number) => shuruqRise(day.shuruq + minutes * 60 * SECOND, day, r, sink);
    expect(at(-1)).toBe(0);
    expect(at(0)).toBe(0);
    // Under way at once, but only a quarter up a minute in, where the old
    // lift was already all the way up.
    expect(at(0.1)).toBeGreaterThan(lift / 100);
    expect(at(1)).toBeGreaterThan(lift / 5);
    expect(at(1)).toBeLessThan(lift / 4);
    expect(shuruqLift(1, r)).toBeCloseTo(lift, 9);
    expect(at(2.5)).toBeCloseTo((lift * 5) / 8, 9);
    // Never back down, and settling at the top.
    for (let m = 0; m < 5; m += 0.05) expect(at(m + 0.05)).toBeGreaterThanOrEqual(at(m));
    expect(at(4.9)).toBeGreaterThan(lift * 0.99);
    expect(at(5)).toBeCloseTo(lift, 9);
    // Held through the morning, then given back over the hour after Duhr.
    expect(at(4 * 60)).toBeCloseTo(lift, 9);
    expect(shuruqRise(day.duhr + 30 * 60 * SECOND, day, r, sink)).toBeCloseTo(lift / 2, 9);
    expect(shuruqRise(day.duhr + 60 * 60 * SECOND, day, r, sink)).toBe(0);
  });

  for (const iso of ["2026-02-15", "2026-06-21", "2026-12-21"]) {
    it(`never moves the disc back down after Shuruq, however big (${iso})`, async () => {
      const day = await londonTimes(iso);
      for (const scale of [1, 3, 4]) {
        let last = -Infinity;
        for (let at = day.shuruq; at <= day.duhr - 15 * 60 * SECOND; at += 10 * SECOND) {
          const sun = shownSun(at, day, SKY_PLACES[PrayerLocation.London]);
          const el = discElFor(at, day, sun.el, sunRadiusFor(scale), { seconds: 300, ease: "plunge" });
          expect(el).toBeGreaterThanOrEqual(last - 1e-9);
          last = el;
        }
      }
    });
  }

  it("holds the disc under the lowest word's foot, all the way across", () => {
    const top = 55;
    expect(ceilingFor([], top)).toBe(top);
    expect(ceilingFor([{ left: 20, right: 180, bottom: 18 }, { left: 250, right: 370, bottom: 12 }], top)).toBe(12);
    expect(ceilingFor([{ left: 20, right: 180, bottom: 80 }], top)).toBe(top);
  });

  it("eases the disc's ceiling towards the words' new foot rather than jumping to it", () => {
    const first = aimCeiling(null, 18, 1000);
    expect(first.shown).toBe(18);
    const moved = aimCeiling(first, 12, 1000);
    // At once, still where it was; a little later, part of the way; then there.
    expect(settleCeiling(moved, 1000)).toBe(18);
    const later = settleCeiling(moved, 1100);
    expect(later).toBeLessThan(18);
    expect(later).toBeGreaterThan(12);
    expect(settleCeiling(moved, 6000)).toBeCloseTo(12, 3);
  });

  it("squeezes the disc's arc under the words, and low down leaves it be", () => {
    const r = sunRadiusFor(3);
    const ceiling = 18;
    const limit = ceiling - 1 - r;
    expect(underWords(5, r, null)).toBe(5);
    // Maghrib's and Shuruq's disc, lifted clear of the sea, is untouched.
    expect(underWords(r + 1, r, ceiling)).toBe(r + 1);
    let last = -Infinity;
    for (let el = 0; el <= 60; el += 0.25) {
      const shown = underWords(el, r, ceiling);
      expect(shown).toBeLessThan(limit + 1e-9);
      expect(shown).toBeGreaterThanOrEqual(last);
      last = shown;
    }
    // Still climbing, gently, well up: an arc, not a flat run under the words.
    expect(underWords(20, r, ceiling)).toBeGreaterThan(underWords(15, r, ceiling) + 0.05);
    // Where the band is too narrow, the disc stays clear of the sea.
    expect(underWords(30, r, 4)).toBeGreaterThan(r);
  });

  it("reads a link's sink, and keeps a stored one safe", () => {
    expect(sinkFromParams(new URLSearchParams("sink=30&ease=plunge"))).toEqual({
      seconds: 30,
      ease: "plunge",
    });
    expect(sinkFromParams(new URLSearchParams("sink=off"))).toEqual({ seconds: 0, ease: "smooth" });
    expect(sinkFromParams(new URLSearchParams("at=1"))).toBeNull();
    expect(sanitizeSunSink(undefined)).toEqual(DEFAULT_SUN_SINK);
    expect(sanitizeSunSink({ seconds: -5, ease: "bounce" })).toEqual({ seconds: 0, ease: "smooth" });
  });

  it("eases each way from all of the lift to none", () => {
    for (const { id } of SUN_SINK_EASES) {
      expect(sinkEase(1, id)).toBeCloseTo(1);
      expect(sinkEase(0, id)).toBeCloseTo(0);
    }
    // Plunge leaves the top slowly; linger leaves it quickly.
    expect(sinkEase(0.9, "plunge")).toBeGreaterThan(0.9);
    expect(sinkEase(0.9, "linger")).toBeLessThan(0.9);
  });
});
