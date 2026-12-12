import { afterEach, describe, expect, it } from "vitest";
import { AsrMethod, Prayer, PrayerLocation, createPrayerTimes } from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import { UK_TIME_ZONE, zonedTime } from "./timeZone";
import {
  defaultHijriCalendar,
  hijriDate,
  hijriMonthSpan,
  nextDay,
} from "./hijri";
import { getDefaultSettings } from "./settings";
import { buildWidgetPayload } from "./widgetPayload";
import { pinnedAt } from "./clock";
import {
  attachWidgetPreview,
  debugPresets,
  parseDebugAtUrl,
  parseWallClock,
  pinDebugMoment,
  previewMarkerLabel,
} from "./debugDayPreview";

const LONDON = "2027-03-08T18:30";

describe("parseDebugAtUrl", () => {
  it("pins a wall time in the link's place", () => {
    const parsed = parseDebugAtUrl(
      `belfastsalah://debug/at?t=${LONDON}&loc=london`,
      null
    );
    expect(parsed).toEqual({
      kind: "pin",
      at: Date.parse("2027-03-08T18:30:00Z"),
      location: PrayerLocation.London,
    });
  });

  it("reads a wall time with no place in the fallback zone", () => {
    const parsed = parseDebugAtUrl(
      "belfastsalah://debug/at?t=2027-03-08T18:30",
      PrayerLocation.London
    );
    expect(parsed).toEqual({
      kind: "pin",
      at: Date.parse("2027-03-08T18:30:00Z"),
      location: null,
    });
  });

  it("clears when t is missing or empty, and ignores any other link", () => {
    expect(
      parseDebugAtUrl("belfastsalah://debug/at?loc=belfast", null)
    ).toEqual({ kind: "clear", location: PrayerLocation.Belfast });
    expect(parseDebugAtUrl("belfastsalah://debug/at?t=", null)).toEqual({
      kind: "clear",
      location: null,
    });
    expect(parseDebugAtUrl("belfastsalah://debug/at?t=nope", null)).toBeNull();
    expect(parseDebugAtUrl("https://example.com/debug/at?t=1", null)).toBeNull();
  });

  it("keeps an instant that already names its zone", () => {
    const at = parseWallClock("2027-03-08T18:30:00Z", "Pacific/Auckland");
    expect(at).toBe(Date.parse("2027-03-08T18:30:00Z"));
  });
});

describe("previewMarkerLabel", () => {
  it("names the pinned wall time", () => {
    const at = Date.parse("2027-03-08T18:30:00Z");
    expect(previewMarkerLabel(at, UK_TIME_ZONE)).toBe(
      "Previewing Mon 8 Mar 2027 18:30"
    );
  });
});

describe("debugPresets", () => {
  it("is one minute after Maghrib on 29 Ramadan and the eve of Eid al-Adha", async () => {
    const presets = await debugPresets(
      PrayerLocation.London,
      AsrMethod.Shafi
    );
    expect(presets.map((preset) => preset.id)).toEqual([
      "ramadan-29",
      "eid-adha-eve",
    ]);

    const calendar = defaultHijriCalendar(PrayerLocation.London);
    const expected = [
      { year: 1448, month: 9, day: 29 },
      { year: 1448, month: 12, day: 9 },
    ];
    for (const [index, preset] of presets.entries()) {
      const wanted = expected[index];
      const span = hijriMonthSpan(
        wanted.year,
        wanted.month,
        calendar,
        0
      );
      const gregorian = nextDay(span!.start, wanted.day - 1);
      const midday = zonedTime(
        gregorian.year,
        gregorian.month,
        gregorian.day,
        12 * 60,
        UK_TIME_ZONE
      );
      const times = await createPrayerTimes(
        PrayerLocation.London,
        AsrMethod.Shafi
      ).getDay(midday);
      expect(preset.at).toBe(times[Prayer.Maghrib].time.getTime() + 60_000);
      expect(
        hijriDate(
          {
            year: gregorian.year,
            month: gregorian.month,
            day: gregorian.day,
          },
          calendar,
          0
        )
      ).toEqual(wanted);
    }
  });
});

describe("the widget payload", () => {
  afterEach(async () => {
    await pinDebugMoment(null);
  });

  it("carries the pinned moment, and drops it when the clock is real", async () => {
    attachWidgetPreview();
    const settings = {
      ...getDefaultSettings(),
      location: PrayerLocation.London,
    };
    const plain = await buildWidgetPayload(
      settings,
      new Date("2026-02-15T10:00:00Z")
    );
    expect(plain?.previewAt).toBeUndefined();

    const at = Date.parse("2027-03-08T18:30:00Z");
    await pinDebugMoment(at);
    expect(pinnedAt()).toBe(at);
    const pinned = await buildWidgetPayload(settings, new Date(at));
    expect(pinned?.previewAt).toBe(at);
    expect(timetableZoneFor(PrayerLocation.London)).toBe(UK_TIME_ZONE);
  });
});
