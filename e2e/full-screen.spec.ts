import { test, expect, type Page } from "@playwright/test";
import { PRAYER_STRIP, completeSetup, openDebugLink, pinDate } from "./support/app";

// The today card over the whole screen (MEL-444). A headless browser has no
// screen to keep on or to turn, so both are stood in for, and the specs read
// what the page asked of them.

const PHONE = { width: 393, height: 852 };
const ON_ITS_SIDE = { width: 852, height: 393 };

type Asked = { held: number; locks: string[]; unlocks: number };

async function stubScreen(page: Page, options: { canLock: boolean }) {
  await page.addInitScript(({ canLock }) => {
    const asked = { held: 0, locks: [] as string[], unlocks: 0 };
    (window as unknown as { __screen: typeof asked }).__screen = asked;
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request: async () => {
          asked.held += 1;
          const lock = {
            released: false,
            release: async () => {
              if (lock.released) return;
              lock.released = true;
              asked.held -= 1;
            },
          };
          return lock;
        },
      },
    });
    Object.defineProperty(window.screen, "orientation", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        type: "portrait-primary",
        angle: 0,
        lock: canLock
          ? async (to: string) => {
              asked.locks.push(to);
            }
          : undefined,
        unlock: () => {
          asked.unlocks += 1;
        },
      }),
    });
  }, options);
}

const asked = (page: Page) =>
  page.evaluate(() => (window as unknown as { __screen: Asked }).__screen);

const card = (page: Page) => page.getByTestId("full-screen");
const rotate = (page: Page) => page.getByTestId("full-screen-rotate");

async function open(page: Page) {
  await page.getByTestId("full-screen-open").click();
  await expect(card(page)).toBeVisible();
}

test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

test.beforeEach(async ({ page }) => {
  // Duhr is at 12:04 on 22 December 2026.
  await pinDate(page, "2026-12-22T11:56:00Z");
});

