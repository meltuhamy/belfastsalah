// The year-long sweeps from sky.test.ts, in a file of their own so that vitest
// runs them beside the rest of the suite rather than after it.
//
// They take about a minute, nearly all of a run of the suite, and ask nothing
// of the device's zone: skyAt works on instants and the day's own times. So
// test:zones runs them in London alone, and every other zone runs the rest of
// the suite (MEL-424).
import { PrayerLocation } from "./PrayerTimes";
import {
  MINUTE,
  across,
  belfast,
  istanbul,
  lastYear,
  london,
  londonHanafi,
  readability,
  year,
} from "./sky.testSupport";

describe.skipIf(process.env.TZ !== "Europe/London")("skyAt over a whole year", () => {
  // Text on the card sits on the top half of the sky, and the strip's
  // highlight on the lower half. Whatever the hour, one of the two text
  // colours has to read at 4.5:1 against all of the sky behind it - including
  // the minutes when the sky is changing between dark and light.
  it.each([
    ["London (Shafi)", london, 2026],
    ["London (Hanafi)", londonHanafi, 2026],
    ["London", london, 2076],
    ["Belfast", belfast, lastYear(PrayerLocation.Belfast)],
    ["Istanbul", istanbul, lastYear(PrayerLocation.Istanbul)],
  ] as const)(
    "Should keep its text readable every five minutes of %s's %i",
    async (_name, times, y) => {
      const failures: Array<string> = [];
      for (const day of await year(times, y)) {
        for (const now of across(day, 5 * MINUTE)) {
          const { upper, lower } = readability(now, day);
          if (upper < 4.5 || lower < 4.5) {
            failures.push(`${now.toISOString()}: ${upper.toFixed(2)} / ${lower.toFixed(2)}`);
          }
        }
      }
      expect(failures.slice(0, 10)).toEqual([]);
    },
    60_000
  );
});
