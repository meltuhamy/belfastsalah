import { test, expect, type Page } from "@playwright/test";
import {
  completeSetup,
  goHome,
  monthRows,
  openMonth,
  pinDate,
  PRAYER_STRIP,
  waitForMonthTable,
} from "./support/app";

// The month view's place chips (MEL-429). 15 January 2026; times read from
// src/prayer_data: London's 2026 file (Earlier'i Asr) and Belfast's, which
// serves every year.
const DAY = "2026-01-15T14:00:00Z";
const LONDON_15 = ["15", "06:20", "07:57", "12:15", "14:02", "16:24", "18:01"];
const BELFAST_15 = ["15", "06:43", "08:35", "12:34", "14:12", "16:32", "18:17"];

/** Adds places to the stored settings, as the Places screen will. */
async function addPlaces(page: Page, locations: Array<string>) {
  await page.evaluate((added) => {
    const key = "CapacitorStorage.settings";
    const settings = JSON.parse(localStorage.getItem(key)!);
    settings.places = added.map((location) => ({ location, asrMethod: "earlier" }));
    localStorage.setItem(key, JSON.stringify(settings));
  }, locations);
  await page.reload();
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
}

async function row15(page: Page) {
  await waitForMonthTable(page);
  return (await monthRows(page)).find((row) => row[0] === "15");
}

test.beforeEach(async ({ page }) => {
  await pinDate(page, DAY);
});

test("with no places added, shows your own place and the +", async ({ page }) => {
  await completeSetup(page);
  await openMonth(page);
  const chips = page.getByTestId("month-places");
  await expect(chips.getByRole("button")).toHaveCount(1);
  await expect(page.getByTestId("month-place-london")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("month-places-add")).toBeVisible();
  expect(await row15(page)).toEqual(LONDON_15);
});

test("shows an added place's month, and starts on your own place again", async ({ page }) => {
  await completeSetup(page);
  await addPlaces(page, ["belfast"]);
  await openMonth(page);
  expect(await row15(page)).toEqual(LONDON_15);

  await page.getByTestId("month-place-belfast").click();
  await expect(page.getByTestId("month-place-belfast")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => row15(page)).toEqual(BELFAST_15);

  // Your own place is untouched.
  await goHome(page);
  await expect(page.getByTestId("month-button")).toBeVisible();
  await openMonth(page);
  await expect(page.getByTestId("month-place-london")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => row15(page)).toEqual(LONDON_15);
});

test("shows another place in its own clock, not the phone's", async ({ page }) => {
  // The phone is in London; Istanbul is three hours ahead. Istanbul's
  // timetable for 15 January 2026, as the istanbul calculation gives it.
  await completeSetup(page, { settings: { showTimesInDeviceZone: "true" } });
  await addPlaces(page, ["istanbul"]);
  await openMonth(page);
  await page.getByTestId("month-place-istanbul").click();
  await expect.poll(async () => (await row15(page))?.[1]).toMatch(/^0[6-7]:/);
});

test("the + opens Places", async ({ page }) => {
  await completeSetup(page);
  await openMonth(page);
  await page.getByTestId("month-places-add").click();
  await expect(page).toHaveURL(/\/settings\/places$/);
});
