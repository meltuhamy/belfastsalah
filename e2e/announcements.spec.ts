import { test, expect, type Page } from "@playwright/test";
import {
  PRAYER_STRIP,
  completeSetup,
  goHome,
  openDebugLink,
  openSettings,
} from "./support/app";

/**
 * Ramadan and Eid announcements (MEL-393), on the debug day preview's clock.
 * The same pin the app and the widgets read. Not a separate fake clock.
 */

async function pin(page: Page, url: string, marker: string) {
  await openDebugLink(page, url);
  await expect(page.getByTestId("preview-marker")).toHaveText(marker);
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("CapacitorStorage.debugMode", "on");
  });
});

test("asks London on 29 Ramadan, and Yes, No and Undo move only that month", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await completeSetup(page);

  await pin(
    page,
    "belfastsalah://debug/at?t=2027-03-08T16:00&loc=london",
    "Previewing Mon 8 Mar 2027 16:00"
  );
  await expect(page.getByTestId("day-date")).toHaveText("Mon 8 Mar");
  await expect(page.getByTestId("day-date-other")).toHaveText("29 Ramadan 1448");
  await expect(page.getByTestId("announcement-card")).toHaveCount(0);

  await pin(
    page,
    "belfastsalah://debug/at?t=2027-03-08T17:56&loc=london",
    "Previewing Mon 8 Mar 2027 17:56"
  );
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid tomorrow?");
  await expect(page.getByTestId("day-date-other")).toHaveText("1 Shawwal 1448");

  await pin(
    page,
    "belfastsalah://debug/at?t=2027-03-08T18:30&loc=london",
    "Previewing Mon 8 Mar 2027 18:30"
  );
  await expect(page.getByTestId("announcement-yes")).toHaveText("Yes");
  await expect(page.getByTestId("announcement-no")).toHaveText("No");
  await expect(page.getByTestId("day-date-other")).toHaveText("1 Shawwal 1448");

  await page.getByTestId("announcement-yes").click();
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid Mubarak");
  await expect(page.getByTestId("announcement-undo")).toBeVisible();
  await expect(page.getByTestId("day-date-other")).toHaveText("1 Shawwal 1448");

  await page.getByTestId("announcement-undo").click();
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid tomorrow?");

  await page.getByTestId("announcement-no").click();
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid on Wed 10 Mar");
  await expect(page.getByTestId("day-date-other")).toHaveText("30 Ramadan 1448");

  // The answer shows on the Hijri date screen, and can be cleared there.
  await openSettings(page);
  await page.getByTestId("hijri-date-row").click();
  await expect(page.getByTestId("hijri-announcements")).toContainText("Shawwal 1448");
  await expect(page.getByTestId("hijri-announcements")).toContainText("Eid on Wed 10 Mar");
  await page.getByTestId("hijri-boundary-clear-1448-10").click();
  await expect(page.getByTestId("hijri-announcements")).toHaveCount(0);

  await page.getByRole("link", { name: "Back" }).click();
  await goHome(page);
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid tomorrow?");
  await expect(page.getByTestId("day-date-other")).toHaveText("1 Shawwal 1448");
});

test("an unanswered question is gone by the next Maghrib and the calendar stands", async ({
  page,
}) => {
  await completeSetup(page);
  await pin(
    page,
    "belfastsalah://debug/at?t=2027-03-09T18:30&loc=london",
    "Previewing Tue 9 Mar 2027 18:30"
  );
  await expect(page.getByTestId("day-date-other")).toHaveText("2 Shawwal 1448");
  await expect(page.getByTestId("announcement-card")).toHaveCount(0);
});

test("Istanbul never asks, and Eid Mubarak can be dismissed", async ({ page }) => {
  await completeSetup(page);
  await pin(
    page,
    "belfastsalah://debug/at?t=2027-03-08T19:30&loc=istanbul",
    "Previewing Mon 8 Mar 2027 19:30"
  );
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid Mubarak");
  await expect(page.getByTestId("announcement-yes")).toHaveCount(0);
  await expect(page.getByTestId("announcement-dismiss")).toBeVisible();
  await expect(page.getByTestId("day-date-other")).toHaveText("1 Shawwal 1448");

  await page.getByTestId("announcement-dismiss").click();
  await expect(page.getByTestId("announcement-card")).toHaveCount(0);
});

