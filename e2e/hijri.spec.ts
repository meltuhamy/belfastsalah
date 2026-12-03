import { test, expect, type Page } from "@playwright/test";
import {
  LOCATION_SELECT,
  chooseFromSelect,
  completeSetup,
  goHome,
  nextDaysRows,
  openSettings,
  pinDate,
  waitForNextDays,
} from "./support/app";

// The Hijri date (MEL-391), clock pinned: a timetable date is what makes
// these assertable at all. Rajab 1448 begins on Thursday 10 December 2026 in
// Diyanet and in Umm al-Qura, so that month start is the one date both
// calendars agree on. Its week opens on Monday the 7th, three days earlier.

const HIJRI_DATES_SELECT = "[data-testid=hijri-dates-select]";

async function openHijriDate(page: Page) {
  await openSettings(page);
  await page.getByTestId("hijri-date-row").click();
  await expect(page.getByTestId("hijri-date")).toBeVisible();
}

/** The Next 7 days row for a day of the month. */
function row(page: Page, day: number) {
  return page.locator(`[data-testid=next-day][data-day="${day}"]`);
}

/**
 * Back from the Hijri date screen to settings, then home. The home button in
 * the toolbar is settings' own, and sits hidden behind the Hijri date screen.
 */
async function settingsThenHome(page: Page) {
  // By its name: settings' own icon has the same routerLink, and is hidden
  // behind the Hijri date screen.
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByTestId("hijri-date-row")).toBeVisible();
  await goHome(page);
}

test.describe("Rajab begins", () => {
  test.beforeEach(async ({ page }) => {
    await pinDate(page, "2026-12-07T12:00:00Z");
    await completeSetup(page);
    await waitForNextDays(page);
  });

  test("shows the Hijri date under the Gregorian one", async ({ page }) => {
    await expect(page.getByTestId("day-date")).toHaveText("Mon 7 Dec");
    await expect(page.getByTestId("day-date-other")).toHaveText(
      "27 Jumada II 1448"
    );
    // The moon marks the Hijri day, and years are Hijri only.
    await expect(row(page, 10).getByTestId("next-day-other")).toHaveText("1");
    await expect(row(page, 11).getByTestId("next-day-other")).toHaveText("2");
    // A thin separator where the Hijri month begins, in the Gregorian week.
    await expect(page.getByTestId("next-days-divider")).toHaveText([
      "Rajab 1448",
    ]);
    // The Month button is named for the main calendar's month.
    await expect(page.getByTestId("month-button")).toHaveText("December");
  });

  test("puts the Hijri date first when asked", async ({ page }) => {
    await openSettings(page);
    await chooseFromSelect(page, HIJRI_DATES_SELECT, "Hijri first");
    await goHome(page);

    await expect(page.getByTestId("day-date")).toHaveText(
      "Mon 27 Jumada II 1448"
    );
    await expect(page.getByTestId("day-date-other")).toHaveText("7 Dec");
    await expect(page.getByTestId("month-button")).toHaveText("Jumada II");
    // The main day is the Hijri one, with the Gregorian day under it.
    await expect(row(page, 7)).toContainText("Today");
    await expect(row(page, 7).getByTestId("next-day-other")).toHaveText(
      "7 Dec"
    );
    await expect(row(page, 10).getByTestId("next-day-other")).toHaveText(
      "10 Dec"
    );
  });

  test("shows no Hijri date when only Gregorian is asked for", async ({
    page,
  }) => {
    await openSettings(page);
    await chooseFromSelect(page, HIJRI_DATES_SELECT, "Gregorian only");
    await goHome(page);

    await expect(page.getByTestId("day-date")).toHaveText("Mon 7 Dec");
    await expect(page.getByTestId("day-date-other")).toHaveCount(0);
    await expect(page.getByTestId("next-day-other")).toHaveCount(0);
    await expect(page.getByTestId("next-days-divider")).toHaveCount(0);
    // The Month button stays the Gregorian month's.
    await expect(page.getByTestId("month-button")).toHaveText("December");
  });

  test("turns the Hijri date at the timetable's Maghrib", async ({ page }) => {
    // Maghrib on 7 December is 15:55 in London, so the date below is the
    // daytime one while 16:00 is the evening's.
    await expect(page.getByTestId("day-date-other")).toHaveText(
      "27 Jumada II 1448"
    );
    await page.clock.setFixedTime(new Date("2026-12-07T16:00:00Z"));
    await expect(page.getByTestId("day-date-other")).toHaveText(
      "28 Jumada II 1448"
    );
    // The week's rows never turn: they are the days' own dates.
    await expect(row(page, 10).getByTestId("next-day-other")).toHaveText("1");
  });

  test("keeps the date until midnight when asked", async ({ page }) => {
    await openHijriDate(page);
    // The date began at the Maghrib that turned it: Sunday's, one day before
    // the Gregorian day it belongs to.
    await expect(page.getByText("Since Maghrib, Sun 6 Dec")).toBeVisible();
    await page
      .locator("ion-segment-button")
      .filter({ hasText: "Midnight" })
      .click();
    await expect(page.getByText("Today, Mon 7 Dec")).toBeVisible();
    await settingsThenHome(page);

    await page.clock.setFixedTime(new Date("2026-12-07T16:00:00Z"));
    await expect(page.getByTestId("day-date-other")).toHaveText(
      "27 Jumada II 1448"
    );
  });

  test("adjusts the date by up to two days", async ({ page }) => {
    await openHijriDate(page);
    await expect(page.getByTestId("hijri-date")).toHaveText(
      "27 Jumada II 1448"
    );
    await expect(page.getByTestId("hijri-date-arabic")).toHaveText(
      "٢٧ جمادى الآخرة ١٤٤٨"
    );
    await expect(page.getByTestId("hijri-adjust-status")).toHaveText(
      "As calculated"
    );

    await page.getByTestId("hijri-later").click();
    await expect(page.getByTestId("hijri-date")).toHaveText(
      "28 Jumada II 1448"
    );
    await expect(page.getByTestId("hijri-adjust-status")).toHaveText(
      "+1 day"
    );

    await page.getByTestId("hijri-earlier").click();
    await page.getByTestId("hijri-earlier").click();
    await page.getByTestId("hijri-earlier").click();
    await expect(page.getByTestId("hijri-date")).toHaveText(
      "25 Jumada II 1448"
    );
    await expect(page.getByTestId("hijri-adjust-status")).toHaveText(
      "−2 days"
    );
    // Two days either way is as far as it goes.
    expect(
      await page
        .getByTestId("hijri-earlier")
        .evaluate(
          (button) => (button as unknown as { disabled: boolean }).disabled
        )
    ).toBe(true);

    // Every place the date appears follows it.
    await settingsThenHome(page);
    await expect(page.getByTestId("day-date-other")).toHaveText(
      "25 Jumada II 1448"
    );
  });
});

