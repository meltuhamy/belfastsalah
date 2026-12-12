import { test, expect, type Page } from "@playwright/test";
import { PRAYER_STRIP, completeSetup, pinDate } from "./support/app";

// The sun size prototype (MEL-405): presets and a size for each prayer on the
// day card preview, saved so Home (and the widgets) draw it too, and a link's
// `?sun=` that shows a preset on the preview alone. It is Sea's alone: the Sky
// theme's sun keeps its size.
//
// On 15 February 2026 London's Duhr is 12:20 and Asr 14:46: 13:00 is between
// the two, where a preset of one size all day is that size, and the default,
// Huge at the horizon, is 2.

const AFTERNOON = "2026-02-15T13:00:00Z";
const PREVIEW = "/settings/debug/day-card?location=london&theme=skyV2&at=2026-02-15T13:00&speed=0";

// Sea's layer over the sky, which RealSky sizes to the disc each frame.
const previewSun = (page: Page) =>
  page.locator("[data-testid=day-card-preview-card] .RealSky__over");
const homeSun = (page: Page) =>
  page.locator(".PrayerDayCard:not([data-testid=day-card-preview-card] .PrayerDayCard) .RealSky__over");

const sunSize = (sun: ReturnType<typeof previewSun>) =>
  sun.evaluate((el) => Number((el as HTMLElement).style.getPropertyValue("--sun-size")));

/** The settings as saved, once the save's debounce has passed. */
const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}"));

test.beforeEach(async ({ page }) => {
  await pinDate(page, AFTERNOON);
  await completeSetup(page, { theme: "skyV2" });
  // Saved before the tests load other pages.
  await expect.poll(async () => (await stored(page)).theme).toBe("skyV2");
});

test("a preset sizes the preview's sun, and is saved for Home", async ({ page }) => {
  await expect.poll(() => sunSize(homeSun(page))).toBe(2);

  await page.goto(PREVIEW);
  await expect(page.getByTestId("sun-size-horizon-huge")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("sun-size-normal").click();
  await expect(page.getByTestId("sun-size-normal")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => sunSize(previewSun(page))).toBe(1);
  // Saved (after the settings' debounce) before leaving.
  await expect
    .poll(async () => (await stored(page)).sunSize)
    .toEqual({ shuruq: 1, duhr: 1, asr: 1, maghrib: 1 });

  await page.goto("/");
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  await expect.poll(() => sunSize(homeSun(page))).toBe(1);
});

test("each prayer has its own size, and a slider makes it Custom", async ({ page }) => {
  await page.goto(PREVIEW);
  await page.getByTestId("sun-size-horizon").click();
  await expect(page.getByTestId("sun-size-duhr-value")).toHaveText("×1.0");
  await expect(page.getByTestId("sun-size-maghrib-value")).toHaveText("×2.5");

  const asr = page.getByTestId("sun-size-asr");
  await asr.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("sun-size-asr-value")).toHaveText("×1.5");
  await expect(page.getByTestId("sun-size-custom")).toBeVisible();
  // Between Duhr (1) and Asr (1.5): somewhere in between.
  await expect
    .poll(() => sunSize(previewSun(page)))
    .toBeGreaterThan(1);
  await expect
    .poll(() => sunSize(previewSun(page)))
    .toBeLessThan(1.5);
});

test("a link's preset shows on the preview alone until one is chosen", async ({ page }) => {
  await page.goto(`${PREVIEW}&sun=huge`);
  await expect(page.getByTestId("sun-size-huge")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => sunSize(previewSun(page))).toBe(3);

  await page.goto("/");
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  await expect.poll(() => sunSize(homeSun(page))).toBe(2);
});

test("the Sky theme's sun keeps its size", async ({ page }) => {
  await page.goto(`${PREVIEW.replace("theme=skyV2", "theme=sky")}&sun=huge`);
  await expect(page.getByTestId("sun-size-huge")).toHaveAttribute("aria-pressed", "true");
  const sun = page.locator("[data-testid=day-card-preview-card] [data-testid=sun]");
  await expect(sun).toBeAttached();
  // The bloom's core is drawn at its usual 150px.
  const core = sun.locator(".PrayerDayCard__sun-core");
  await expect.poll(() => core.evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(150);
});
