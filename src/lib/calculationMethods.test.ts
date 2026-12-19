import { describe, expect, it } from "vitest";
import { AsrMethod, PrayerLocation, createPrayerTimes } from "./PrayerTimes";
import { calculateDay, laterAsrDelay, methodName, officialSource } from "./calculationMethods";

const JEDDAH = "saudi:74" as PrayerLocation;
const at = (d: Date, zone: string) =>
  d.toLocaleTimeString("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" });

describe("calculation methods", () => {
  it("names a place's official source", () => {
    expect(officialSource(PrayerLocation.London)).toBe("London Unified Prayer Timetable");
    expect(methodName("official", PrayerLocation.Istanbul)).toBe("Diyanet (Turkey)");
    expect(methodName("mwl", PrayerLocation.London)).toBe("Muslim World League");
  });

  it.each(["2026-03-10", "2026-05-10"])("calculates Umm al-Qura at Jeddah within two minutes of Saudi Arabia's own times on %s", async (iso) => {
    // 10 March 2026 is in Ramadan, when Isha is two hours after Maghrib.
    const day = new Date(`${iso}T12:00:00Z`);
    const official = await createPrayerTimes(JEDDAH, AsrMethod.Earlier).getDay(day);
    const calculated = calculateDay(JEDDAH, "ummalqura", false, day);
    official.forEach((time, i) => {
      expect(Math.abs(time.time.getTime() - calculated[i].getTime())).toBeLessThanOrEqual(2 * 60_000);
    });
  });

  it("puts later Asr later, and only Asr moves", async () => {
    const day = new Date("2026-06-21T12:00:00Z");
    const earlier = await createPrayerTimes(PrayerLocation.London, AsrMethod.Earlier, "mwl").getDay(day);
    const later = await createPrayerTimes(PrayerLocation.London, AsrMethod.Later, "mwl").getDay(day);
    expect(later[3].time.getTime() - earlier[3].time.getTime()).toBeGreaterThan(60 * 60_000);
    expect(later.map((t) => t.time)).toEqual(
      earlier.map((t, i) => (i === 3 ? later[3].time : t.time))
    );
  });

  it("reads the day in the place's own calendar", () => {
    // 22:30 in London on 9 March is already 03:30 on 10 March in Almaty.
    const fajr = calculateDay("kazakhstan:72" as PrayerLocation, "mwl", false, new Date("2026-03-09T22:30:00Z"))[0];
    // Muslim World League's 18° Fajr: 17 minutes before Kazakhstan's own 04:56.
    expect(at(fajr, "Asia/Almaty")).toBe("04:39");
    expect(fajr.toISOString()).toBe("2026-03-09T23:39:00.000Z");
  });
});

describe("later Asr for official times that print one Asr", () => {
  it.each(["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"])(
    "moves London's first Asr to within two minutes of its printed later Asr on %s",
    async (iso) => {
      // London prints both, so it checks the rule used everywhere else.
      const day = new Date(`${iso}T12:00:00Z`);
      const printed = await createPrayerTimes(PrayerLocation.London, AsrMethod.Later).getDay(day);
      const first = await createPrayerTimes(PrayerLocation.London, AsrMethod.Earlier).getDay(day);
      const moved = first[3].time.getTime() + laterAsrDelay(PrayerLocation.London, first[3].time);
      expect(Math.abs(moved - printed[3].time.getTime())).toBeLessThanOrEqual(2 * 60_000);
    }
  );

  it("moves only Asr for Istanbul", async () => {
    const day = new Date("2026-03-10T12:00:00Z");
    const earlier = await createPrayerTimes(PrayerLocation.Istanbul, AsrMethod.Earlier).getDay(day);
    const later = await createPrayerTimes(PrayerLocation.Istanbul, AsrMethod.Later).getDay(day);
    const delay = later[3].time.getTime() - earlier[3].time.getTime();
    expect(delay).toBeGreaterThan(30 * 60_000);
    expect(delay).toBeLessThan(80 * 60_000);
    expect(later.filter((_, i) => i !== 3).map((t) => t.time)).toEqual(earlier.filter((_, i) => i !== 3).map((t) => t.time));
  });
});

describe("the earlier Asr for official times that print the later", () => {
  it("moves Almaty's printed later Asr back, and nothing else", async () => {
    // Kazakhstan's tables print the later Asr (MEL-429).
    const almaty = "kazakhstan:72" as PrayerLocation;
    const day = new Date("2026-03-10T06:00:00Z");
    const later = await createPrayerTimes(almaty, AsrMethod.Later).getDay(day);
    const earlier = await createPrayerTimes(almaty, AsrMethod.Earlier).getDay(day);
    const gap = later[3].time.getTime() - earlier[3].time.getTime();
    expect(gap).toBe(laterAsrDelay(almaty, later[3].time));
    expect(gap).toBeGreaterThan(30 * 60_000);
    expect(earlier.filter((_, i) => i !== 3).map((t) => t.time)).toEqual(later.filter((_, i) => i !== 3).map((t) => t.time));
  });
});
