import { test, expect, type Page } from "@playwright/test";
import {
  completeSetup,
  openSettings,
  pinDate,
  PRAYER_STRIP,
  nextDaysRows,
  openMonth,
  todayTimes,
  waitForNextDays,
} from "./support/app";

// The system text size (MEL-105). On the web that is the browser's own font
// size, which `medium` resolves to - set here through Chrome's DevTools
// protocol, the same setting a reader changes in the browser's settings. The
// phones feed the same number in from Dynamic Type and Android's font scale
// (textScale.ts), so what is checked here is the layout they get.

// 15 January 2026, a winter afternoon: Asr is next. Times from
// src/prayer_data/london-2026.json, row 1/15 (Earlier'i Asr).
const AFTERNOON = "2026-01-15T14:00:00Z";
const TIMES = {
  Fajr: "06:20",
  Shuruq: "07:57",
  Duhr: "12:15",
  Asr: "14:02",
  Maghrib: "16:24",
  Isha: "18:01",
};

/** The browser's text size, as a multiple of its 16px default. */
async function setTextSize(page: Page, scale: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 16 * scale } });
}

/** The strip's cells' boxes, in the order Fajr to Isha. */
async function cellBoxes(page: Page) {
  return page.locator("[data-testid=strip-cell]").evaluateAll((cells) =>
    cells.map((cell) => {
      const { left, right, top, bottom } = cell.getBoundingClientRect();
      return { left, right, top, bottom };
    })
  );
}

/**
 * Whether any two of the Next 7 days card's columns overlap: each time's box
 * against its neighbour's, row by row.
 */
async function columnsOverlap(page: Page) {
  return page.locator("[data-testid=next-day]").evaluateAll((rows) =>
    rows.some((row) => {
      const cells = Array.from(
        row.querySelectorAll(".NextDaysCard__time, .NextDaysCard__date")
      ).map((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getBoundingClientRect();
      });
      return cells.some(
        (cell, i) => i > 0 && cell.left < cells[i - 1].right - 0.5
      );
    })
  );
}

/** Whether anything has made the page scroll sideways. */
async function widerThanPage(page: Page) {
  return page.evaluate(() => {
    const content = document.querySelector("ion-content");
    const scroller = content?.shadowRoot?.querySelector(".inner-scroll");
    return (
      document.documentElement.scrollWidth > window.innerWidth + 1 ||
      (scroller != null && scroller.scrollWidth > scroller.clientWidth + 1)
    );
  });
}

/** The Next 7 days card's text and boxes, leaving out its hidden probes. */
const NEXT_DAYS_TEXT = [
  ".NextDaysCard__header *",
  ".NextDaysCard__blocks *",
  ".NextDaysCard__table *",
].join(", ");

/** Text in the strip or the month table that does not fit its box. */
async function clippedText(page: Page, selector: string) {
  return page
    .locator(selector)
    .evaluateAll((elements) =>
      elements
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent)
    );
}

test.describe("at the default text size", () => {
  test.beforeEach(async ({ page }) => {
    await pinDate(page, AFTERNOON);
    await completeSetup(page);
  });

  test("keeps the six times in one row", async ({ page }) => {
    expect(await todayTimes(page)).toEqual(TIMES);
    const boxes = await cellBoxes(page);
    expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1);
    await expect(page.locator(".PrayerDayCard--rows")).toHaveCount(0);
  });

  test("keeps one row on a 375px phone, the narrowest in use", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await expect(page.locator(PRAYER_STRIP)).toBeVisible();
    const boxes = await cellBoxes(page);
    expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1);
    expect(
      await clippedText(
        page,
        ".PrayerDayCard__cell-name, .PrayerDayCard__cell-time"
      )
    ).toEqual([]);
  });

  test("keeps the place and date in the card, beside the countdown", async ({
    page,
  }) => {
    await expect(page.getByTestId("day-meta-outside")).toHaveCount(0);
    const card = (await page.locator(".PrayerDayCard").boundingBox())!;
    const date = (await page.getByTestId("day-date").boundingBox())!;
    expect(date.y + date.height).toBeLessThanOrEqual(card.y + card.height);
    expect(date.x).toBeGreaterThan(card.x + card.width / 2);
  });

  test("keeps the next seven days in seven columns", async ({ page }) => {
    await waitForNextDays(page);
    await expect(page.locator("[data-layout=normal]")).toHaveCount(1);
    expect(
      await clippedText(page, ".NextDaysCard__name, .NextDaysCard__time")
    ).toEqual([]);
  });

  test("keeps seven columns on a 375pt phone, a little tighter", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await waitForNextDays(page);
    await expect(
      page.locator("[data-layout=normal], [data-layout=compact]")
    ).toHaveCount(1);
    await expect(page.locator("[data-layout=stacked]")).toHaveCount(0);
    expect(await columnsOverlap(page)).toBe(false);
  });

  test("stacks each day 3 x 2 on a 320pt phone, and clips nothing", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.locator("[data-layout=stacked]")).toHaveCount(1);
    await waitForNextDays(page);
    expect((await nextDaysRows(page))[0]).toEqual([
      "15",
      ...Object.values(TIMES),
    ]);
    expect(await clippedText(page, NEXT_DAYS_TEXT)).toEqual([]);
    expect(await widerThanPage(page)).toBe(false);
  });

  test("does not make the month table scroll", async ({ page }) => {
    await openMonth(page);
    await expect(
      page.locator(".MonthPrayerTable__scroller--scrolls")
    ).toHaveCount(0);
  });
});