test("Eid al-Adha's buttons name the day, and the eve follows the answer", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await completeSetup(page);
  await pin(
    page,
    "belfastsalah://debug/at?t=2027-05-06T21:00&loc=london",
    "Previewing Thu 6 May 2027 21:00"
  );
  await expect(page.getByTestId("announcement-title")).toHaveText("Dhul Hijjah tomorrow?");
  await expect(page.getByTestId("announcement-yes")).toHaveText("Yes, Eid Sun 16 May");
  await expect(page.getByTestId("announcement-no")).toHaveText("No, Eid Mon 17 May");
  await expect(page.getByTestId("day-date-other")).toHaveText("1 Dhu al-Hijjah 1448");

  await page.getByTestId("announcement-yes").click();
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid al-Adha on Sun 16 May");

  await pin(
    page,
    "belfastsalah://debug/at?t=2027-05-15T21:00&loc=london",
    "Previewing Sat 15 May 2027 21:00"
  );
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid Mubarak");
  await expect(page.getByTestId("announcement-dismiss")).toBeVisible();
  await expect(page.getByTestId("day-date-other")).toHaveText("10 Dhu al-Hijjah 1448");

  // The other answer puts the eve on the next evening.
  await pin(
    page,
    "belfastsalah://debug/at?t=2027-05-06T21:00&loc=london",
    "Previewing Thu 6 May 2027 21:00"
  );
  await page.getByTestId("announcement-undo").click();
  await page.getByTestId("announcement-no").click();
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid al-Adha on Mon 17 May");

  await pin(
    page,
    "belfastsalah://debug/at?t=2027-05-15T21:00&loc=london",
    "Previewing Sat 15 May 2027 21:00"
  );
  await expect(page.getByTestId("announcement-card")).toHaveCount(0);

  await pin(
    page,
    "belfastsalah://debug/at?t=2027-05-16T21:00&loc=london",
    "Previewing Sun 16 May 2027 21:00"
  );
  await expect(page.getByTestId("announcement-title")).toHaveText("Eid Mubarak");
  await expect(page.getByTestId("day-date-other")).toHaveText("10 Dhu al-Hijjah 1448");
});

test("the dated buttons fit a small phone at twice the text size", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
  await completeSetup(page);
  await pin(
    page,
    "belfastsalah://debug/at?t=2027-05-06T21:00&loc=london",
    "Previewing Thu 6 May 2027 21:00"
  );
  // No word broken in two: "Dhul Hijjah tomorrow?" is at most three lines.
  const lines = await page.getByTestId("announcement-title").evaluate(
    (el) => el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)
  );
  expect(Math.round(lines)).toBeLessThanOrEqual(3);
  for (const id of ["announcement-yes", "announcement-no"]) {
    const button = page.getByTestId(id);
    await button.scrollIntoViewIfNeeded();
    const { words, box } = await button.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const inside = range.getBoundingClientRect();
      const outside = el.getBoundingClientRect();
      return {
        words: [inside.left, inside.top, inside.right, inside.bottom],
        box: [outside.left, outside.top, outside.right, outside.bottom],
      };
    });
    expect(words[0]).toBeGreaterThanOrEqual(box[0]);
    expect(words[1]).toBeGreaterThanOrEqual(box[1]);
    expect(words[2]).toBeLessThanOrEqual(box[2]);
    expect(words[3]).toBeLessThanOrEqual(box[3]);
    expect(box[2]).toBeLessThanOrEqual(320);
  }
});

test("shows nothing on an engine without Umm al-Qura", async ({ page }) => {
  await page.addInitScript(() => {
    const Original = Intl.DateTimeFormat;
    const gregorian = new Original("en-GB", {
      timeZone: "UTC",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    function Stub(
      this: unknown,
      locales?: string | string[],
      options?: Intl.DateTimeFormatOptions
    ) {
      if (String(locales).includes("islamic")) {
        return {
          resolvedOptions: () => ({
            locale: "en-GB",
            calendar: "islamic-umalqura",
            numberingSystem: "latn",
            timeZone: "UTC",
          }),
          formatToParts: (date: Date) => gregorian.formatToParts(date),
          format: (date: Date) => gregorian.format(date),
        };
      }
      return new Original(locales, options);
    }
    (Intl as unknown as { DateTimeFormat: unknown }).DateTimeFormat = Stub;
  });
  await completeSetup(page);
  await pin(
    page,
    "belfastsalah://debug/at?t=2027-03-08T18:30&loc=london",
    "Previewing Mon 8 Mar 2027 18:30"
  );
  await expect(page.getByTestId("day-date")).toHaveText("Mon 8 Mar");
  await expect(page.getByTestId("day-date-other")).toHaveCount(0);
  await expect(page.getByTestId("announcement-card")).toHaveCount(0);
});
