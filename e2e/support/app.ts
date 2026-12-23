import { expect, type Page } from "@playwright/test";

/**
 * Shared driving of the app for the e2e specs.
 *
 * Everything here is about getting the app into a state, or reading what it is
 * showing. Assertions belong in the specs, with two exceptions: these helpers
 * wait for the screen they navigated to, because a helper that returns before
 * the app has arrived produces failures that point at the wrong line.
 */

/** The picker on setup; also a reliable "setup has loaded" marker. */
export const LOCATION_SELECT = "[data-testid=location-select]";

/** Settings' "Location and Method" row, which opens Places (MEL-429). */
export const LOCATION_ROW = "[data-testid=location-method-row]";

/** The row of six times on the home screen; the marker that it has arrived. */
export const PRAYER_STRIP = "[data-testid=prayer-strip]";

/**
 * Freezes the clock before the app boots.
 *
 * Times on screen come from a fixed timetable, so pinning the date is what
 * makes them assertable at all - otherwise every expectation would go stale
 * tomorrow. Must be called before the first goto.
 */
export async function pinDate(page: Page, iso: string) {
  await page.clock.setFixedTime(new Date(iso));
}

/** Loads the app at the setup screen. */
export async function openSetup(page: Page) {
  await page.goto("/");
  await page.waitForSelector(LOCATION_SELECT);
}

/**
 * Sets the app up, landing on the home screen: through a link that names the
 * settings (`setupFromLink`, scenarioLink.ts), not by tapping through the
 * setup screen, which setup-page.spec.ts and the specs that open it cover.
 * London, as setup starts on, with the clock prompt still to come, as after
 * setup.
 *
 * The theme is Light unless a spec asks for another. A new install's is
 * Sea, whose WebGL sky and water are drawn by the CPU in headless Chrome,
 * and only the specs about Sea should pay for that.
 */
export async function completeSetup(
  page: Page,
  options: { theme?: string; settings?: Record<string, string> } = {}
) {
  const link = new URLSearchParams({
    location: "london",
    theme: options.theme ?? "light",
    timeZoneNoticeSeen: "false",
    ...options.settings,
  });
  await page.goto(`/?${link}`);
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  // Settings from a link are written at once, but asynchronously: wait
  // until they are stored, so a spec that navigates away straight after
  // does not land on setup again.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("CapacitorStorage.settings")))
    .not.toBeNull();
}

export async function openSettings(page: Page) {
  await page.locator("ion-button[router-link='/settings']").click();
  await expect(page.locator(LOCATION_ROW)).toBeVisible();
}

/** From Settings to the Places screen. */
export async function openPlaces(page: Page) {
  await page.locator(LOCATION_ROW).click();
  await expect(page.getByTestId("places-list")).toBeVisible();
}

/** On the Places screen: adds a place by searching for it, landing back on Places. */
export async function addPlace(page: Page, search: string, location: string) {
  await page.getByTestId("add-place").click();
  await page.getByTestId("place-search").locator("input").fill(search);
  await page.getByTestId(`place-result-${location}`).click();
  await expect(page.getByTestId(`place-row-${location}`)).toBeVisible();
}

/** From Places, opens a place's method screen ("current" for Current location's). */
export async function openPlaceSettings(page: Page, location: string) {
  await page.getByTestId(`place-settings-${location}`).click();
  await expect(page.locator(".PlaceMethodPage")).toBeVisible();
}

/** From a place's method screen back to Settings. */
export async function backToSettings(page: Page) {
  await page.locator(".PlaceMethodPage ion-button[router-link='/settings/places']").click();
  await expect(page.getByTestId("places-list")).toBeVisible();
  await page.locator(".PlacesPage ion-button[router-link='/settings']").click();
  await expect(page.locator(LOCATION_ROW)).toBeVisible();
}

