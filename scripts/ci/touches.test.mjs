import { touches } from "./touches.mjs";

describe("touches", () => {
  it("counts each phone's own project for that phone only", () => {
    expect(touches("android", ["android/app/build.gradle"])).toBe(true);
    expect(touches("ios", ["android/app/build.gradle"])).toBe(false);
    expect(touches("ios", ["ios/App/PrayerWidgets/PrayerTimeline.swift"])).toBe(true);
    expect(touches("android", ["ios/App/PrayerWidgets/PrayerTimeline.swift"])).toBe(false);
    expect(touches("ios", ["scripts/ios/boot-simulator.sh"])).toBe(true);
    expect(touches("android", [".github/workflows/android-device-tests.yml"])).toBe(true);
  });

  it("counts what both phones' tests read or are built with", () => {
    for (const file of [
      "fixtures/widget-payload/london-2026-01-15.json",
      "package-lock.json",
      "package.json",
      "capacitor.config.ts",
      ".github/workflows/ci.yml",
      ".github/actions/setup/action.yml",
      "scripts/ci/touches.mjs",
    ]) {
      expect(touches("android", [file])).toBe(true);
      expect(touches("ios", [file])).toBe(true);
    }
  });

  it("leaves out the web app, its tests and the docs", () => {
    const web = [
      "src/components/PrayerDayCard.tsx",
      "src/lib/widgetPayload.ts",
      "e2e/home-page.spec.ts",
      "CLAUDE.md",
      "scripts/release/version.mjs",
      ".github/workflows/release.yml",
    ];
    expect(touches("android", web)).toBe(false);
    expect(touches("ios", web)).toBe(false);
  });
});
