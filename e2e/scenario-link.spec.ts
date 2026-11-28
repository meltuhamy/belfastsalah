import { test, expect } from "@playwright/test";
import { PRAYER_STRIP, pinDate } from "./support/app";

// A web preview's scenario link (scripts/preview/deploy.mjs), opened on a
// browser that has never set the app up: it opens on what it shows, not on
// setup, and the app is set up for that place (scenarioLink.ts).

test("opens on the preview, not on setup, and sets up the link's place", async ({ page }) => {
  await pinDate(page, "2026-11-27T12:00:00Z");
  await page.goto("/settings/debug/day-card?location=istanbul&theme=skyV2&at=2026-11-27T17:44&speed=0");
  await expect(page.getByTestId("preview-time")).toHaveText("17:44:00");
  await expect(page.getByRole("button", { name: "Done" })).toHaveCount(0);

  // Settings are written through a 500ms debounce: wait until they are in
  // storage, however long a busy machine takes.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("CapacitorStorage.settings")))
    .toContain("istanbul");
  await page.goto("/");
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  await expect(page.locator(".PrayerDayCard").first()).toContainText("Istanbul");
});

test("leaves an ordinary link to setup", async ({ page }) => {
  await page.goto("/settings/debug/day-card");
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
});