test.describe("at twice the text size", () => {
  test.beforeEach(async ({ page }) => {
    await setTextSize(page, 2);
    await pinDate(page, AFTERNOON);
    await completeSetup(page);
  });

  test("makes the card's text bigger", async ({ page }) => {
    const size = await page
      .locator(".PrayerDayCard__cell-time")
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    // 16px at the default size.
    expect(size).toBe(32);
  });

  test("shows every prayer, in two rows of three, without overlaps", async ({
    page,
  }) => {
    expect(await todayTimes(page)).toEqual(TIMES);
    await expect(page.locator(".PrayerDayCard--rows")).toHaveCount(1);

    const card = (await page.locator(".PrayerDayCard").boundingBox())!;
    const boxes = await cellBoxes(page);
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(card.x);
      expect(box.right).toBeLessThanOrEqual(card.x + card.width);
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const overlap =
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1;
        expect(overlap, `cells ${i} and ${j} overlap`).toBe(false);
      }
    }
    expect(
      await clippedText(
        page,
        ".PrayerDayCard__cell-name, .PrayerDayCard__cell-time"
      )
    ).toEqual([]);
  });

  test("sets the place and date under the card, centred", async ({ page }) => {
    const outside = page.getByTestId("day-meta-outside");
    await expect(outside).toBeVisible();
    await expect(outside).toContainText("London");
    await expect(page.getByTestId("day-date")).toHaveCount(1);

    const card = (await page.locator(".PrayerDayCard").boundingBox())!;
    const line = (await outside.locator("p").first().boundingBox())!;
    expect(line.y).toBeGreaterThanOrEqual(card.y + card.height);
    const middle = line.x + line.width / 2;
    expect(Math.abs(middle - (card.x + card.width / 2))).toBeLessThan(2);
    expect(await clippedText(page, "[data-testid=day-meta-outside] p")).toEqual(
      []
    );
    // What decides it is measured off the screen, and must not widen it.
    const probe = await page
      .locator(".PrayerDayCard__fit-probe")
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(probe).toBe(0);
  });

  test("highlights the next prayer where it is, in the second row", async ({
    page,
  }) => {
    // Asr: first column, second row.
    await expect(
      page.locator("[data-testid=strip-cell][data-next=true]")
    ).toContainText("Asr");
    // Polled: the pane glides into place when the layout changes.
    const offset = () =>
      page.evaluate(() => {
        const pane = document
          .querySelector("[data-testid=highlight-pane]")!
          .getBoundingClientRect();
        const cell = document
          .querySelector("[data-testid=strip-cell][data-next=true]")!
          .getBoundingClientRect();
        return Math.max(
          Math.abs(pane.left - cell.left),
          Math.abs(pane.top - cell.top)
        );
      });
    await expect.poll(offset).toBeLessThan(2);
  });

  test("stacks each day of the next seven, and clips nothing", async ({
    page,
  }) => {
    await expect(page.locator("[data-layout=stacked]")).toHaveCount(1);
    await waitForNextDays(page);
    expect((await nextDaysRows(page))[0]).toEqual([
      "15",
      ...Object.values(TIMES),
    ]);
    expect(await clippedText(page, NEXT_DAYS_TEXT)).toEqual([]);
    expect(await widerThanPage(page)).toBe(false);
    // The Month button grows with the text, and its label is whole.
    const button = (await page.getByTestId("month-button").boundingBox())!;
    expect(button.height).toBeGreaterThanOrEqual(44);
  });

  test("stacks them at 320pt too, without widening the page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await waitForNextDays(page);
    await expect(page.locator("[data-layout=stacked]")).toHaveCount(1);
    expect(await clippedText(page, NEXT_DAYS_TEXT)).toEqual([]);
    expect(await widerThanPage(page)).toBe(false);
  });

  test("scrolls the month table sideways rather than breaking its times", async ({
    page,
  }) => {
    await openMonth(page);
    const scroller = page.locator(".MonthPrayerTable__scroller--scrolls");
    await expect(scroller).toHaveCount(1);
    expect(
      await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)
    ).toBe(true);
    expect(await clippedText(page, ".MonthPrayerTable__col")).toEqual([]);
    // One line each: a time broken over two lines read as "06:2" and "6".
    // The day's own cell stacks weekday, day and the other calendar's day
    // (MEL-392), which makes its whole row that tall - so what is counted is
    // the time's own line boxes, not the cell's height.
    const lines = await page
      .locator(
        ".MonthPrayerTable tbody tr[data-day] td:not(.MonthPrayerTable__col--day)"
      )
      .evaluateAll((cells) =>
        cells.map((cell) => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return range.getClientRects().length;
        })
      );
    expect(Math.max(...lines)).toBeLessThan(2);
  });

  test("keeps the month's place chips on one line, whole, scrolling sideways", async ({
    page,
  }) => {
    // Four places (MEL-429): more than fit across at this size.
    await page.evaluate(() => {
      const key = "CapacitorStorage.settings";
      const settings = JSON.parse(localStorage.getItem(key)!);
      settings.places = ["istanbul", "saudi:74", "kazakhstan:72"].map((location) => ({ location, asrMethod: "earlier" }));
      localStorage.setItem(key, JSON.stringify(settings));
    });
    await page.reload();
    await expect(page.locator(PRAYER_STRIP)).toBeVisible();
    await openMonth(page);
    const chips = page.locator(".MonthPlaceChips__chip, .MonthPlaceChips__add");
    await expect(chips).toHaveCount(5);
    const boxes = await chips.evaluateAll((els) =>
      els.map((el) => {
        const { left, right, top, height } = el.getBoundingClientRect();
        // The label's own line boxes: two would be a name broken in half.
        const text = Array.from(el.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
        const range = document.createRange();
        if (text) range.selectNodeContents(text);
        return { left, right, top, height, wraps: text != null && range.getClientRects().length > 1 };
      })
    );
    // One row, in order, none overlapping, none with its text wrapped.
    expect(new Set(boxes.map((box) => Math.round(box.top))).size).toBe(1);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].left).toBeGreaterThanOrEqual(boxes[i - 1].right);
    expect(boxes.some((box) => box.wraps)).toBe(false);
    // Text stops at 16px, so chips stop at 32px.
    expect(Math.round(boxes[0].height)).toBe(32);
    const row = page.getByTestId("month-places");
    expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  });

  test("keeps the month table's header row under the month controls", async ({
    page,
  }) => {
    // Scrolling sideways, the table's scroller would stop the header sticking
    // (MEL-397), and the screen opens scrolled down to today.
    await openMonth(page);
    await expect(
      page.locator(".MonthPrayerTable__scroller--scrolls")
    ).toHaveCount(1);
    const today = page.locator(".MonthPrayerTable__row[aria-current='date']");
    await expect(today).not.toHaveClass(/MonthPrayerTable__row--flash/, {
      timeout: 5000,
    });
    const content = page.locator("ion-content", {
      has: page.getByTestId("month-scroller"),
    });
    const gap = () =>
      content.evaluate(async (el) => {
        const scroller = await (el as HTMLIonContentElement).getScrollElement();
        const th = el.querySelector(".MonthPrayerTable thead th:nth-child(2)")!;
        return (
          th.getBoundingClientRect().top - scroller.getBoundingClientRect().top
        );
      });
    // Polled: until the page has slid in, the row has not started flashing
    // either, so the wait above can pass before the screen goes to today.
    await expect
      .poll(() =>
        content.evaluate(
          async (el) =>
            (
              await (el as HTMLIonContentElement).getScrollElement()
            ).scrollTop
        )
      )
      .toBeGreaterThan(0);
    await expect.poll(gap).toBeCloseTo(0, 0);
    await expect(
      page.locator(".MonthPrayerTable thead th").nth(1)
    ).toBeInViewport();

    await content.evaluate((el) =>
      (el as HTMLIonContentElement).scrollToPoint(0, 100000)
    );
    await expect.poll(gap).toBeCloseTo(0, 0);

    // At the top it is back in its own place, in the card.
    await content.evaluate((el) =>
      (el as HTMLIonContentElement).scrollToPoint(0, 0)
    );
    await expect.poll(gap).toBeGreaterThan(0);
  });

  test("pulses today's pinned date without letting the times show through", async ({
    page,
  }) => {
    await openMonth(page);
    const scroller = page.locator(".MonthPrayerTable__scroller--scrolls");
    await expect(scroller).toHaveCount(1);
    const today = page.locator(".MonthPrayerTable__row[aria-current='date']");
    await expect(today).not.toHaveClass(/MonthPrayerTable__row--flash/, {
      timeout: 5000,
    });
    // Scrolled sideways, the times pass under the pinned date cell.
    await scroller.evaluate((el) => (el.scrollLeft = 200));
    await page.getByTestId("show-today").click();
    // Every frame of the pulse: the cell's own colour stays opaque, and the
    // pulse is still seen, in the shadow laid over it.
    const frames = await today.locator(".MonthPrayerTable__col--day").evaluate(
      (cell) =>
        new Promise<Array<{ background: number; shadow: number }>>(
          (resolve) => {
            const alpha = (colour: string) => {
              const parts = colour.match(/rgba?\(([^)]*)\)/)?.[1].split(",");
              return parts == null || parts.length < 4
                ? 1
                : parseFloat(parts[3]);
            };
            const seen: Array<{ background: number; shadow: number }> = [];
            const start = performance.now();
            const sample = () => {
              const style = getComputedStyle(cell);
              seen.push({
                background: alpha(style.backgroundColor),
                shadow: style.boxShadow === "none" ? 0 : alpha(style.boxShadow),
              });
              if (performance.now() - start < 1800) {
                requestAnimationFrame(sample);
              } else {
                resolve(seen);
              }
            };
            sample();
          }
        )
    );
    expect(Math.min(...frames.map((frame) => frame.background))).toBe(1);
    expect(Math.max(...frames.map((frame) => frame.shadow))).toBeGreaterThan(
      0.2
    );
  });

  test("wraps settings' labels rather than cutting them off", async ({
    page,
  }) => {
    await openSettings(page);
    const cut = await page.evaluate(() => {
      const parts = document.querySelectorAll("ion-toggle, ion-select");
      const clipped: Array<string> = [];
      parts.forEach((host) => {
        host.shadowRoot
          ?.querySelectorAll("[part~=label], [part~=text]")
          .forEach((part) => {
            const el = part as HTMLElement;
            if (el.scrollWidth > el.clientWidth + 1) {
              clipped.push(host.textContent ?? el.textContent ?? "");
            }
          });
      });
      return clipped;
    });
    expect(cut).toEqual([]);
    await expect(
      page.locator("ion-toggle").filter({ hasText: "Prayer Notifications" })
    ).toBeVisible();
  });
});

