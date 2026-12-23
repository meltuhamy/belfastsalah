// The places with their own authority's times (prayer-places): finding the
// nearest one, and the times the app shows for it.
import { describe, expect, it } from "vitest";
import { createPrayerTimes, AsrMethod, Prayer } from "./PrayerTimes";
import { isKnownLocation, isTurkish, locationName, locationTimeZone, timetableZoneFor } from "./PrayerTimeData";
import { nearestPlaceTo } from "./nearbyPlace";
import { migrateSettings } from "./settings";
import { defaultHijriCalendar } from "./hijri";
import { getZonedDateParts } from "./timeZone";
import { announcementPolicy } from "./announcements";
import { skyPlaceFor } from "./realSky";
import { printedAsr } from "./PrayerTimes";
import { authoritySourceNote, sameAsMethod } from "./authoritySource";
import { officialBadge } from "./placeLabels";

const utc = (d: Date) => d.toISOString().slice(11, 16);

describe("the nearest place", () => {
  it("is Jeddah's own place for a point in Jeddah", () => {
    const result = nearestPlaceTo(21.54, 39.17);
    expect(result.kind).toBe("found");
    expect(result.kind === "found" && result.place.id).toBe("saudi:74");
  });

  it("is London's own timetable in London", () => {
    const result = nearestPlaceTo(51.5073, -0.12755);
    expect(result.kind === "found" && result.place.id).toBe("london");
  });

  it("is a US point, calculated with ISNA's method", () => {
    const result = nearestPlaceTo(38.9072, -77.0369, "America/New_York");
    expect(result.kind === "found" && result.place.id).toBe("unitedstates:38.91,-77.04");
    expect(authoritySourceNote("unitedstates:38.91,-77.04")).toBe(
      "Times calculated at your location in United States with the Islamic Society of North America (ISNA) method."
    );
    expect(officialBadge("unitedstates:38.91,-77.04")).toBe("Calculated");
    expect(sameAsMethod({ authority: "unitedstates", key: "38.91,-77.04" })).toBe("isna");
  });

  it("is a UK city's own place, calculated, and still London's timetable near London", () => {
    const leeds = nearestPlaceTo(53.8, -1.55);
    expect(leeds.kind === "found" && leeds.place.id).toBe("uk:2644688");
    expect(locationName("uk:2644688")).toBe("Leeds");
    expect(authoritySourceNote("uk:2644688")).toBe("Times calculated for Leeds with the Moonsighting Committee method.");
    expect(officialBadge("uk:2644688")).toBe("Calculated");
    expect(officialBadge("saudi:74")).toBe("Official");
    const croydon = nearestPlaceTo(51.3762, -0.0982);
    expect(croydon.kind === "found" && croydon.place.id).toBe("london");
  });

  it("is a Pakistani town's own place, calculated, where Banuri has none, and Banuri's place near one", () => {
    // Gilgit is 203 km from Banuri's nearest place.
    const gilgit = nearestPlaceTo(35.92, 74.31, "Asia/Karachi");
    expect(gilgit.kind === "found" && gilgit.place.id).toBe("pakistan:1178338");
    expect(authoritySourceNote("pakistan:1178338")).toBe(
      "Times calculated for Gilgit with the University of Islamic Sciences, Karachi method."
    );
    expect(officialBadge("pakistan:1178338")).toBe("Calculated");
    expect(printedAsr("pakistan:1178338")).toBe(AsrMethod.Later);
    const lahore = nearestPlaceTo(31.5497, 74.3436, "Asia/Karachi");
    expect(lahore.kind === "found" && lahore.place.id).toBe("banuri:7488");
  });

  it("is none in Reykjavik, with how far the nearest is", () => {
    const result = nearestPlaceTo(64.15, -21.94);
    expect(result.kind).toBe("none");
    expect(result.kind === "none" && result.distanceKm).toBeGreaterThan(100);
  });
});

