import { readFileSync, readdirSync } from "node:fs";
import { POINT_COUNTRIES, computeDay, createPrayerPlaces } from "prayer-places";
import { CalculationMethod, Coordinates, Madhab, PrayerTimes as AdhanTimes } from "adhanfork";
import { AsrMethod, PrayerLocation, defaultAsr, printedAsr } from "./PrayerTimes";

// Which Asr each authority prints (MEL-429), read from its own data: for each
// of a few places and a day in every month, the Asr prayer-places reproduces
// from the published tables is nearer one of the two shadow rules by tens of
// minutes. printedAsr has to agree, or the switch would move the wrong one.
const PACKS = "node_modules/prayer-places/packs";

// adhan reads the date from the Date's local calendar, so it is built from
// local parts: the same day in every zone the tests run in.
function nearer(place: { latitude: number; longitude: number }, date: Date, asr: Date): AsrMethod | "either" {
  const at = (madhab: typeof Madhab.Shafi | typeof Madhab.Hanafi) => {
    const params = CalculationMethod.MuslimWorldLeague();
    params.madhab = madhab;
    // In polar day or night (Svalbard, Greenland), the nearest latitude with a sunrise and sunset, as the methods do.
    params.polarCircleResolution = "AqrabBalad";
    return new AdhanTimes(new Coordinates(place.latitude, place.longitude), date, params).asr.getTime();
  };
  // Near the polar night the sun barely clears the horizon and the two rules fall minutes apart: no telling.
  if (Math.abs(at(Madhab.Hanafi) - at(Madhab.Shafi)) < 10 * 60_000) return "either";
  const earlier = Math.abs(asr.getTime() - at(Madhab.Shafi));
  const later = Math.abs(asr.getTime() - at(Madhab.Hanafi));
  return earlier < later ? AsrMethod.Earlier : AsrMethod.Later;
}

describe("printedAsr", () => {
  const packs = readdirSync(PACKS).map((file) => JSON.parse(readFileSync(`${PACKS}/${file}`, "utf8")));

  it.each(packs.map((pack) => [pack.authority, pack]))("names the Asr %s prints", (_, pack) => {
    const year = pack.published?.[0] ? Number(pack.published[0][0].slice(0, 4)) : 2026;
    for (const place of pack.places.slice(0, 3)) {
      const location = `${pack.authority}:${place.key}` as PrayerLocation;
      for (let month = 1; month <= 12; month++) {
        const day = computeDay(pack, place, `${year}-${String(month).padStart(2, "0")}-15`);
        const asr = nearer(place, new Date(year, month - 1, 15), day.times.asr);
        if (asr !== "either") expect(asr).toBe(printedAsr(location));
      }
    }
  });

  // Countries with no places at all have no pack to read above: their method at the middle of the country.
  const points = createPrayerPlaces({ loadPack: () => Promise.reject(new Error("no pack")) });
  it.each(POINT_COUNTRIES.filter((c) => c.noPack).map((c) => [c.authority, c] as const))(
    "names the Asr %s's method gives",
    async (authority, { bounds: [south, west, north, east] }) => {
      const place = { latitude: (south + north) / 2, longitude: (west + east) / 2 };
      const location = `${authority}:${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}` as PrayerLocation;
      for (let month = 1; month <= 12; month++) {
        const day = await points.timesFor(location, `2026-${String(month).padStart(2, "0")}-15`);
        const asr = nearer(place, new Date(2026, month - 1, 15), day.times.asr);
        if (asr !== "either") expect(asr).toBe(printedAsr(location));
      }
    }
  );

  it("says London prints both, and starts it on the earlier", () => {
    expect(printedAsr(PrayerLocation.London)).toBe("both");
    expect(defaultAsr(PrayerLocation.London)).toBe(AsrMethod.Earlier);
  });

  it("starts Pakistan's, Kazakhstan's, Bangladesh's and Uzbekistan's places on the later, Diyanet's on the earlier", () => {
    expect(defaultAsr("banuri:7537" as PrayerLocation)).toBe(AsrMethod.Later);
    expect(defaultAsr("kazakhstan:72" as PrayerLocation)).toBe(AsrMethod.Later);
    expect(defaultAsr("bangladesh:1185241" as PrayerLocation)).toBe(AsrMethod.Later);
    expect(defaultAsr("uzbekistan:1512569" as PrayerLocation)).toBe(AsrMethod.Later);
    expect(defaultAsr("pakistan:1178338" as PrayerLocation)).toBe(AsrMethod.Later);
    expect(defaultAsr("india:1261481" as PrayerLocation)).toBe(AsrMethod.Later);
    expect(defaultAsr("kerala:1265873" as PrayerLocation)).toBe(AsrMethod.Earlier);
    expect(defaultAsr(PrayerLocation.Istanbul)).toBe(AsrMethod.Earlier);
    expect(defaultAsr(PrayerLocation.Belfast)).toBe(AsrMethod.Earlier);
  });
});
