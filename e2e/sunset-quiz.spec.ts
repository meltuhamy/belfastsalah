import { test, expect, type Page } from "@playwright/test";
import { completeSetup, pinDate } from "./support/app";

// The sunset quiz (MEL-405): each way Sea's sun could set, played on the day
// card one at a time and answered yes or no, for a shortlist that can be
// quizzed again and its pick used.

const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}"));

test.beforeEach(async ({ page }) => {
  await pinDate(page, "2026-02-15T13:00:00Z");
  await completeSetup(page);
  await expect.poll(async () => (await stored(page)).theme).toBeTruthy();
  await page.goto("/settings/debug/sunset-quiz");
});

test("plays each sunset, keeps the yeses and uses the pick", async ({ page }) => {
  await expect(page.getByTestId("sunset-quiz-setup")).toBeVisible();
  await page.getByTestId("sunset-quiz-mode-one").click();
  // Two sunsets: Huge, sinking steadily or plunging.
  for (const size of ["normal", "large", "larger", "rising-setting"]) {
    await page.getByTestId(`sunset-quiz-size-${size}`).click();
  }
  for (const ease of ["smooth", "linger"]) {
    await page.getByTestId(`sunset-quiz-ease-${ease}`).click();
  }
  await expect(page.getByTestId("sunset-quiz-start")).toHaveText("Start: 2 sunsets");
  await page.getByTestId("sunset-quiz-start").click();

  await expect(page.getByTestId("sunset-quiz-progress")).toHaveText("Sunset 1 of 2");
  await expect(page.getByTestId("sunset-quiz-card").locator(".PrayerDayCard")).toBeVisible();
  // The clip starts ten seconds before the five-minute sink.
  await expect(page.getByTestId("sunset-quiz-clock")).toHaveText(/^−5:\d\d$/);
  await page.getByTestId("sunset-quiz-last-minute").click();
  await expect(page.getByTestId("sunset-quiz-clock")).toHaveText(/^−1:\d\d$/);

  const first = await page.getByTestId("sunset-quiz-label").textContent();
  await page.getByTestId("sunset-quiz-yes").click();
  await expect(page.getByTestId("sunset-quiz-progress")).toHaveText("Sunset 2 of 2");
  await page.getByTestId("sunset-quiz-no").click();

  const results = page.getByTestId("sunset-quiz-results");
  await expect(results).toContainText("Your pick");
  await expect(page.getByTestId("sunset-quiz-shortlist").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("sunset-quiz-shortlist")).toContainText(first ?? "?");

  const ease = first?.includes("plunge") ? "plunge" : "steady";
  await page.getByTestId(`sunset-quiz-use-huge-${ease}`).click();
  await expect(page.getByTestId(`sunset-quiz-use-huge-${ease}`)).toHaveText("In use");
  await expect.poll(async () => (await stored(page)).sunSink).toEqual({ seconds: 300, ease });
  await expect
    .poll(async () => (await stored(page)).sunSize)
    .toEqual({ shuruq: 3, duhr: 3, asr: 3, maghrib: 3 });
});

test("a reload carries on, and the shortlist can be quizzed again", async ({ page }) => {
  await page.getByTestId("sunset-quiz-mode-one").click();
  await page.getByTestId("sunset-quiz-start").click();
  await expect(page.getByTestId("sunset-quiz-progress")).toHaveText("Sunset 1 of 20");
  for (let i = 0; i < 3; i++) await page.getByTestId("sunset-quiz-yes").click();
  await page.getByTestId("sunset-quiz-no").click();

  await page.reload();
  await expect(page.getByTestId("sunset-quiz-progress")).toHaveText("Sunset 5 of 20");
  await page.getByTestId("sunset-quiz-finish").click();
  await expect(page.getByTestId("sunset-quiz-shortlist").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("sunset-quiz-tally")).toBeVisible();

  await page.getByTestId("sunset-quiz-again").click();
  await expect(page.getByTestId("sunset-quiz-progress")).toHaveText("Round 2 · Sunset 1 of 3");
});

test("side by side, a screen at a time on one clock, keeps the cards tapped", async ({ page }) => {
  // Every card is a WebGL sky, drawn in software on CI: nine sunsets, which
  // come as two screens, five and four, at real time.
  test.setTimeout(90_000);
  await expect(page.getByTestId("sunset-quiz-mode-grid")).toHaveAttribute("aria-pressed", "true");
  for (const size of ["large", "rising-setting"]) await page.getByTestId(`sunset-quiz-size-${size}`).click();
  await page.getByTestId("sunset-quiz-ease-linger").click();
  await page.getByTestId("sunset-quiz-start").click();
  await page.getByTestId("sunset-quiz-speed-1").click();
  await expect(page.getByTestId("sunset-quiz-progress")).toContainText("Sunsets 1–5 of 9");
  const cards = page.getByTestId("sunset-quiz-grid").locator(".PrayerDayCard");
  await expect(cards).toHaveCount(5);
  // The clip starts ten seconds before the five-minute sink.
  await page.getByTestId("sunset-quiz-replay").click();
  await expect(page.getByTestId("sunset-quiz-clock")).toHaveText(/^−5:[01]\d$/);

  const cell = page.getByTestId("sunset-quiz-cell-3");
  const kept = await cell.getAttribute("data-option");
  await cell.click();
  await expect(cell).toHaveAttribute("aria-pressed", "true");
  // A second tap drops it, a third keeps it again.
  await cell.click();
  await expect(page.getByTestId("sunset-quiz-next")).toHaveText("Next screen (0 kept)");
  await cell.click();
  await expect(page.getByTestId("sunset-quiz-next")).toHaveText("Next screen (1 kept)");
  await page.getByTestId("sunset-quiz-next").click();
  await expect(page.getByTestId("sunset-quiz-progress")).toContainText("Sunsets 6–9 of 9");
  await expect(cards).toHaveCount(4);
  await expect(page.getByTestId("sunset-quiz-next")).toHaveText("See the shortlist (0 kept)");
  await page.getByTestId("sunset-quiz-next").click();

  await expect(page.getByTestId("sunset-quiz-results")).toContainText("Your pick");
  await expect(page.getByTestId(`sunset-quiz-pick-${kept}`)).toBeVisible();
});
