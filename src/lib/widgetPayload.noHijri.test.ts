import { buildWidgetPayload } from "./widgetPayload";
import { PrayerLocation } from "./PrayerTimes";
import { getDefaultSettings } from "./settings";

// An engine without Umm al-Qura counts no Hijri date, so the widgets are
// sent none and show the Gregorian date alone (MEL-394).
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
  expect(payload.days.every((d) => d.dates === undefined)).toBe(true);
  expect(payload.days[0].dateLabel).toEqual("Sun 15 Feb");
});