describe("an authority's place", () => {
  it("is a location the app knows, named and zoned as its authority has it", () => {
    expect(isKnownLocation("saudi:74")).toBe(true);
    expect(isKnownLocation("saudi:999999")).toBe(false);
    expect(locationName("saudi:74")).toBe("Jeddah");
    expect(locationTimeZone("saudi:74")).toBe("Asia/Riyadh");
    expect(timetableZoneFor("indonesia:195")).toBe("Asia/Jakarta");
    expect(skyPlaceFor("saudi:1001")).toEqual({ lat: 24.67, lon: 46.69 });
    // One printed Asr, the earlier; the later is worked out from it (MEL-429).
    expect(printedAsr("saudi:1001")).toBe(AsrMethod.Earlier);
    expect(authoritySourceNote("saudi:74")).toBe("Times as the Umm al-Qura calendar (Saudi Arabia) gives them for Jeddah.");
    expect(authoritySourceNote("london")).toBeNull();
  });

  it("shows Riyadh's published times, Isha two hours after Maghrib in Ramadan", async () => {
    const day = await createPrayerTimes("saudi:1001", AsrMethod.Earlier).getDay(new Date("2026-03-01T12:00:00Z"));
    expect(day.map(t => utc(t.time))).toEqual(["01:58", "03:16", "09:06", "12:27", "14:56", "16:56"]);
    expect(day.map(t => t.prayer)).toEqual([Prayer.Fajr, Prayer.Shuruq, Prayer.Duhr, Prayer.Asr, Prayer.Maghrib, Prayer.Isha]);
  });

  it("shows Dhaka's published times, with the Hanafi Asr the Foundation prints", async () => {
    expect(printedAsr("bangladesh:1185241")).toBe(AsrMethod.Later);
    const day = await createPrayerTimes("bangladesh:1185241", AsrMethod.Later).getDay(new Date("2026-03-01T12:00:00Z"));
    expect(day.map(t => utc(t.time))).toEqual(["23:07", "00:20", "06:14", "10:22", "12:05", "13:18"]);
    expect(authoritySourceNote("bangladesh:1185241")).toBe(
      "Times as the Islamic Foundation Bangladesh gives them for Dhaka."
    );
    expect(officialBadge("bangladesh:1185241")).toBe("Official");
  });

  it("shows Tashkent's published times, with the Hanafi Asr the Board prints", async () => {
    expect(printedAsr("uzbekistan:1512569")).toBe(AsrMethod.Later);
    const day = await createPrayerTimes("uzbekistan:1512569", AsrMethod.Later).getDay(new Date("2026-03-01T12:00:00Z"));
    expect(day.map(t => utc(t.time))).toEqual(["00:40", "01:53", "07:41", "11:29", "13:16", "14:28"]);
    expect(authoritySourceNote("uzbekistan:1512569")).toBe(
      "Times as the Muslim Board of Uzbekistan gives them for Tashkent."
    );
    expect(officialBadge("uzbekistan:1512569")).toBe("Official");
  });

  it("shows Berlin's published times from Germany's shared calendar", async () => {
    expect(printedAsr("germany:11002")).toBe(AsrMethod.Earlier);
    const day = await createPrayerTimes("germany:11002", AsrMethod.Earlier).getDay(new Date("2027-01-15T12:00:00Z"));
    expect(day.map(t => utc(t.time))).toEqual(["05:07", "07:03", "11:21", "13:06", "15:28", "17:11"]);
    expect(authoritySourceNote("germany:11002")).toBe(
      "Times as the German mosque associations’ shared calendar (DITIB, IGMG and others) gives them for Berlin."
    );
    expect(officialBadge("germany:11002")).toBe("Official");
  });

  it("calculates New Delhi with the Karachi method and Hanafi Asr", async () => {
    expect(printedAsr("india:1261481")).toBe(AsrMethod.Later);
    const day = await createPrayerTimes("india:1261481", AsrMethod.Later).getDay(new Date("2026-03-01T12:00:00Z"));
    expect(day.map(t => utc(t.time))).toEqual(["23:58", "01:16", "07:03", "11:12", "12:51", "14:09"]);
    expect(authoritySourceNote("india:1261481")).toBe(
      "Times calculated for New Delhi with the University of Islamic Sciences, Karachi method."
    );
    expect(officialBadge("india:1261481")).toBe("Calculated");
  });

  it("shows Kozhikode's published Kerala times, with Shafi'i Asr", async () => {
    expect(printedAsr("kerala:1265873")).toBe(AsrMethod.Earlier);
    const day = await createPrayerTimes("kerala:1265873", AsrMethod.Earlier).getDay(new Date("2026-03-01T12:00:00Z"));
    expect(day.map(t => utc(t.time))).toEqual(["23:54", "01:12", "07:12", "10:32", "13:10", "14:19"]);
    expect(authoritySourceNote("kerala:1265873")).toBe(
      "Times as the AzanTimes Kerala (Dr. Musthafa Darimi Nizami Karippur) gives them for Kozhikode."
    );
    expect(officialBadge("kerala:1265873")).toBe("Official");
  });

  it("reads the day in the place's own zone: Jakarta's Fajr is on the UTC day before", async () => {
    const jakarta = createPrayerTimes("indonesia:195", AsrMethod.Earlier);
    // 03:00 in Jakarta on 2 December is 20:00 UTC on the 1st.
    const day = await jakarta.getDay(new Date("2026-12-01T20:00:00Z"));
    expect(day[Prayer.Fajr].time.toISOString().slice(0, 10)).toBe("2026-12-01");
    expect(day[Prayer.Duhr].time.toISOString().slice(0, 10)).toBe("2026-12-02");
    const next = await jakarta.getNext(new Date("2026-12-01T20:00:00Z"));
    expect(next.prayer).toBe(Prayer.Fajr);
    expect(next.time.getTime()).toBeGreaterThan(Date.parse("2026-12-01T20:00:00Z"));
  });

  it("reads every day in its own zone at UTC+12 and beyond: Auckland's month and next Fajr", async () => {
    // New Zealand is UTC+13 in January: UTC's midday is already the next day there.
    const zone = "Pacific/Auckland";
    const auckland = createPrayerTimes("world-nz:-36.85,174.76", AsrMethod.Earlier);
    const month = await auckland.getMonth(0, 2027);
    expect(month).toHaveLength(31);
    month.forEach((day, i) => {
      for (const time of day) expect(getZonedDateParts(time.time, zone)).toEqual({ year: 2027, month: 1, day: i + 1 });
    });
    // After the 11th's Isha, the next prayer is the 12th's Fajr, not the 13th's.
    const next = await auckland.getNext(new Date(month[10][Prayer.Isha].time.getTime() + 60_000));
    expect(next.prayer).toBe(Prayer.Fajr);
    expect(getZonedDateParts(next.time, zone)).toEqual({ year: 2027, month: 1, day: 12 });
    const prev = await auckland.getPrev(new Date(month[11][Prayer.Fajr].time.getTime() - 60_000));
    expect(getZonedDateParts(prev.time, zone)).toEqual({ year: 2027, month: 1, day: 11 });
  });

  it("is Turkish for Diyanet's districts, as Istanbul is", () => {
    expect(isTurkish("diyanet:9560")).toBe(true);
    expect(isTurkish("istanbul")).toBe(true);
    expect(isTurkish("saudi:74")).toBe(false);
    expect(defaultHijriCalendar("diyanet:9560")).toBe("diyanet");
    expect(defaultHijriCalendar("saudi:74")).toBe("umalqura");
    expect(announcementPolicy("diyanet:9560")).toBe("calculated");
    expect(announcementPolicy("saudi:74")).toBe("sighting");
  });

  it("is kept in settings, and a place this version does not know is dropped", () => {
    expect(migrateSettings({ location: "saudi:74" }).location).toBe("saudi:74");
    expect(migrateSettings({ location: "nowhere:1" }).location).toBeNull();
    expect(migrateSettings({ location: "istanbul" }).location).toBe("istanbul");
  });
});
