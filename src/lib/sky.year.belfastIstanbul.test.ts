// The Sky theme's year-long contrast sweeps, out of sky.test.ts. They take
// about a minute between them, nearly all of a run of the suite, and ask
// nothing of the device's zone: skyAt works on instants and the day's own
// times. So test:zones runs them in London alone, and every other zone runs
// the rest of the suite. Two files, London's and the others', so that
// vitest's workers - and CI's shards - take them side by side (MEL-424).
//
// Text on the card sits on the top half of the sky, and the strip's
// highlight on the lower half. Whatever the hour, one of the two text
// colours has to read at 4.5:1 against all of the sky behind it - including
// the minutes when the sky is changing between dark and light.
import { PrayerLocation } from "./PrayerTimes";
import { belfast, istanbul, lastYear, unreadableAcrossYear } from "./sky.testSupport";

describe.skipIf(process.env.TZ !== "Europe/London")("skyAt over a whole year", () => {
  it.each([
    ["Belfast", belfast, lastYear(PrayerLocation.Belfast)],
    // Istanbul has no files, so no last year: it is calculated for any.
    ["Istanbul", istanbul, 2026],
  ] as const)(
    "Should keep its text readable every five minutes of %s's %i",
    async (_name, times, y) => {
      expect(await unreadableAcrossYear(times, y)).toEqual([]);
    },
    60_000
  );
});