/** From Settings, sets a place's Asr on its method screen, and comes back. */
export async function setAsr(page: Page, location: string, asr: "Earlier" | "Later") {
  await openPlaces(page);
  await openPlaceSettings(page, location);
  await page.getByTestId(`asr-${asr.toLowerCase()}`).click();
  await expect(page.getByTestId("asr-switch")).toHaveAttribute("data-value", asr === "Later" ? "later" : "earlier");
  await savePlace(page);
  await page.locator(".PlacesPage ion-button[router-link='/settings']").click();
  await expect(page.locator(LOCATION_ROW)).toBeVisible();
}

/** On a place's method screen, saves what was chosen, which goes back to Places. */
export async function savePlace(page: Page) {
  await page.getByTestId("save-place").click();
  await expect(page.getByTestId("places-list")).toBeVisible();
}

/**
 * From Settings, makes a place home, adding it first if it is not one of the
 * places yet, and comes back to Settings. `search` is what to type for it.
 */
export async function chooseHome(page: Page, location: string, search: string) {
  await openPlaces(page);
  const row = page.getByTestId(`place-row-${location}`);
  if ((await row.count()) === 0) await addPlace(page, search, location);
  await row.getByRole("radio").click();
  await expect(row.getByRole("radio")).toHaveAttribute("aria-checked", "true");
  await page.locator(".PlacesPage ion-button[router-link='/settings']").click();
  await expect(page.locator(LOCATION_ROW)).toBeVisible();
}

export async function goHome(page: Page) {
  await page.locator("ion-button[router-link='/']").click();
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
}

/**
 * Picks an option from one of the list's selects, tapping the row well away
 * from the control.
 *
 * Tapping the row rather than the control on purpose: Ionic 8 dropped the
 * sibling-label association that used to make the whole row work, and this app
 * has shipped that regression twice. Locator.tap rather than raw coordinates
 * so it waits out any page transition instead of aiming at a stale box.
 */
export async function chooseFromSelect(
  page: Page,
  selector: string,
  option: string
) {
  const row = page.locator("ion-item").filter({ has: page.locator(selector) });
  // Coming back to a page, Ionic keeps it hidden until its transition starts,
  // and a hidden row has no box.
  await expect(row).toBeVisible();
  const box = (await row.boundingBox())!;
  await row.tap({ position: { x: box.width - 20, y: box.height / 2 } });

  const alert = page.locator("ion-alert");
  await expect(alert).toBeVisible();
  await alert.getByRole("radio", { name: option, exact: true }).click();
  await alert.getByRole("button", { name: "Choose" }).click();
  await expect(alert).toBeHidden();
}

/** Flips one of the list's toggles by its label. */
export async function toggle(page: Page, label: string) {
  await page.locator("ion-toggle").filter({ hasText: label }).click();
}

/** The day strip, as a { Fajr: "05:36", ... } map. */
export async function todayTimes(page: Page): Promise<Record<string, string>> {
  await expect(page.locator(PRAYER_STRIP)).toBeVisible();
  return page.locator(PRAYER_STRIP).evaluate((strip) => {
    const times: Record<string, string> = {};
    for (const cell of strip.querySelectorAll("[data-testid=strip-cell]")) {
      const [name, time] = cell.querySelectorAll("span");
      times[name.textContent!.trim()] = time.textContent!.trim();
    }
    return times;
  });
}

/** The prayer the strip is highlighting, e.g. "Duhr". */
export async function highlightedPrayer(page: Page): Promise<string> {
  return page
    .locator("[data-testid=strip-cell][data-next=true]")
    .locator("span")
    .first()
    .innerText();
}

/**
 * Whether the next prayer's highlight is drawn, inside the card, where its cell
 * is: asks the page what is actually painted at the cell's centre, so a cell
 * clipped by the card's rounded corners or pushed out of it does not pass on
 * its box alone. Returns the highlighted prayer's name, or null.
 */
