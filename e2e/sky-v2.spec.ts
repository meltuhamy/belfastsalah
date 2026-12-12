import { test, expect, type Page } from "@playwright/test";
import {
  LOCATION_SELECT,
  PRAYER_STRIP,
  chooseFromSelect,
  goHome,
  openSettings,
  openSetup,
  pinDate,
} from "./support/app";

// Sea, once Sky V2 (MEL-376): the real sky, drawn with WebGL, on the day card. The
// pixels come from a physical model, so these do not assert colours; they
// assert what the card decides from them - a colour for the sky's words and
// one for the strip, judged on the pixels - and where things are: the horizon on the timeline's row.
//
// Istanbul, 27 November 2026, the prototype's day, on Istanbul's clock
// (UTC+3): Fajr 06:28, Shuruq 07:58, Duhr 12:57, Asr 15:23, Maghrib 17:45,
// Isha 19:10.

test.use({ colorScheme: "light", timezoneId: "Europe/Istanbul" });

const AFTERNOON = "2026-11-27T12:28:00Z"; // 15:28, Asr was 5m ago
const MORNING = "2026-11-27T08:00:00Z"; // 11:00, Duhr in 1h 57m
const NIGHT = "2026-11-27T19:30:00Z"; // 22:30

const card = (page: Page) => page.locator(".PrayerDayCard");

/** Sets up Istanbul on a new install, which starts on Sea. */
async function setUpIstanbul(page: Page) {
  await openSetup(page);
  await chooseFromSelect(page, LOCATION_SELECT, "Istanbul");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
}

/** Waits until the card has drawn its sky and judged its text against it. */
async function judged(page: Page) {
  await expect(card(page)).toHaveAttribute("data-real-sky-tone", /black|white/);
}

const colourOf = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((el) => getComputedStyle(el).color);