test("stops growing at twice the default size", async ({ page }) => {
  await setTextSize(page, 3);
  await pinDate(page, AFTERNOON);
  await completeSetup(page);
  const size = await page
    .locator(".PrayerDayCard__cell-time")
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBe(32);
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
});

test.describe("on a 360px phone at the default size", () => {
  // The commonest Android width (MEL-359). Whether the place and date sit
  // beside the countdown used to depend on the weekday: "Fri" fitted where
  // "Thu" did not, so the card changed layout from one day to the next. It
  // is decided against the widest date now, and these nights have Fajr
  // "11h" away, as wide as the countdown gets, its digits being tabular.
  test.use({ viewport: { width: 360, height: 740 } });

  /** Seven days in a row, and two of the widest months' names. */
  const NIGHTS: Array<[string, string]> = [
    ["2026-01-12T19:00:00Z", "Mon 12 Jan"],
    ["2026-01-13T19:00:00Z", "Tue 13 Jan"],
    ["2026-01-14T19:00:00Z", "Wed 14 Jan"],
    ["2026-01-15T19:00:00Z", "Thu 15 Jan"],
    ["2026-01-16T19:00:00Z", "Fri 16 Jan"],
    ["2026-01-17T19:00:00Z", "Sat 17 Jan"],
    ["2026-01-18T19:00:00Z", "Sun 18 Jan"],
    ["2026-09-23T10:00:00Z", "Wed 23 Sept"],
    ["2026-05-27T10:00:00Z", "Wed 27 May"],
  ];

  async function layoutAt(page: Page, [iso, date]: [string, string]) {
    await page.clock.setFixedTime(new Date(iso));
    await expect(page.getByTestId("day-date")).toHaveText(date);
    await expect(page.getByTestId("countdown")).toContainText("h");
    const outside = (await page.getByTestId("day-meta-outside").count()) > 0;
    // Beside the countdown, the countdown never wraps to make room.
    const countdown = page.getByTestId("countdown");
    const lines = await countdown.evaluate(
      (el) =>
        el.getBoundingClientRect().height /
        parseFloat(getComputedStyle(el).lineHeight || "0")
    );
    return { outside, lines };
  }

  test("lays the card out the same on every day of the week", async ({
    page,
  }) => {
    await pinDate(page, NIGHTS[0][0]);
    await completeSetup(page);
    const layouts = [];
    for (const night of NIGHTS) {
      layouts.push(await layoutAt(page, night));
    }
    expect(new Set(layouts.map((l) => l.outside)).size).toBe(1);
    for (const { lines } of layouts) {
      expect(lines).toBeLessThan(1.5);
    }
  });
});

