// @vitest-environment jsdom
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
import { setDebugMode } from "./debugMode";
import {
  attachWidgetPreview,
  debugPresets,
  handleDebugAtUrl,
  parseDebugAtUrl,
  parseWallClock,
  pinDebugMoment,
  previewMarkerLabel,
  setPreviewEngaged,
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

  it("reads an offset written with a bare +, which the query decodes as a space", () => {
    const parsed = parseDebugAtUrl(
      "belfastsalah://debug/at?t=2027-03-08T21:30+03:00",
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
      AsrMethod.Earlier
    );
    expect(presets.map((preset) => preset.id)).toEqual([
      "london-ramadan-ask",
      "london-dhul-qadah",
      "london-adha-eve",
      "istanbul-eid",
      // 18:30 is not the same instant as a minute after Maghrib, so the
      // place's own 29 Ramadan stays. The eve is the same instant as
      // london-adha-eve, so it is not listed twice.
      "ramadan-29",
    ]);
    expect(presets.find((preset) => preset.id === "london-ramadan-ask")?.at).toBe(
      parseWallClock("2027-03-08T18:30", UK_TIME_ZONE)
    );

    const calendar = defaultHijriCalendar(PrayerLocation.London);
    const expected = [{ id: "ramadan-29", year: 1448, month: 9, day: 29 }];
    for (const wanted of expected) {
      const preset = presets.find((item) => item.id === wanted.id);
      expect(preset).toBeDefined();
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
        AsrMethod.Earlier
      ).getDay(midday);
      expect(preset!.at).toBe(times[Prayer.Maghrib].time.getTime() + 60_000);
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
      ).toEqual({ year: wanted.year, month: wanted.month, day: wanted.day });
    }
  });
});

const LINK = "belfastsalah://debug/at?t=2027-03-08T18:30&loc=london";

describe("the deep link and debug mode", () => {
  afterEach(async () => {
    await setDebugMode(true);
    await pinDebugMoment(null);
    await setDebugMode(false);
  });

  it("does nothing while debug mode is off", async () => {
    await setDebugMode(false);
    const settings = {
      ...getDefaultSettings(),
      location: PrayerLocation.London,
    };
    const applied = await handleDebugAtUrl(LINK, {
      current: {
        getSettings: () => settings,
        setLocation: async () => {
          throw new Error("the link must not change the place");
        },
        onChange: () => {},
      },
    });
    expect(applied).toBe(false);
    expect(pinnedAt()).toBeNull();
    expect(settings.location).toBe(PrayerLocation.London);
  });

  it("pins once debug mode is on, and stops when debug mode is disengaged", async () => {
    await setDebugMode(true);
    const settings = {
      ...getDefaultSettings(),
      location: PrayerLocation.Belfast as PrayerLocation,
    };
    const applied = await handleDebugAtUrl(LINK, {
      current: {
        getSettings: () => settings,
        setLocation: async (location) => {
          settings.location = location;
        },
        onChange: () => {},
      },
    });
    expect(applied).toBe(true);
    expect(pinnedAt()).toBe(Date.parse("2027-03-08T18:30:00Z"));
    expect(settings.location).toBe(PrayerLocation.London);
    setPreviewEngaged(false);
    expect(pinnedAt()).toBeNull();
    setPreviewEngaged(true);
    expect(pinnedAt()).toBe(Date.parse("2027-03-08T18:30:00Z"));
  });
});

describe("the widget payload", () => {
  afterEach(async () => {
    await setDebugMode(true);
    await pinDebugMoment(null);
    await setDebugMode(false);
  });

  it("carries the pinned moment, and drops it when the clock is real", async () => {
    await setDebugMode(true);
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