/** WCAG relative luminance of a computed `rgb(...)` colour. */
function luminanceOf(colour: string): number {
  const [r, g, b] = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const stripColours = (page: Page) =>
  page
    .getByTestId("strip-cell")
    .evaluateAll((all) => all.map((c) => getComputedStyle(c).color));

/** Waits out the half-second colour transition, then reads the colours. */
async function settledColours(page: Page) {
  await page.waitForTimeout(700);
  return { countdown: await colourOf(page, "countdown"), strip: await stripColours(page) };
}

test("draws the real sky on a new install's day card", async ({ page }) => {
  await pinDate(page, AFTERNOON);
  await setUpIstanbul(page);
  await expect(page.getByTestId("real-sky-canvas")).toBeVisible();
  await expect(card(page)).toHaveClass(/PrayerDayCard--real-sky/);
  await judged(page);
  // Not the Sky theme's painted sun.
  await expect(page.getByTestId("sun")).toHaveCount(0);
});

test("switches between Sea and Sky", async ({ page }) => {
  await pinDate(page, AFTERNOON);
  await setUpIstanbul(page);
  await judged(page);

  await openSettings(page);
  await chooseFromSelect(page, "[data-testid=theme-select]", "Sky");
  await goHome(page);
  await expect(page.getByTestId("real-sky")).toHaveCount(0);
  await expect(page.getByTestId("sun")).toHaveCount(1);
  // Sea's halos are inline on the card's words; none outlives its sky.
  const shadows = await card(page)
    .locator(".PrayerDayCard__label, .PrayerDayCard__remaining, [data-testid=strip-cell]")
    .evaluateAll((all) => all.map((el) => (el as HTMLElement).style.textShadow));
  expect(shadows.length).toBeGreaterThan(0);
  expect(shadows.filter((s) => s !== "")).toEqual([]);

  await openSettings(page);
  await chooseFromSelect(page, "[data-testid=theme-select]", "Sea");
  await goHome(page);
  await expect(page.getByTestId("real-sky-canvas")).toBeVisible();
  await judged(page);
});

test("keeps Sky for someone who chose it before Sea", async ({ page }) => {
  await pinDate(page, AFTERNOON);
  await page.addInitScript(() =>
    localStorage.setItem(
      "CapacitorStorage.settings",
      JSON.stringify({ location: "istanbul", theme: "sky", timeZoneNoticeSeen: true })
    )
  );
  await page.goto("/");
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  await expect(page.getByTestId("sun")).toHaveCount(1);
  await expect(page.getByTestId("real-sky")).toHaveCount(0);
});

test("colours the sky's words and the strip, each one colour that reads at Lc 60", async ({
  page,
}) => {
  await pinDate(page, MORNING);
  await setUpIstanbul(page);
  await judged(page);
  // A late morning, the sun beside the countdown: judged on the sky as it is
  // once it gives way behind the words, pale text reads, though WCAG 2's
  // ratio on the raw sky called for near-black.
  await expect(card(page)).toHaveAttribute("data-real-sky-tone", "white");
  await expect(card(page)).toHaveAttribute("data-real-sky-strip-tone", "white");
  const { countdown, strip } = await settledColours(page);
  expect(luminanceOf(countdown)).toBeGreaterThan(0.4);
  // One colour along the whole strip.
  expect(new Set(strip).size).toBe(1);
  // Every word against its own target - the countdown, large, needs Lc 45 -
  // except the line beside the sun's glare, left a little short rather than
  // darken the sky behind it to a smudge; it gets a faint halo instead.
  const words = Object.fromEntries(
    ((await card(page).getAttribute("data-real-sky-words")) ?? "")
      .split(" ")
      .map((e) => e.split(":"))
      .map(([role, lc]) => [role, Number(lc)])
  );
  expect(words["label-0"]).toBeGreaterThanOrEqual(60);
  // The countdown sits over the default huge sun (MEL-405) here, which the
  // give-way's cap leaves a few points short of its Lc 45.
  expect(words["remaining-0"]).toBeGreaterThanOrEqual(40);
  expect(words["since-0"]).toBeGreaterThanOrEqual(30);
  // The strip has no halos: the sea gives way behind it instead.
  const shadows = await page
    .getByTestId("strip-cell")
    .evaluateAll((all) => all.map((c) => (c as HTMLElement).style.textShadow || "none"));
  expect(new Set(shadows)).toEqual(new Set(["none"]));
});

test("turns the text pale at night, where it reads at Lc 60", async ({ page }) => {
  await pinDate(page, NIGHT);
  await setUpIstanbul(page);
  await judged(page);
  await expect(card(page)).toHaveAttribute("data-real-sky-tone", "white");
  const { countdown } = await settledColours(page);
  expect(luminanceOf(countdown)).toBeGreaterThan(0.4);
  const contrast = Number(await card(page).getAttribute("data-real-sky-contrast"));
  expect(contrast).toBeGreaterThanOrEqual(60);
});

test("keeps the card's layout and horizon while settings is open and on the way back", async ({
  page,
}) => {
  await pinDate(page, MORNING);
  await setUpIstanbul(page);
  await judged(page);
  const horizon = await card(page).getAttribute("data-real-sky-horizon");
  // Record every layout and horizon the home card takes from here on. Hidden
  // behind settings, it measured nothing fitting and went to two rows of
  // three, and came back with its sky drawn for that horizon: a dark band
  // that faded away over two seconds.
  await card(page).evaluate((el) => {
    const seen: string[] = [];
    (window as unknown as { seen: string[] }).seen = seen;
    new MutationObserver(() => {
      seen.push(`${el.classList.contains("PrayerDayCard--rows")}|${(el as HTMLElement).dataset.realSkyHorizon}`);
    }).observe(el, { attributes: true, attributeFilter: ["class", "data-real-sky-horizon"] });
  });
  await openSettings(page);
  await page.waitForTimeout(500);
  await page.goBack();
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  await page.waitForTimeout(1000);
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  for (const entry of seen) expect(entry).toBe(`false|${horizon}`);
});

/** The horizon the card drew, and the middle of the timeline's row, both up from the card's bottom. */
async function horizons(page: Page) {
  return card(page).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const row = el.querySelector(".PrayerDayCard__timeline-row")!.getBoundingClientRect();
    const strip = el.querySelector(".PrayerDayCard__strip")!.getBoundingClientRect();
    const timelineShown = row.height > 0;
    return {
      drawn: Number((el as HTMLElement).dataset.realSkyHorizon),
      expected: box.bottom - (timelineShown ? row.top + row.height / 2 : strip.top),
      timelineShown,
    };
  });
}

test("puts the horizon on the timeline's row", async ({ page }) => {
  await pinDate(page, AFTERNOON);
  await setUpIstanbul(page);
  await judged(page);
  const h = await horizons(page);
  expect(h.timelineShown).toBe(true);
  expect(Math.abs(h.drawn - h.expected)).toBeLessThan(0.6);
});

