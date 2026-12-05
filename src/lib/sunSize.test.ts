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
import { discShowing, SKY_LOOK, sunRadiusFor } from "./realSky";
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
  it("grows about its centre, so more of it shows at Maghrib", () => {
    // At Maghrib the usual disc's upper edge is on the horizon.
    const discEl = -SKY_LOOK.sunRadius;
    expect(discShowing(discEl, sunRadiusFor(1))).toBeCloseTo(0);
    expect(discShowing(discEl, sunRadiusFor(2))).toBeCloseTo(0.25);
    expect(discShowing(discEl, sunRadiusFor(4))).toBeCloseTo(0.375);
  });
});
