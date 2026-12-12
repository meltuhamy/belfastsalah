import { buildWidgetPayload } from "./widgetPayload";
import { PrayerLocation } from "./PrayerTimes";
import { getDefaultSettings } from "./settings";

// An engine without Umm al-Qura counts no Hijri date, so the widgets are
// sent the Gregorian date's parts alone and show only it (MEL-394).
vi.mock("./hijri", async (original) => ({
  ...(await original<typeof import("./hijri")>()),
  supportsHijri: () => false,
}));

it("Should send no Hijri dates from an engine without Umm al-Qura", async () => {
  const payload = (await buildWidgetPayload(
    { ...getDefaultSettings(), location: PrayerLocation.London },
    new Date("2026-02-15T10:00:00Z")
  ))!;
  expect(payload.days.length).toBeGreaterThan(1);
  for (const day of payload.days) {
    expect(day.dates.length).toBeGreaterThan(0);
    for (const dates of day.dates) {
      expect(dates.hijri).toBeUndefined();
      expect(dates.hijriYear).toBeUndefined();
    }
  }
  expect(payload.days[0].dates[0]).toEqual({
    weekday: "Sun",
    gregorian: "15 Feb",
    gregorianYear: "2026",
  });
  expect(payload.days[0].dateLabel).toEqual("Sun 15 Feb");
  expect(payload.notices).toBeUndefined();
});