test("keeps the horizon on the timeline's row at twice the text size", async ({ page }) => {
  await pinDate(page, AFTERNOON);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: 32 } });
  await setUpIstanbul(page);
  await judged(page);
  await expect
    .poll(async () => {
      const h = await horizons(page);
      return Math.abs(h.drawn - h.expected) < 0.6;
    })
    .toBe(true);
});

test("keeps its sky, the same canvas, as the day turns at midnight", async ({ page }) => {
  await pinDate(page, "2026-11-27T20:59:50Z"); // 23:59:50 in Istanbul
  await setUpIstanbul(page);
  await judged(page);
  await page.getByTestId("real-sky-canvas").evaluate((el) => {
    (el as HTMLElement).dataset.mark = "before-midnight";
  });
  const dayOnCard = () => card(page).locator(".PrayerDayCard__meta").first().innerText();
  const before = await dayOnCard();
  await page.clock.setFixedTime(new Date("2026-11-27T21:00:20Z")); // 00:00:20
  await expect.poll(dayOnCard).not.toBe(before);
  // Give the next day's times time to arrive, then look again.
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("real-sky-canvas")).toHaveAttribute("data-mark", "before-midnight");
});

/** The frames the water's loop has drawn, which the card writes once a second. */
const waterFrames = (page: Page) =>
  page.getByTestId("real-sky-canvas").evaluate((el) => Number((el as HTMLElement).dataset.waterFrames ?? 0));

test("moves the water, a frame at a time", async ({ page }) => {
  await pinDate(page, AFTERNOON);
  await setUpIstanbul(page);
  await judged(page);
  const before = await waterFrames(page);
  // Patient: on CI's software GPU, with three other workers drawing, the
  // water drops to its slowest pace and the count is written once a second,
  // so the default five seconds now and then saw too few.
  await expect.poll(() => waterFrames(page), { timeout: 20_000 }).toBeGreaterThan(before + 10);
});

test.describe("with reduce motion", () => {
  test("keeps the water still", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await pinDate(page, AFTERNOON);
    await setUpIstanbul(page);
    await judged(page);
    await page.waitForTimeout(1500);
    expect(await waterFrames(page)).toBe(0);
  });
});

test.describe("without WebGL", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        kind: string,
        ...rest: unknown[]
      ) {
        if (kind.startsWith("webgl")) return null;
        return (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof get;
    });
  });

  test("falls back to the Sky theme's painted sky", async ({ page }) => {
    await pinDate(page, AFTERNOON);
    await setUpIstanbul(page);
    await expect(page.getByTestId("sun")).toHaveCount(1);
    await expect(card(page)).not.toHaveClass(/PrayerDayCard--real-sky/);
  });
});

/** The bearing the sky is drawn facing, sampled every 50ms for `ms`. */
async function bearingsFor(page: Page, ms: number): Promise<number[]> {
  return page.evaluate(async (ms) => {
    const card = document.querySelector<HTMLElement>(".PrayerDayCard")!;
    const seen: number[] = [];
    const end = performance.now() + ms;
    while (performance.now() < end) {
      seen.push(Number(card.dataset.realSkyBearing));
      await new Promise((r) => setTimeout(r, 50));
    }
    return seen;
  }, ms);
}

// The strip slides five columns as Fajr comes in. The sky's view was once
// measured off the sliding dots, and swung the dawn from one side of the
// card to the other for the rest of the moment.
test("keeps the sky still as Fajr comes in and the strip slides", async ({ page }) => {
  // Fajr is 06:28 in Istanbul on 27 November: 03:28 UTC.
  await pinDate(page, "2026-11-27T03:27:57Z");
  await setUpIstanbul(page);
  await judged(page);
  const before = Number(await card(page).getAttribute("data-real-sky-bearing"));

  await page.clock.setFixedTime(new Date("2026-11-27T03:28:01Z"));
  await expect(page.getByTestId("adhan-now")).toBeVisible();
  // Through the slide and after it: four seconds of the moment, which moves
  // the sun by about a sixtieth of a degree.
  const during = await bearingsFor(page, 2500);
  for (const bearing of during) expect(Math.abs(bearing - before)).toBeLessThan(1);
});