export async function paintedHighlight(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const cell = document.querySelector(
      "[data-testid=strip-cell][data-next=true]"
    );
    const card = document.querySelector(".PrayerDayCard");
    if (cell == null || card == null) return null;
    const box = cell.getBoundingClientRect();
    const outer = card.getBoundingClientRect();
    const inside =
      box.left >= outer.left &&
      box.right <= outer.right &&
      box.top >= outer.top &&
      box.bottom <= outer.bottom;
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2
    );
    return inside && hit != null && cell.contains(hit)
      ? cell.querySelector("span")!.textContent!.trim()
      : null;
  });
}

/**
 * Opens the whole month from the Month button on the Next 7 days card, and
 * waits for its times.
 */
export async function openMonth(page: Page) {
  await page.getByTestId("month-button").click();
  await expect(page.getByTestId("month-title")).toBeVisible();
  await waitForMonthTable(page);
}

/**
 * The Next 7 days card's days, each as [day of the month, ...six times], in
 * either of its layouts.
 */
export async function nextDaysRows(
  page: Page
): Promise<Array<Array<string>>> {
  return page
    .locator("[data-testid=next-day]")
    .evaluateAll((rows) =>
      rows.map((row) => [
        row.getAttribute("data-day")!,
        ...Array.from(row.querySelectorAll("[data-testid=next-day-time]")).map(
          (cell) => cell.textContent!.trim()
        ),
      ])
    );
}

/** Waits for the Next 7 days card to hold real times. */
export async function waitForNextDays(page: Page) {
  await expect
    .poll(async () => (await nextDaysRows(page))[0]?.[1] ?? "")
    .toMatch(/^\d{1,2}:\d{2}$/);
}

/**
 * The month table's days, each as [day, ...six times]. The day is the
 * Gregorian one whatever the screen is showing, from the row's own
 * attribute: in Hijri mode the cell's big number is the Hijri day (MEL-392).
 * Separator rows are left out.
 */
export async function monthRows(page: Page): Promise<Array<Array<string>>> {
  return page.locator(".MonthPrayerTable tbody").evaluate((body) =>
    Array.from(body.querySelectorAll("tr[data-day]")).map((row) => [
      row.getAttribute("data-day")!,
      ...Array.from(row.querySelectorAll("td:not(.MonthPrayerTable__col--day)")).map(
        (cell) => cell.textContent!.trim()
      ),
    ])
  );
}

/** The month table's separator rows, in order: "Rajab 1448". */
export async function monthDividers(page: Page): Promise<Array<string>> {
  return page
    .locator("[data-testid=month-divider]")
    .evaluateAll((rows) => rows.map((row) => row.textContent!.trim()));
}

/**
 * Waits for the month table to hold real times rather than the loading
 * skeleton, which renders a fixed 30 empty rows.
 */
export async function waitForMonthTable(page: Page) {
  await expect
    .poll(async () => (await monthRows(page))[0]?.[1] ?? "")
    .toMatch(/^\d{2}:\d{2}$/);
}

/**
 * The Gregorian day numbers of any highlighted (today) rows in the month
 * table, whichever calendar its days are.
 */
export async function highlightedDays(page: Page): Promise<Array<string>> {
  return page
    .locator(".MonthPrayerTable__row--selected")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-day")!.trim())
    );
}

/**
 * Opens the link the way the phone does: as Capacitor's appUrlOpen event, to
 * the app's own listener. Through the plugin registry rather than a module
 * import, which only Vite's dev server can serve; CI runs on the built bundle.
 */
export async function openDebugLink(page: Page, url: string) {
  await page.evaluate(async (link) => {
    const app = (
      window as unknown as {
        Capacitor: {
          Plugins: {
            App: { notifyListeners: (event: string, data: object) => Promise<void> };
          };
        };
      }
    ).Capacitor.Plugins.App;
    await app.notifyListeners("appUrlOpen", { url: link });
  }, url);
}