test.describe("on a device showing its own clock, behind the timetable's", () => {
  // New York is five hours behind London, so from London's midnight to New
  // York's the device's date is still the day before the timetable's.
  test.use({ timezoneId: "America/New_York" });

  test("keeps the date the place's Maghrib began past its midnight", async ({
    page,
  }) => {
    // 20:00 on Monday 7 December in New York, 01:00 on the 8th in London:
    // London's Maghrib on the 7th has turned the date, and the timetable's
    // today is already the 8th, whose Maghrib is still to come.
    await pinDate(page, "2026-12-08T01:00:00Z");
    await completeSetup(page);
    await page.locator("[data-testid=time-zone-notice-use-device]").click();
    await expect(page.getByTestId("display-zone-caption")).toHaveCount(0);
    await expect(page.getByTestId("day-date")).toHaveText("Mon 7 Dec");
    await expect(page.getByTestId("day-date-other")).toHaveText(
      "28 Jumada II 1448"
    );
    await openHijriDate(page);
    await expect(page.getByTestId("hijri-date")).toHaveText(
      "28 Jumada II 1448"
    );
  });
});

test.describe("on a 375pt phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("keeps the place and date in the card when only Gregorian is shown", async ({
    page,
  }) => {
    // The widest Hijri line does not fit beside the widest countdown here,
    // so with it the place and dates go under the card. Gregorian only has
    // no Hijri line, and is measured without one.
    await pinDate(page, "2026-12-07T12:00:00Z");
    await completeSetup(page);
    await waitForNextDays(page);
    await expect(page.getByTestId("day-date-other")).toBeVisible();
    await expect(page.getByTestId("day-meta-outside")).toBeVisible();

    await openSettings(page);
    await chooseFromSelect(page, HIJRI_DATES_SELECT, "Gregorian only");
    await goHome(page);

    await expect(page.getByTestId("day-date")).toHaveText("Mon 7 Dec");
    await expect(page.getByTestId("day-meta-outside")).toHaveCount(0);
  });
});

test("gives Istanbul Diyanet's calendar, and the others Umm al-Qura's", async ({
  page,
}) => {
  // 19 February 2026 is 1 Ramadan 1447 for Diyanet and 2 Ramadan for Umm
  // al-Qura, so this is a month where they disagree.
  await pinDate(page, "2026-02-19T12:00:00Z");
  await completeSetup(page);
  await expect(page.getByTestId("day-date-other")).toHaveText(
    "2 Ramadan 1447"
  );

  await openSettings(page);
  await expect(page.getByTestId("hijri-date-row")).toContainText(
    "2 Ramadan 1447 · Umm al-Qura"
  );
  await page.getByTestId("hijri-date-row").click();
  await expect(page.getByTestId("hijri-date")).toBeVisible();
  // The radio itself: Ionic 8 dropped the label association, so a tap on the
  // row reaches no control and the radio has no name of its own - the same
  // regression as the selects.
  await page
    .locator("ion-item")
    .filter({ hasText: "Diyanet" })
    .locator("ion-radio")
    .click();
  await expect(page.getByTestId("hijri-date")).toHaveText(
    "1 Ramadan 1447"
  );
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByTestId("hijri-date-row")).toContainText(
    "1 Ramadan 1447 · Diyanet"
  );
  await goHome(page);
  await expect(page.getByTestId("day-date-other")).toHaveText(
    "1 Ramadan 1447"
  );
  expect(await nextDaysRows(page)).toHaveLength(7);
});

test("shows nothing Hijri on an engine without Umm al-Qura", async ({
  page,
}) => {
  // An engine that names the calendar and counts the Gregorian one: the
  // app's check reads a known date, which this cannot answer.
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
  await pinDate(page, "2026-12-10T12:00:00Z");
  await completeSetup(page);
  await waitForNextDays(page);

  await expect(page.getByTestId("day-date")).toHaveText("Thu 10 Dec");
  await expect(page.getByTestId("day-date-other")).toHaveCount(0);
  await expect(page.getByTestId("next-day-other")).toHaveCount(0);
  await expect(page.getByTestId("next-days-divider")).toHaveCount(0);

  await openSettings(page);
  await expect(page.getByTestId("hijri-dates-select")).toHaveCount(0);
  await expect(page.getByTestId("hijri-date-row")).toHaveCount(0);

  // An old link, or the browser's back button.
  await page.goto("/settings/hijri");
  await expect(page.locator(LOCATION_SELECT)).toBeVisible();
  await expect(page.getByTestId("hijri-date")).toHaveCount(0);
});
