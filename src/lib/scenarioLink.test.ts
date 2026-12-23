import { setupFromLink } from "./scenarioLink";
import { getDefaultSettings } from "./settings";

describe("setupFromLink", () => {
  it("sets up a link's place with everything else the defaults", () => {
    expect(setupFromLink("?location=istanbul&at=2026-11-27T17:44")).toEqual({
      ...getDefaultSettings(),
      location: "istanbul",
      timeZoneNoticeSeen: true,
    });
  });

  it("takes any other setting the link names", () => {
    expect(
      setupFromLink(
        "?location=london&theme=light&asrMethod=later&timeFormat=12" +
          "&hijriDates=hijri-first&hijriCalendar=diyanet&hijriDayStart=midnight" +
          "&hijriAdjustment=-1&notify=true&keepAwake=true" +
          "&showTimesInDeviceZone=true&timeZoneNoticeSeen=false"
      )
    ).toEqual({
      ...getDefaultSettings(),
      location: "london",
      theme: "light",
      asrMethod: "later",
      timeFormat: "12",
      hijriDates: "hijri-first",
      hijriCalendar: "diyanet",
      hijriDayStart: "midnight",
      hijriAdjustment: -1,
      notify: true,
      keepAwake: true,
      showTimesInDeviceZone: true,
      timeZoneNoticeSeen: false,
    });
  });

  it("ignores values a setting cannot take", () => {
    expect(
      setupFromLink(
        "?location=london&theme=pink&timeFormat=13&hijriAdjustment=3&notify=yes&reminders=x"
      )
    ).toEqual({ ...getDefaultSettings(), location: "london", timeZoneNoticeSeen: true });
  });

  it("keeps a later Asr anywhere: one printed Asr is moved for it (MEL-429)", () => {
    expect(setupFromLink("?location=istanbul&asrMethod=later")?.asrMethod).toBe("later");
    expect(setupFromLink("?location=belfast&asrMethod=later")?.asrMethod).toBe("later");
  });

  it("reads a link's Asr by the names it had before MEL-429", () => {
    expect(setupFromLink("?location=london&asrMethod=hanafi")?.asrMethod).toBe("later");
    expect(setupFromLink("?location=london&asrMethod=shafi")?.asrMethod).toBe("earlier");
  });

  it("leaves any other link to setup", () => {
    expect(setupFromLink("")).toBeNull();
    expect(setupFromLink("?location=paris")).toBeNull();
    expect(setupFromLink("?theme=skyV2")).toBeNull();
  });
});
