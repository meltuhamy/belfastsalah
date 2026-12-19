import { test, expect, type Page } from "@playwright/test";
import {
  completeSetup,
  monthRows,
  openMonth,
  pinDate,
  highlightedDays,
  waitForMonthTable,
} from "./support/app";

// The Hijri month view (MEL-392), clock pinned. 15 December 2026 is a
// Tuesday, and 6 Rajab 1448 in Umm al-Qura - London's calendar. Rajab runs
// from Thursday 10 December 2026 to Friday 8 January 2027, so the whole month
// spans two Gregorian months and crosses the Gregorian year. December 2026
// itself runs from Jumada II into Rajab on its 10th.

const DECEMBER_15 = "2026-12-15T10:00:00Z";

/**
 * Waits for the pointer at today that opening the screen starts - it begins
 * once the page has slid in, after the table may already be showing - to
 * flash and finish.
 */
async function openingPointerDone(page: Page) {
  const today = page.locator(".MonthPrayerTable__row[aria-current='date']");
  await expect(today).toHaveClass(/MonthPrayerTable__row--flash/);
  await expect(today).not.toHaveClass(/MonthPrayerTable__row--flash/, {
    timeout: 5000,
  });
}

/** The month screen's scroller. */
function monthContent(page: Page) {
  return page.locator("ion-content", {
    has: page.getByTestId("month-scroller"),
  });
}

async function scrollMonthTo(page: Page, top: number) {
  await monthContent(page).evaluate(
    (el, y) => (el as HTMLIonContentElement).scrollToPoint(0, y),
    top
  );
}

async function monthScrollTop(page: Page): Promise<number> {
  return monthContent(page).evaluate(
    async (el) =>
      (await (el as HTMLIonContentElement).getScrollElement()).scrollTop
  );
}

async function toggle(page: Page, mode: "gregorian" | "hijri") {
  await page.getByTestId(`calendar-${mode}`).click();
}