test.describe("where the screen can be turned", () => {
  test.beforeEach(async ({ page }) => {
    await stubScreen(page, { canLock: true });
    await completeSetup(page);
  });

  test("opens over the whole screen, and closes back to Home", async ({
    page,
  }) => {
    await open(page);
    const full = card(page).locator(".PrayerDayCard");
    await expect
      .poll(() => full.boundingBox())
      .toEqual({ x: 0, y: 0, ...PHONE });
    await expect(full.getByTestId("strip-cell")).toHaveCount(6);
    await expect(full).toContainText("Duhr in");
    await expect(full).toContainText("8m");
    await expect(full).toContainText("London");
    // The lantern is behind it, out of reach.
    await expect(page.locator("ion-router-outlet")).toHaveAttribute("inert", "");

    await page.getByTestId("full-screen-close").click();
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator(PRAYER_STRIP)).toBeVisible();
    await expect(page.locator("ion-router-outlet")).not.toHaveAttribute("inert");
    // The button that opened it has the focus again, and still works.
    await expect(page.getByTestId("full-screen-open")).toBeFocused();
    await open(page);
  });

  test("the rotate button folds to its icon after five seconds", async ({
    page,
  }) => {
    await open(page);
    await expect(rotate(page)).toHaveAttribute("data-folded", "false");
    await expect(rotate(page)).toContainText("Rotate to landscape");
    const wide = (await rotate(page).boundingBox())!.width;
    expect(wide).toBeGreaterThan(150);
    await expect(rotate(page)).toHaveAttribute("data-folded", "true", {
      timeout: 8000,
    });
    await expect
      .poll(async () => Math.round((await rotate(page).boundingBox())!.width))
      .toBe(44);
  });

  test("the rotate button asks for landscape, and closing gives it back", async ({
    page,
  }) => {
    await open(page);
    expect((await asked(page)).locks).toEqual([]);
    await rotate(page).click();
    await expect.poll(async () => (await asked(page)).locks).toEqual([
      "landscape",
    ]);
    const before = (await asked(page)).unlocks;
    await page.getByTestId("full-screen-close").click();
    await expect(card(page)).toHaveCount(0);
    expect((await asked(page)).unlocks).toBeGreaterThan(before);
    expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
  });

  test("tapping the rotate button twice asks once", async ({ page }) => {
    await open(page);
    await rotate(page).evaluate((button: HTMLElement) => {
      button.click();
      button.click();
    });
    await expect.poll(async () => (await asked(page)).locks).toEqual([
      "landscape",
    ]);
    // Nor does the second undo the first, a moment later.
    await page.waitForTimeout(300);
    await expect(rotate(page)).toBeVisible();
    expect(await page.evaluate(() => document.fullscreenElement != null)).toBe(
      true
    );
  });

  // The system can end the app, or reload its page, while it is turned.
  test("a turn left from before the app started is given back", async ({
    page,
  }) => {
    await expect
      .poll(async () => (await asked(page)).unlocks)
      .toBeGreaterThan(0);
  });

  test("a widget notice's tap closes it, to show the card on Home", async ({
    page,
  }) => {
    await open(page);
    await openDebugLink(page, "belfastsalah://home");
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  });

  test("on its side there is no rotate button, and one row of times", async ({
    page,
  }) => {
    await page.setViewportSize(ON_ITS_SIDE);
    await open(page);
    await expect(page.getByTestId("full-screen-close")).toBeVisible();
    await expect(rotate(page)).toBeHidden();
    const tops = await card(page)
      .getByTestId("strip-cell")
      .evaluateAll((cells) =>
        cells.map((cell) => Math.round(cell.getBoundingClientRect().top))
      );
    expect(new Set(tops).size).toBe(1);
    // Turned upright while it is open, the button is there after all.
    await page.setViewportSize(PHONE);
    await expect(rotate(page)).toBeVisible();
  });

  test("the screen stays awake while it is open, and not after", async ({
    page,
  }) => {
    expect((await asked(page)).held).toBe(0);
    await open(page);
    await expect.poll(async () => (await asked(page)).held).toBe(1);
    await page.getByTestId("full-screen-close").click();
    await expect.poll(async () => (await asked(page)).held).toBe(0);
    await expect(
      page.getByRole("button", { name: "Keep screen on" })
    ).toHaveAttribute("aria-pressed", "false");
  });

  test("Escape and Android's back button close it", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Escape");
    await expect(card(page)).toHaveCount(0);

    await open(page);
    // As Ionic hands it out: every handler registers, the highest one runs.
    await page.evaluate(() => {
      const handlers: { priority: number; run: () => void }[] = [];
      document.dispatchEvent(
        new CustomEvent("ionBackButton", {
          detail: {
            register: (priority: number, run: () => void) =>
              handlers.push({ priority, run }),
          },
        })
      );
      handlers.sort((a, b) => b.priority - a.priority)[0].run();
    });
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  });
});

test("with the lantern on, closing leaves the screen awake", async ({ page }) => {
  await stubScreen(page, { canLock: true });
  await completeSetup(page, { settings: { keepAwake: "true" } });
  await expect.poll(async () => (await asked(page)).held).toBe(1);
  await open(page);
  await page.getByTestId("full-screen-close").click();
  await expect(card(page)).toHaveCount(0);
  expect((await asked(page)).held).toBe(1);
});

test("no rotate button where the screen cannot be turned", async ({ page }) => {
  await stubScreen(page, { canLock: false });
  await completeSetup(page);
  await open(page);
  await expect(page.getByTestId("full-screen-close")).toBeVisible();
  await expect(rotate(page)).toHaveCount(0);
});

test("on its side the words and times clear the phone's cutout", async ({
  page,
}) => {
  await stubScreen(page, { canLock: false });
  await page.setViewportSize(ON_ITS_SIDE);
  await completeSetup(page);
  // An iPhone's insets. ion-card sets the side ones to 0 on itself, which
  // put the times under the cutout.
  await page.addStyleTag({
    content: `html { --ion-safe-area-left: 59px !important;
      --ion-safe-area-right: 59px !important; }`,
  });
  await open(page);
  const full = card(page);
  const left = (await full.getByTestId("strip-cell").first().boundingBox())!.x;
  expect(left).toBeGreaterThanOrEqual(59);
  const close = (await page.getByTestId("full-screen-close").boundingBox())!;
  expect(close.x + close.width).toBeLessThanOrEqual(ON_ITS_SIDE.width - 59);
});

