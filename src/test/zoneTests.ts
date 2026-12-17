/**
 * The test files that read the local time, which `npm run test:zones` runs
 * under every zone in TEST_ZONES (vite.config.ts). Every other file runs
 * under London alone: it gives the same answer anywhere, and running it six
 * times cost a minute of CI for nothing (MEL-424).
 *
 * Kept honest by `zoneWatch.ts`: a file that reads the local time and is
 * not listed here fails, whatever zone it runs in, so a test that comes to
 * depend on the zone cannot quietly lose the other five.
 */
export const ZONE_TESTS: ReadonlyArray<string> = [
  "src/App.androidReminders.test.tsx",
  "src/App.foregroundReminders.test.tsx",
  "src/App.test.tsx",
  "src/components/SettingsList.battery.test.tsx",
  "src/components/SettingsList.exactAlarm.test.tsx",
  "src/lib/PrayerTimes.test.ts",
  "src/lib/announcements.test.ts",
  "src/lib/calculationMethods.test.ts",
  "src/lib/authorityPlaces.test.ts",
  "src/lib/debugDayPreview.test.ts",
  "src/lib/istanbulCalculation.test.ts",
  "src/lib/londonCalculation.test.ts",
  "src/lib/londonCalculationCache.test.ts",
  "src/lib/nativeReminders.test.ts",
  "src/lib/notifications.test.ts",
  "src/lib/previewClock.test.ts",
  "src/lib/realSky.fixture.test.ts",
  "src/lib/realSky.test.ts",
  "src/lib/reminderPayload.fixture.test.ts",
  "src/lib/reminderPayload.test.ts",
  "src/lib/reminderSchedule.test.ts",
  "src/lib/sky.test.ts",
  // The year-long contrast sweeps read the local time too, but give the
  // same answer in every zone and take a minute, so they skip themselves
  // outside London.
  "src/lib/sky.year.belfast.test.ts",
  "src/lib/sky.year.istanbul.test.ts",
  "src/lib/sky.year.london.test.ts",
  "src/lib/sky.year.london2076.test.ts",
  "src/lib/sky.year.londonLater.test.ts",
  "src/lib/printedAsr.test.ts",
  "src/lib/widgetPayload.fixture.test.ts",
  "src/lib/widgetPayload.noHijri.test.ts",
  "src/lib/widgetPayload.test.ts",
  "src/lib/widgets.test.ts",
  "src/pages/SetupPage.test.tsx",
];
