import { test, expect } from "@playwright/test";
import {
  LOCATION_SELECT,
  chooseFromSelect,
  completeSetup,
  goHome,
  openSettings,
  pinDate,
  todayTimes,
} from "./support/app";

// "Nearest to me" finds the nearest place with its own authority's times
// (prayer-places) from the browser's location, and shows that authority's
// times. Jeddah's are the Umm al-Qura calendar's published table for 1 March
// 2026, in Ramadan, so Isha is two hours after Maghrib.

const NOON_IN_JEDDAH = "2026-03-01T09:00:00Z";

const JEDDAH = {
  Fajr: "05:28",
  Shuruq: "06:44",
  Duhr: "12:36",
  Asr: "15:58",
  Maghrib: "18:28",
  Isha: "20:28",
};

test.beforeEach(async ({ page }) => {
  await pinDate(page, NOON_IN_JEDDAH);
});

test.describe("in Jeddah", () => {
  test.use({
    geolocation: { latitude: 21.54, longitude: 39.17 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Riyadh",
  });

  test("chooses Jeddah and shows the Umm al-Qura calendar's times", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await chooseFromSelect(page, LOCATION_SELECT, "Nearest to me…");

    await expect(page.locator(LOCATION_SELECT)).toHaveText(/Jeddah, Makkah/);
    await expect(page.getByTestId("location-source")).toHaveText(
      "Times as the Umm al-Qura calendar (Saudi Arabia) gives them for Jeddah."
    );
    // One Asr: no Hanafi switch.
    await expect(page.locator("ion-toggle").filter({ hasText: "Use Hanafi Asr" })).toHaveCount(0);

    await goHome(page);
    await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);
  });

  test("keeps Jeddah after a reload", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await chooseFromSelect(page, LOCATION_SELECT, "Nearest to me…");
    await expect(page.locator(LOCATION_SELECT)).toHaveText(/Jeddah/);
    await goHome(page);
    await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);

    // Settings are written through a 500ms debounce: reload once Jeddah is stored.
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("saudi:74");
    await page.reload();
    await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);
  });
});

test.describe("in London", () => {
  test.use({ geolocation: { latitude: 51.5073, longitude: -0.12755 }, permissions: ["geolocation"] });

  test("says how far the nearest supported place is, and keeps London", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await chooseFromSelect(page, LOCATION_SELECT, "Nearest to me…");

    const alert = page.locator("ion-alert");
    await expect(alert).toContainText("No supported place nearby");
    await expect(alert).toContainText(/km away/);
    await alert.getByRole("button", { name: "OK" }).click();
    await expect(page.locator(LOCATION_SELECT)).toHaveText(/London/);
  });
});

test.describe("with location turned off", () => {
  test.use({ permissions: [] });

  test("says so, and keeps the place chosen", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await chooseFromSelect(page, LOCATION_SELECT, "Nearest to me…");

    const alert = page.locator("ion-alert");
    await expect(alert).toContainText("Location is off");
    await alert.getByRole("button", { name: "OK" }).click();
    await expect(page.locator(LOCATION_SELECT)).toHaveText(/London/);
  });
});