test.describe("the month screen", () => {
  test.beforeEach(async ({ page }) => {
    await pinDate(page, DECEMBER_15);
    await completeSetup(page);
    await openMonth(page);
  });

  test("opens Gregorian, with the Hijri month divided out", async ({
    page,
  }) => {
    await expect(page.getByTestId("month-title")).toHaveText("December 2026");
    await expect(page.getByTestId("month-other")).toHaveText(
      "Jumada II – Rajab 1448"
    );
    expect(await monthRows(page)).toHaveLength(31);
    // Rajab 1448 begins on the 10th, mid-table.
    await expect(page.getByTestId("month-divider")).toHaveText(["Rajab 1448"]);
    expect(
      await page
        .getByTestId("month-divider")
        .evaluate((cell) =>
          cell.closest("tr")?.previousElementSibling?.getAttribute("data-day")
        )
    ).toBe("9");
  });

  test("switches to the whole Hijri month, with the Gregorian under each day", async ({
    page,
  }) => {
    await toggle(page, "hijri");
    await expect(page.getByTestId("calendar-hijri")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByTestId("month-title")).toHaveText("Rajab 1448");
    await expect(page.getByTestId("month-other")).toHaveText(
      "10 Dec 2026 – 8 Jan 2027"
    );

    const rows = await monthRows(page);
    expect(rows).toHaveLength(30);
    expect(rows[0]).toEqual([
      "10",
      // london-2026.json, 10 December.
      "06:10",
      "07:52",
      "11:58",
      "13:36",
      "15:55",
      "17:32",
    ]);
    expect(rows[29][0]).toBe("8");

    // The Hijri day is the big number, the Gregorian one under it.
    const first = page.locator(".MonthPrayerTable tbody tr[data-day]").first();
    await expect(first.locator(".MonthPrayerTable__date")).toHaveText("1");
    await expect(first.getByTestId("month-day-other")).toHaveText("10 Dec");
    await expect(first).toHaveAttribute("data-hijri-day", "1");

    // The Gregorian year turns mid-table, with a divider.
    await expect(page.getByTestId("month-divider")).toHaveText([
      "January 2027",
    ]);
    await expect(
      page.locator(".MonthPrayerTable tbody tr[data-day='1']")
    ).toContainText("Jan");
  });

  test("keeps today highlighted in either calendar", async ({ page }) => {
    await expect.poll(() => highlightedDays(page)).toEqual(["15"]);
    await expect(
      page.locator(
        ".MonthPrayerTable__row--selected .MonthPrayerTable__weekday"
      )
    ).toHaveText("Today");

    await toggle(page, "hijri");
    await waitForMonthTable(page);
    await expect.poll(() => highlightedDays(page)).toEqual(["15"]);
  });

  test("remembers its calendar for itself, not the app", async ({ page }) => {
    await toggle(page, "hijri");
    await expect(page.getByTestId("month-title")).toHaveText("Rajab 1448");

    // The month screen's own key, and Show dates left as it was (MEL-397).
    await expect
      .poll(() =>
        page.evaluate(() =>
          localStorage.getItem("CapacitorStorage.monthCalendar")
        )
      )
      .toBe("hijri");
    expect(
      await page.evaluate(() =>
        localStorage.getItem("CapacitorStorage.settings")
      )
    ).not.toContain('"hijriDates":"hijri-first"');

    await page.reload();
    await expect(page.getByTestId("month-title")).toBeVisible();
    await waitForMonthTable(page);
    await expect(page.getByTestId("month-title")).toHaveText("Rajab 1448");
    await expect(page.getByTestId("calendar-hijri")).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    // Home still puts Gregorian first: its Month button is December.
    await page.getByRole("link", { name: "Back" }).click();
    await expect(page.getByTestId("month-button")).toHaveText("December");

    // And the month screen opens on Hijri again.
    await openMonth(page);
    await expect(page.getByTestId("month-title")).toHaveText("Rajab 1448");
  });

  test("goes to today when the calendar changes on today's month", async ({
    page,
  }) => {
    const today = page.locator(".MonthPrayerTable__row[aria-current='date']");
    // Wait out the flash from opening, so the next one is the toggle's.
    await openingPointerDone(page);
    await scrollMonthTo(page, 0);

    await toggle(page, "hijri");
    await expect(page.getByTestId("month-title")).toHaveText("Rajab 1448");
    await expect(today).toHaveClass(/MonthPrayerTable__row--flash/);
    await expect(today).toBeInViewport();
  });

  test("keeps each calendar's place when today is not on show", async ({
    page,
  }) => {
    // Let the opening's pointer at today finish its scroll first.
    await openingPointerDone(page);
    await page.getByTestId("next-month").click();
    await page.getByTestId("next-month").click();
    await expect(page.getByTestId("month-title")).toHaveText("February 2027");
    // From the foot of the month: the other calendar's month starts at its
    // top, as one chosen with the arrows does (MEL-407).
    await scrollMonthTo(page, 100000);
    await expect.poll(() => monthScrollTop(page)).toBeGreaterThan(0);

    await toggle(page, "hijri");
    // Hijri has not moved from its own month, and nothing is pointed at.
    await expect(page.getByTestId("month-title")).toHaveText("Rajab 1448");
    await waitForMonthTable(page);
    await expect(page.locator(".MonthPrayerTable__row--flash")).toHaveCount(0);
    await expect.poll(() => monthScrollTop(page)).toBe(0);
  });

  test("gives the selects Hijri months", async ({ page }) => {
    await toggle(page, "hijri");
    await expect(page.getByTestId("month-select")).toHaveAccessibleName(
      "Hijri month"
    );
    await page.getByTestId("month-select").selectOption({ label: "Shaʿban" });
    await expect(page.getByTestId("month-title")).toHaveText("Shaʿban 1448");
    await expect(page.getByTestId("month-other")).toHaveText(
      "9 Jan – 7 Feb 2027"
    );
    await waitForMonthTable(page);
    // Shaʿban 1448 begins on 9 January 2027.
    expect((await monthRows(page))[0][0]).toBe("9");

    await page.getByTestId("year-select").selectOption("1449");
    await expect(page.getByTestId("month-title")).toHaveText("Shaʿban 1449");
  });

  test("points at today from the toolbar", async ({ page }) => {
    await page.getByTestId("next-month").click();
    await page.getByTestId("next-month").click();
    await expect(page.getByTestId("month-title")).toHaveText("February 2027");

    await page.getByTestId("show-today").click();
    await expect(page.getByTestId("month-title")).toHaveText("December 2026");
    const today = page.locator(".MonthPrayerTable__row[aria-current='date']");
    await expect(today).toHaveClass(/MonthPrayerTable__row--flash/);
    await expect(today).toBeInViewport();
    // The flash ends by itself.
    await expect(today).not.toHaveClass(/MonthPrayerTable__row--flash/, {
      timeout: 5000,
    });
  });

  test("opens pointing at today", async ({ page }) => {
    const today = page.locator(".MonthPrayerTable__row[aria-current='date']");
    await expect(today).toBeInViewport();
    expect(await monthScrollTop(page)).toBeGreaterThan(0);
    await expect(today).toHaveClass(/MonthPrayerTable__row--flash/);
  });

  test("keeps the month controls in view at the foot of the table", async ({
    page,
  }) => {
    // Only the one set of controls, now that they never scroll away.
    await expect(page.getByTestId("next-month")).toHaveCount(1);
    await scrollMonthTo(page, 100000);
    await expect(
      page.locator(".MonthPrayerTable tbody tr[data-day='31']")
    ).toBeInViewport();
    await expect(page.getByTestId("month-title")).toBeInViewport();
    await expect(page.getByTestId("calendar-toggle")).toBeInViewport();

    // The table's header row sticks right under them and the place chips
    // (38px), once the scroll (and the opening scroll to today) has settled.
    const gap = async () => {
      const nav = (await page.getByTestId("month-picker").boundingBox())!;
      const header = (await page.locator(".MonthPrayerTable thead th").nth(1).boundingBox())!;
      return header.y - (nav.y + nav.height);
    };
    await expect.poll(gap).toBeGreaterThanOrEqual(0);
    await expect.poll(gap).toBeLessThan(48);

    await page.getByTestId("next-month").click();
    await expect(page.getByTestId("month-title")).toHaveText("January 2027");
  });

  test("steps Hijri months across the turn of a Hijri year", async ({
    page,
  }) => {
    await toggle(page, "hijri");
    await page.getByTestId("month-select").selectOption({ label: "Muharram" });
    await expect(page.getByTestId("month-title")).toHaveText("Muharram 1448");

    await page.getByTestId("previous-month").click();
    await expect(page.getByTestId("month-title")).toHaveText(
      "Dhu al-Hijjah 1447"
    );
    // The arrow is named for the month it goes to.
    await expect(
      page
        .getByRole("button", { name: "Previous month, Dhu al-Qaʿdah 1447" })
        .first()
    ).toBeVisible();

    await page.getByTestId("next-month").click();
    await page.getByTestId("next-month").click();
    await expect(page.getByTestId("month-title")).toHaveText("Safar 1448");
    await waitForMonthTable(page);
    expect((await monthRows(page)).length).toBeGreaterThan(27);
  });

  test("keeps the year on show in the year select past the end of its range", async ({
    page,
  }) => {
    await toggle(page, "hijri");
    const years = page.getByTestId("year-select").locator("option");
    const last = Number(await years.last().getAttribute("value"));
    await page.getByTestId("year-select").selectOption(String(last));
    await page
      .getByTestId("month-select")
      .selectOption({ label: "Dhu al-Hijjah" });
    await page.getByTestId("next-month").click();
    await expect(page.getByTestId("month-title")).toHaveText(
      `Muharram ${last + 1}`
    );
    await expect(page.getByTestId("year-select")).toHaveValue(String(last + 1));
  });

  test("goes no further back than the first timetable from the selects", async ({
    page,
  }) => {
    // London's first file is 2022, which begins on 27 Jumada I 1443, so the
    // year select offers 1443 - and with it months that begin in 2021, which
    // the file after would be shown for. Jumada II 1443 begins on 4 January
    // 2022, the first month the arrow stops at.
    await toggle(page, "hijri");
    await page.getByTestId("year-select").selectOption("1443");
    await expect(page.getByTestId("month-title")).toHaveText("Rajab 1443");
    await page.getByTestId("month-select").selectOption({ label: "Muharram" });
    await expect(page.getByTestId("month-title")).toHaveText("Jumada II 1443");
    await expect(page.getByTestId("month-other")).toHaveText(
      "4 Jan – 1 Feb 2022"
    );
    await expect(page.getByTestId("previous-month")).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  test("says which calendar is which, and which is chosen", async ({
    page,
  }) => {
    await expect(page.getByTestId("calendar-gregorian")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByTestId("calendar-hijri")).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    await toggle(page, "hijri");
    await expect(page.getByTestId("calendar-gregorian")).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    await expect(page.getByTestId("calendar-hijri")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});

test("shows no toggle on an engine without Umm al-Qura", async ({ page }) => {
  // An engine that names the calendar and counts the Gregorian one: the app's
  // check reads a known date, which this cannot answer.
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
  await pinDate(page, DECEMBER_15);
  await completeSetup(page);
  await openMonth(page);

  await expect(page.getByTestId("month-title")).toHaveText("December 2026");
  await expect(page.getByTestId("calendar-toggle")).toHaveCount(0);
  await expect(page.getByTestId("month-day-other")).toHaveCount(0);
  await expect(page.getByTestId("month-divider")).toHaveCount(0);
  await expect(page.getByTestId("month-other")).toHaveCount(0);
  expect(await monthRows(page)).toHaveLength(31);
  // Still the whole Gregorian month's times.
  expect((await monthRows(page))[0][1]).toMatch(/^\d{2}:\d{2}$/);
});
