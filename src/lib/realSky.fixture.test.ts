import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AsrMethod, PrayerLocation, createPrayerTimes } from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import { shiftZonedDay } from "./timeZone";
import {
  GIVE_CAP,
  dimFor,
  SKY_LOOK,
  skyPlaceFor,
  SUN_CEILING,
  apca,
  apcaLuminance,
  chooseTone,
  contrastOn,
  giveNeeded,
  givenWay,
  skyMoment,
  skyTimesFor,
  underCeiling,
  discElFor,
} from "./realSky";
import { SUN_SINK_EASES } from "./sunSink";

/**
 * What Sky V2's model says through a whole day, for the widgets' ports of
 * realSky.ts to be checked against (MEL-377), as fixtures/widget-payload is
 * for the payload. Written by the real model:
 *
 *   UPDATE_FIXTURES=1 npx vitest run realSky.fixture
 *
 * Every ten minutes from the day's midnight to the next, and every minute
 * through the hour before Fajr and the hour after Shuruq, where the dawn and
 * the disc's lift change fastest. Instants are UTC milliseconds, so the files
 * do not depend on the zone the suite runs in. The columns are the six
 * dots of a 380px card with 16px margins.
 */

const DIR = join(__dirname, "../../fixtures/real-sky");
const MINUTE = 60_000;
const COLUMNS = [0, 1, 2, 3, 4, 5].map((i) => (16 + ((i + 0.5) / 6) * 348) / 380);

const FIXTURES: Array<[string, PrayerLocation, string]> = [
  ["istanbul-2026-11-27.json", PrayerLocation.Istanbul, "2026-11-27"],
  ["london-2026-01-15.json", PrayerLocation.London, "2026-01-15"],
  ["london-2026-06-21.json", PrayerLocation.London, "2026-06-21"],
];

const round = (x: number) => Math.round(x * 1e6) / 1e6;