// The widest countdown, on the smallest phones and at the largest text: the
// words never reach the times, and nothing runs off the screen.
for (const { name, size, font } of [
  { name: "a small phone at 2x text", size: { width: 320, height: 568 }, font: 32 },
  { name: "a phone at 2x text", size: PHONE, font: 32 },
  { name: "a small phone on its side", size: { width: 568, height: 320 }, font: 16 },
  { name: "a phone on its side at 2x text", size: ON_ITS_SIDE, font: 32 },
]) {
  test(`everything fits on ${name}`, async ({ page }) => {
    await pinDate(page, "2026-12-22T17:50:00Z");
    await stubScreen(page, { canLock: true });
    await page.setViewportSize(size);
    const session = await page.context().newCDPSession(page);
    await session.send("Page.setFontSizes", {
      fontSizes: { standard: font, fixed: font },
    });
    await completeSetup(page);
    await open(page);
    await expect(card(page)).toContainText("12h 32m");
    await expect
      .poll(() =>
        card(page).evaluate((full) => {
          const box = (s: string) =>
            full.querySelector(s)!.getBoundingClientRect();
          const cells = [
            ...full.querySelectorAll("[data-testid=strip-cell]"),
          ].map((cell) => cell.getBoundingClientRect());
          const words = box(".PrayerDayCard__entering .PrayerDayCard__remaining");
          const close = box("[data-testid=full-screen-close]");
          return {
            clearOfTimes:
              box(".PrayerDayCard__since").bottom <=
              Math.min(...cells.map((cell) => cell.top)),
            onScreen:
              words.right <= innerWidth &&
              cells.every(
                (cell) =>
                  cell.left >= 0 &&
                  cell.right <= innerWidth &&
                  cell.bottom <= innerHeight
              ),
            clearOfClose:
              words.right <= close.left || words.top >= close.bottom,
          };
        })
      )
      .toEqual({ clearOfTimes: true, onScreen: true, clearOfClose: true });
  });
}

test("the countdown fits again when the text size changes while it is open", async ({
  page,
}) => {
  await pinDate(page, "2026-12-22T17:50:00Z");
  await stubScreen(page, { canLock: false });
  await completeSetup(page);
  await open(page);
  const session = await page.context().newCDPSession(page);
  await session.send("Page.setFontSizes", {
    fontSizes: { standard: 32, fixed: 32 },
  });
  // As the phone does on coming back from its settings.
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange"))
  );
  const label = card(page).locator(
    ".PrayerDayCard__entering .PrayerDayCard__label"
  );
  await expect
    .poll(() => label.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)))
    .toBeGreaterThan(30);
  const remaining = card(page).locator(
    ".PrayerDayCard__entering .PrayerDayCard__remaining"
  );
  await expect
    .poll(() =>
      remaining.evaluate((el) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        return words.getBoundingClientRect().right <= innerWidth;
      })
    )
    .toBe(true);
});

test("it fits again when the safe areas change on their own", async ({
  page,
}) => {
  await pinDate(page, "2026-12-22T17:50:00Z");
  await stubScreen(page, { canLock: false });
  await page.setViewportSize({ width: 568, height: 320 });
  await completeSetup(page);
  await open(page);
  // As Android's do: a moment after the screen has turned.
  await page.addStyleTag({
    content: `html { --ion-safe-area-top: 36px !important;
      --ion-safe-area-bottom: 30px !important; }`,
  });
  await expect
    .poll(() =>
      card(page).evaluate(
        (full) =>
          full.querySelector(".PrayerDayCard__timeline-row")!
            .getBoundingClientRect().top -
          full.querySelector(".PrayerDayCard__since")!.getBoundingClientRect()
            .bottom
      )
    )
    .toBeGreaterThanOrEqual(0);
});

test("a link opens it once, not again for another place", async ({ page }) => {
  await page.goto(
    "/settings/debug/day-card?location=london&theme=dark&at=2026-12-22T11:56&speed=0&fullscreen=true"
  );
  await expect(card(page)).toBeVisible();
  await page.getByTestId("full-screen-close").click();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Belfast", exact: true }).click();
  await expect(
    page.getByTestId("day-card-preview-card").getByTestId("strip-cell")
  ).toHaveCount(6);
  await expect(card(page)).toHaveCount(0);
});
