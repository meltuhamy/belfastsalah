// Shared by sky.test.ts and sky.year.test.ts. Not a test file itself.
import {
  AsrMethod,
  PrayerDayTimes,
  PrayerLocation,
  createPrayerTimes,
} from "./PrayerTimes";
import { getAvailableYears } from "./PrayerTimeData";
import { TEXT_COLOURS, contrastRatio, mixSrgb, skyAt } from "./sky";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

export const london = createPrayerTimes(PrayerLocation.London, AsrMethod.Earlier);
export const londonLater = createPrayerTimes(PrayerLocation.London, AsrMethod.Later);
export const belfast = createPrayerTimes(PrayerLocation.Belfast, AsrMethod.Earlier);
export const istanbul = createPrayerTimes(PrayerLocation.Istanbul, AsrMethod.Earlier);

export const lastYear = (location: PrayerLocation) => {
  const years = getAvailableYears(location);
  return years[years.length - 1];
};

// London's files stop in 2026 and its later years are calculated on the
// device, so those are named rather than listed: the first, one in the middle
// and the last the old files reached.
export const LONDON_YEARS = [...getAvailableYears(PrayerLocation.London), 2027, 2050, 2076];

export async function year(times: typeof london, y: number): Promise<Array<PrayerDayTimes>> {
  const days: Array<PrayerDayTimes> = [];
  for (let month = 0; month < 12; month++) {
    days.push(...(await times.getMonth(month, y)));
  }
  return days;
}

/** Every instant from three hours before Fajr until a day later, `step` apart. */
export function* across(day: PrayerDayTimes, step: number) {
  const start = day[0].time.getTime() - 3 * HOUR;
  for (let t = start; t < start + 24 * HOUR; t += step) {
    yield new Date(t);
  }
}

export function channels(hex: string): Array<number> {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function largestChange(a: string, b: string): number {
  const x = channels(a);
  const y = channels(b);
  return Math.max(...x.map((v, i) => Math.abs(v - y[i])));
}

/**
 * How well the chosen text reads over the part of the sky it is drawn on.
 *
 * The card and the widgets paint an sRGB gradient between their stops, and
 * sRGB is gamma-encoded: its middle can be darker than either stop. The text
 * has to answer to the painted gradient, not to the colours it was made from.
 */
export function bandWorst(text: string, a: string, b: string): number {
  let worst = Infinity;
  // Sixteen points is enough to find the trough of an sRGB segment: each
  // channel's luminance is a smooth, single-bend function of the position.
  for (let i = 0; i <= 16; i++) {
    worst = Math.min(worst, contrastRatio(text, mixSrgb(a, b, i / 16)));
  }
  return worst;
}

/** How well the chosen text reads on the part of the sky it is drawn over. */
export function readability(now: Date, day: PrayerDayTimes) {
  const sky = skyAt(now, day);
  const upper = TEXT_COLOURS[sky.text];
  const lower = TEXT_COLOURS[sky.lowerText];
  return {
    upper: bandWorst(upper, sky.top, sky.mid),
    lower: bandWorst(lower, sky.mid, sky.horizon),
  };
}

/**
 * Every five minutes of a year of `times`, where neither text colour reads
 * at 4.5:1 against the sky behind it: the first ten.
 */
export async function unreadableAcrossYear(times: typeof london, y: number) {
  const failures: Array<string> = [];
  for (const day of await year(times, y)) {
    for (const now of across(day, 5 * MINUTE)) {
      const { upper, lower } = readability(now, day);
      if (upper < 4.5 || lower < 4.5) {
        failures.push(`${now.toISOString()}: ${upper.toFixed(2)} / ${lower.toFixed(2)}`);
      }
    }
  }
  return failures.slice(0, 10);
}

/**
 * One of the Sky theme's year-long contrast sweeps, each a file of its own
 * (`sky.year.*.test.ts`) so vitest's workers and CI's shards spread them.
 * About fifteen seconds each, and the same answer in every zone - skyAt
 * works on instants and the day's own times - so test:zones runs them in
 * London alone (MEL-424).
 *
 * Text on the card sits on the top half of the sky, and the strip's
 * highlight on the lower half. Whatever the hour, one of the two text
 * colours has to read at 4.5:1 against all of the sky behind it, including
 * the minutes when the sky is changing between dark and light.
 */
export function sweepYear(name: string, times: typeof london, y: number) {
  describe.skipIf(process.env.TZ !== "Europe/London")("skyAt over a whole year", () => {
    it(
      `Should keep its text readable every five minutes of ${name}'s ${y}`,
      async () => {
        expect(await unreadableAcrossYear(times, y)).toEqual([]);
      },
      60_000
    );
  });
}