test.describe("the toolbar on a narrow phone at twice the text size", () => {
  // 1080 x 2400 at 560 dpi is 308px across. A wrapping title broke "Prayer
  // Times" over four lines there, and the lantern and cog were 48px each.
  test.use({
    viewport: { width: 308, height: 686 },
    permissions: ["notifications"],
  });

  test.beforeEach(async ({ page }) => {
    await setTextSize(page, 2);
    await pinDate(page, AFTERNOON);
    await completeSetup(page);
  });

  async function toolbar(page: Page, title: string) {
    return page.evaluate((title) => {
      const shown = Array.from(
        document.querySelectorAll<HTMLElement>(".PageTitle__text")
      ).find((el) => el.textContent === title)!;
      const toolbar = shown.closest("ion-toolbar")!;
      const icons = Array.from(
        toolbar.querySelectorAll<HTMLElement>(
          ".KeepAwakeButton__icon, ion-icon[slot=icon-only]"
        )
      ).map((icon) => icon.getBoundingClientRect().width);
      return {
        text: shown.textContent,
        lines: Math.round(
          shown.getBoundingClientRect().height /
            parseFloat(getComputedStyle(shown).lineHeight)
        ),
        size: parseFloat(getComputedStyle(shown).fontSize),
        cut: shown.scrollWidth > shown.clientWidth + 1,
        icons,
        toolbarHeight: toolbar.getBoundingClientRect().height,
      };
    }, title);
  }

  test("keeps Home's title on one line, whole, and its icons usable", async ({
    page,
  }) => {
    const bar = await toolbar(page, "Prayer Times");
    expect(bar.lines).toBe(1);
    expect(bar.cut).toBe(false);
    expect(bar.size).toBeLessThanOrEqual(28);
    expect(bar.icons).toHaveLength(2);
    // 24 and 25.2px at the default size, and no more than 1.2x that.
    for (const width of bar.icons) expect(width).toBeLessThanOrEqual(30.3);
    expect(bar.toolbarHeight).toBeLessThan(80);
  });

  test("keeps the longest title on one line too", async ({ page }) => {
    await openSettings(page);
    await page
      .locator("ion-toggle")
      .filter({ hasText: "Prayer Notifications" })
      .click();
    await page.getByTestId("notification-settings-row").click();
    await expect(
      page.locator(".PageTitle__text", { hasText: "Notification Settings" })
    ).toBeVisible();
    await page.waitForTimeout(500);
    const bar = await toolbar(page, "Notification Settings");
    expect(bar.cut).toBe(false);
    expect(bar.lines).toBe(1);
    expect(bar.size).toBeLessThanOrEqual(28);
  });
});
