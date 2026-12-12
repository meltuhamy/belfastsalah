import { mkdirSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { PRAYER_STRIP, completeSetup, openSettings, pinDate } from "./support/app";

// The debug menu's Preview a day screen (MEL-420). It ships in every build.
// Debug mode is the same gate as the day card preview: off until the Version
// row's gesture, which these tests stand in for by writing the preference
// it stores. The deep link is the same function the app listens for, and
// does nothing until that preference is on.

const LINK = "belfastsalah://debug/at?t=2027-03-08T18:30&loc=london";

async function openDebugLink(page: Page, url: string) {
  // The same function the app's listener calls, in the page's own module.
  // A string so the test typecheck does not look the file up as a package.
  return page.evaluate(async (link) => {
    const load = new Function(
      "return import('/src/lib/debugDayPreview.ts')"
    ) as () => Promise<{
      handleDebugAtUrl: (url: string) => Promise<boolean>;
    }>;
    const mod = await load();
    return mod.handleDebugAtUrl(link);
  }, url);
}

const REAL = "2026-06-15T11:00:00Z";
const SHOTS = "docs/mel-420";

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

test("is not in settings until debug mode is on, and the deep link is ignored", async ({
  page,
}) => {
  await pinDate(page, REAL);
  await completeSetup(page);
  await expect(page.getByTestId("day-date")).toHaveText("Mon 15 Jun");
  await openSettings(page);
  await expect(page.getByTestId("debug-section")).toHaveCount(0);
  await expect(page.getByTestId("debug-preview-day")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  expect(await openDebugLink(page, LINK)).toBe(false);
  await expect(page.getByTestId("day-date")).toHaveText("Mon 15 Jun");
  await expect(page.getByTestId("preview-marker")).toHaveCount(0);
});

test("pins a day from the debug menu and returns to the real time", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    localStorage.setItem("CapacitorStorage.debugMode", "on");
  });
  await pinDate(page, REAL);
  await completeSetup(page);
  await expect(page.getByTestId("day-date")).toHaveText("Mon 15 Jun");
  const hijriBefore = await page.getByTestId("day-date-other").innerText();

  await openSettings(page);
  await expect(page.getByTestId("debug-section")).toBeVisible();
  await expect(page.getByTestId("debug-preview-day")).toBeVisible();
  await page.getByTestId("debug-preview-day").click();
  await expect(page.getByTestId("debug-day-preview")).toBeVisible();

  await page.getByTestId("preview-day-input").fill("2027-03-08T18:30");
  await page.getByTestId("preview-day-apply").click();
  await expect(page.getByTestId("preview-marker")).toHaveText(
    "Previewing Mon 8 Mar 2027 18:30"
  );
  await page.screenshot({
    path: `${SHOTS}/settings-preview-day.png`,
    animations: "disabled",
  });
  // The click returns before the pin is written. A reload has to see it.
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("CapacitorStorage.debugDayPreview"))
    )
    .not.toBeNull();

  await page.goto("/");
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  await expect(page.getByTestId("day-date")).toHaveText("Mon 8 Mar");
  await expect(page.getByTestId("day-date-other")).not.toHaveText(hijriBefore);
  await expect(
    page.locator("[data-testid=next-day][data-today=true]")
  ).toHaveAttribute("data-day", "8");
  await page.screenshot({
    path: `${SHOTS}/home-pinned.png`,
    animations: "disabled",
  });

  await page.getByTestId("month-button").click();
  await expect(page.locator("[data-day='8'][aria-current='date']")).toBeVisible();
  await page.screenshot({
    path: `${SHOTS}/month-pinned.png`,
    animations: "disabled",
  });

  await page.getByRole("link", { name: "Back" }).click();
  await openSettings(page);
  await page.getByTestId("debug-preview-day").click();
  await page.getByTestId("preview-preset-ramadan-29").click();
  await expect(page.getByTestId("preview-marker")).toContainText("Previewing");
  await page.screenshot({
    path: `${SHOTS}/preset-ramadan.png`,
    animations: "disabled",
  });

  await page.getByTestId("preview-day-clear").click();
  await expect(page.getByTestId("preview-marker")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("CapacitorStorage.debugDayPreview"))
    )
    .toBeNull();

  await page.goto("/");
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  await expect(page.getByTestId("day-date")).toHaveText("Mon 15 Jun");
  await expect(page.getByTestId("preview-marker")).toHaveCount(0);
  await expect(page.getByTestId("day-date-other")).toHaveText(hijriBefore);
  await page.screenshot({
    path: `${SHOTS}/home-real-time.png`,
    animations: "disabled",
  });

  // The same pin, from the link, once debug mode is on.
  expect(await openDebugLink(page, LINK)).toBe(true);
  await expect(page.getByTestId("preview-marker")).toHaveText(
    "Previewing Mon 8 Mar 2027 18:30"
  );
  await expect(page.getByTestId("day-date")).toHaveText("Mon 8 Mar");
  expect(await openDebugLink(page, "belfastsalah://debug/at")).toBe(true);
  await expect(page.getByTestId("preview-marker")).toHaveCount(0);
  await expect(page.getByTestId("day-date")).toHaveText("Mon 15 Jun");
});