describe("real sky fixtures", () => {
  for (const [file, location, date] of FIXTURES) {
    it(`${file} is what realSky.ts says`, async () => {
      const times = createPrayerTimes(location, AsrMethod.Earlier);
      const zone = timetableZoneFor(location);
      const midday = new Date(`${date}T12:00:00Z`);
      const [y, t, n] = await Promise.all([
        times.getDay(shiftZonedDay(midday, zone, -1)),
        times.getDay(midday),
        times.getDay(shiftZonedDay(midday, zone, 1)),
      ]);
      const sky = skyTimesFor(y, t, n);
      const from = sky.fajr - ((sky.fajr - sky.prevIsha) / 2);
      const to = sky.isha + (sky.nextFajr - sky.isha) / 2;
      const at = new Set<number>();
      for (let x = Math.ceil(from / (10 * MINUTE)) * 10 * MINUTE; x <= to; x += 10 * MINUTE) at.add(x);
      for (let x = sky.fajr - 60 * MINUTE; x <= sky.fajr + 10 * MINUTE; x += MINUTE) at.add(x);
      for (let x = sky.shuruq - 5 * MINUTE; x <= sky.shuruq + 65 * MINUTE; x += MINUTE) at.add(x);
      const samples = [...at].sort((a, b) => a - b).map((now) => {
        const m = skyMoment(now, sky, skyPlaceFor(location), COLUMNS);
        return {
          t: now,
          el: round(m.sun.el),
          discEl: round(m.sun.discEl),
          az: round(m.sun.az),
          trueEl: round(m.sun.trueEl),
          bearing: round(m.bearing),
          exposure: round(m.exposure),
          fajrAge: round(m.fajrAge),
          dusk: round(m.dusk),
          stars: round(m.stars),
        };
      });
      const json =
        JSON.stringify(
          { location, place: skyPlaceFor(location), look: SKY_LOOK, columns: COLUMNS.map(round), times: sky, samples },
          null,
          1
        ) + "\n";
      const path = join(DIR, file);
      if (process.env.UPDATE_FIXTURES) writeFileSync(path, json);
      expect(existsSync(path), `${file} is missing; run with UPDATE_FIXTURES=1`).toBe(true);
      expect(readFileSync(path, "utf8"), `${file} is out of date; run with UPDATE_FIXTURES=1 and check the diff`).toEqual(json);
    });
  }

  // The disc under its ceiling (MEL-405), for the widgets' ports
  // (RealSky.underCeiling on both): discs of every size, low and high, under
  // skies from a one-row widget's few degrees to the card's.
  it("ceiling.json is what realSky.ts says", () => {
    const samples = [1.6, 2.4, 4, 6].flatMap((radius) =>
      [6, 12, 20, 30, 45].flatMap((ceiling) =>
        [-3, 0, 2, 4, 6, 8, 10, 15, 25, 40, 60].map((discEl) => ({
          discEl,
          radius,
          ceiling,
          shown: round(underCeiling(discEl, radius, ceiling)),
        }))
      )
    );
    const json = JSON.stringify({ share: SUN_CEILING, samples }, null, 1) + "\n";
    const path = join(DIR, "ceiling.json");
    if (process.env.UPDATE_FIXTURES) writeFileSync(path, json);
    expect(existsSync(path), "ceiling.json is missing; run with UPDATE_FIXTURES=1").toBe(true);
    expect(readFileSync(path, "utf8"), "ceiling.json is out of date; run with UPDATE_FIXTURES=1").toEqual(json);
  });

  // How the disc rises after Shuruq and sinks before Maghrib (MEL-405,
  // sunSink.ts), for the widgets' ports (RealSky.discElFor on both): the
  // disc's height over a sun lit at 0 degrees, every way of sinking, at
  // minutes through the morning and the afternoon. Times are made up and
  // round; only Shuruq, Duhr and Maghrib matter.
  it("sink.json is what realSky.ts says", () => {
    const hour = 3_600_000;
    const times = {
      prevIsha: 0, fajr: 5 * hour, shuruq: 7 * hour, duhr: 12 * hour, asr: 14 * hour,
      maghrib: 16 * hour, isha: 18 * hour, nextFajr: 29 * hour,
    };
    const offsets = [-1, 0, 0.25, 0.5, 1, 2, 3, 4.5, 5, 6, 10, 30, 61, 90];
    const at = [
      ...offsets.map((m) => times.shuruq + m * MINUTE),
      times.duhr - 10 * MINUTE, times.duhr + 20 * MINUTE, times.duhr + 61 * MINUTE,
      times.asr,
      ...offsets.map((m) => times.maghrib - m * MINUTE),
    ];
    const samples = [1.6, 4].flatMap((radius) =>
      [0, 10, 60, 300].flatMap((seconds) =>
        SUN_SINK_EASES.filter((e) => seconds > 0 || e.id === "smooth").flatMap(({ id: ease }) =>
          at.map((t) => ({
            t,
            radius,
            seconds,
            ease,
            discEl: round(discElFor(t, times, 0, radius, { seconds, ease })),
          }))
        )
      )
    );
    const json = JSON.stringify({ times, samples }, null, 1) + "\n";
    const path = join(DIR, "sink.json");
    if (process.env.UPDATE_FIXTURES) writeFileSync(path, json);
    expect(existsSync(path), "sink.json is missing; run with UPDATE_FIXTURES=1").toBe(true);
    expect(readFileSync(path, "utf8"), "sink.json is out of date; run with UPDATE_FIXTURES=1").toEqual(json);
  });

  // The text rule, for the widgets' ports (SeaText.kt, SeaText in
  // SeaSky.swift): APCA, the give-way, the colour and the give each group
  // needs, over backgrounds from black to white through the sky's colours.
  it("text.json is what realSky.ts says", () => {
    const round = (x: number) => Math.round(x * 1e6) / 1e6;
    const grey = (v: number) => "#" + v.toString(16).padStart(2, "0").repeat(3);
    const swatches = [
      ...[0, 16, 40, 72, 100, 128, 150, 172, 196, 220, 255].map(grey),
      "#0b1026", "#1d2b53", "#38598b", "#6f9bd1", "#a9c8ea", "#dbe9f6",
      "#f3c27a", "#e0703a", "#8a2d3b", "#4a2a4f", "#ffe9b0", "#9fb8c8",
    ];
    const apcaSamples = swatches.flatMap((bg) =>
      [0, 1].map((text) => ({ bg, text, lc: round(apca(text, apcaLuminance(bg))) }))
    );
    const givenSamples = [0.02, 0.1, 0.15, 0.2, 0.24, 0.4, 0.8].flatMap((bg) =>
      (["black", "white"] as const).flatMap((tone) =>
        [0.25, 0.55, 1].map((give) => ({ tone, bg, give, got: round(givenWay(tone, bg, give)) }))
      )
    );
    // Groups of pixels as a widget judges them: a band of the sky's colours.
    const groups = [
      ["#0b1026", "#1d2b53", "#38598b"],
      ["#38598b", "#6f9bd1", "#a9c8ea"],
      ["#6f9bd1", "#a9c8ea", "#dbe9f6", "#ffffff"],
      ["#f3c27a", "#e0703a", "#8a2d3b"],
      ["#4a2a4f", "#8a2d3b", "#e0703a"],
      ["#9fb8c8", "#ffe9b0", "#dbe9f6"],
      ["#000000", "#ffffff"],
    ].map((colours) => colours.flatMap((c) => Array(7).fill(round(apcaLuminance(c)))).sort((a, b) => a - b));
    const choose = 0.275;
    const groupSamples = groups.map((lums) => ({
      lums,
      contrast: contrastOn(lums, lums, 0),
      chosenOn: contrastOn(lums, lums, choose),
      give: {
        black: round(giveNeeded((g) => contrastOn(lums, lums, g).black)),
        white: round(giveNeeded((g) => contrastOn(lums, lums, g).white)),
      },
    }));
    const pairs = groups.flatMap((a, i) =>
      groups.slice(i + 1).map((b, j) => ({
        groups: [i, i + 1 + j],
        tone: chooseTone(
          [a, b].map((lums, k) => ({ contrast: contrastOn(lums, lums, choose), weight: k + 1 })),
          null
        ),
      }))
    );
    const roundContrast = (c: { black: number; white: number }) => ({ black: round(c.black), white: round(c.white) });
    const json =
      JSON.stringify(
        {
          giveCap: GIVE_CAP,
          choose,
          apca: apcaSamples,
          givenWay: givenSamples,
          groups: groupSamples.map((g) => ({
            ...g,
            contrast: roundContrast(g.contrast),
            chosenOn: roundContrast(g.chosenOn),
          })),
          pairs,
          dim: [0, 60, 74.9, 75, 89.9, 90, 106].map((lowest) => ({ lowest, dim: dimFor(lowest) })),
        },
        null,
        1
      ) + "\n";
    const path = join(DIR, "text.json");
    if (process.env.UPDATE_FIXTURES) writeFileSync(path, json);
    expect(existsSync(path), "text.json is missing; run with UPDATE_FIXTURES=1").toBe(true);
    expect(readFileSync(path, "utf8"), "text.json is out of date; run with UPDATE_FIXTURES=1").toEqual(json);
  });
});
