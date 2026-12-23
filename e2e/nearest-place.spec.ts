import { test, expect } from "@playwright/test";
import { type Page } from "@playwright/test";
import {
  LOCATION_ROW,
  LOCATION_SELECT,
  chooseFromSelect,
  completeSetup,
  goHome,
  openPlaceSettings,
  openPlaces,
  openSettings,
  pinDate,
  todayTimes,
} from "./support/app";

// Current location (MEL-429) finds the nearest place with its own times - a
// timetable, or an authority's place (prayer-places) - from the browser's
// location, and shows those times. Jeddah's are the Umm al-Qura calendar's published table for 1 March
// 2026, in Ramadan, so Isha is two hours after Maghrib.

const NOON_IN_JEDDAH = "2026-03-01T09:00:00Z";

const JEDDAH = {
  Fajr: "05:28",
  Shuruq: "06:44",
  Duhr: "12:36",
  Asr: "15:58",
  Maghrib: "18:28",
  Isha: "20:28",
};

/** From Settings, makes home Current location on the Places screen. */
async function useCurrentLocation(page: Page) {
  await openPlaces(page);
  await page.getByTestId("place-row-current").click();
}

/** From Places, back to Settings. */
async function backToSettings(page: Page) {
  await page.locator(".PlacesPage ion-button[router-link='/settings']").click();
  await expect(page.locator(LOCATION_ROW)).toBeVisible();
}

const homeName = (page: Page) => page.getByTestId("home-name");

test.beforeEach(async ({ page }) => {
  await pinDate(page, NOON_IN_JEDDAH);
});

test.describe("in Jeddah", () => {
  test.use({
    geolocation: { latitude: 21.54, longitude: 39.17 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Riyadh",
  });

  test("chooses Jeddah and shows the Umm al-Qura calendar's times", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · JeddahUmm al-Qura calendar (Saudi Arabia)Official"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Jeddah");

    await goHome(page);
    await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);
  });

  test("keeps the later Asr chosen on setup for the place it found", async ({ page }) => {
    await page.goto("/");
    await chooseFromSelect(page, LOCATION_SELECT, "Nearest to me…");
    await expect(page.locator(LOCATION_SELECT)).toHaveJSProperty("value", "saudi:74");
    await page.getByTestId("asr-later").click();
    await page.getByRole("button", { name: "Done" }).click();

    // Jeddah's own screen, and a change to the places after it, keep it.
    await openSettings(page);
    await openPlaces(page);
    await page.getByTestId("add-place").click();
    await page.getByTestId("place-search").locator("input").fill("London");
    await page.getByTestId("place-result-london").click();
    await expect(page.getByTestId("place-row-london")).toBeVisible();
    await openPlaceSettings(page, "saudi:74");
    await expect(page.getByTestId("asr-switch")).toHaveAttribute("data-value", "later");
  });

  test("keeps Jeddah after a reload", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText("Jeddah");
    await backToSettings(page);
    await goHome(page);
    await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);

    // Settings are written through a 500ms debounce: reload once Jeddah is stored.
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("saudi:74");
    await page.reload();
    await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);
  });
});

// Nigeria has no list of places: its times are calculated at the phone's own point with the method Prayer
// Times Nigeria states (the Muslim World League's 18° and 17°, Shafi'i Asr, rounded down), on 1 March 2026.
test.describe("in Abuja", () => {
  test.use({
    geolocation: { latitude: 9.0579, longitude: 7.4951 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Lagos",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · NigeriaMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Nigeria");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:33", Shuruq: "06:43", Duhr: "12:43", Asr: "16:01", Maghrib: "18:40", Isha: "19:46" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("nigeria:9.06,7.50");
  });
});

// Chabahar is about 550 km from Iran's nearest provincial capital: the Institute of Geophysics' method at the
// phone's own point, as Calculated.
test.describe("in Chabahar", () => {
  test.use({
    geolocation: { latitude: 25.29, longitude: 60.64 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Tehran",
  });

  test("calculates with Iran's method at the phone's point", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · IranInstitute of Geophysics, University of TehranCalculated"
    );
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("tehran:25.29,60.64");
  });
});

// Ethiopia has no list of places either: its times are calculated at the phone's own point with the method the
// Addis Ababa Majlis's calculator sets (the Muslim World League's 18° and 17°, Shafi'i Asr), on 1 March 2026.
test.describe("in Addis Ababa", () => {
  test.use({
    geolocation: { latitude: 9.03, longitude: 38.74 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Addis_Ababa",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · EthiopiaMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Ethiopia");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:29", Shuruq: "06:39", Duhr: "12:38", Asr: "15:57", Maghrib: "18:36", Isha: "19:42" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("ethiopia:9.03,38.74");
  });
});

// Sudan has no list of places either: its times are calculated at the phone's own point with the Sudan Islamic
// Fiqh Academy's method (18°/18°, Shafi'i Asr, rounded down, Dhuhr +3), on 1 March 2026.
test.describe("in Khartoum", () => {
  test.use({
    geolocation: { latitude: 15.5, longitude: 32.56 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Khartoum",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · SudanSudan Islamic Fiqh AcademyCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Sudan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "04:55", Shuruq: "06:07", Duhr: "12:05", Asr: "15:23", Maghrib: "17:57", Isha: "19:08" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("sudan:15.50,32.56");
  });
});

// Iraq has no list of places either: its times are calculated at the phone's own point with the Sunni Endowment
// Diwan's method (18°/17°, Shafi'i Asr, nearest minute, Sunrise -1, Dhuhr +5, Asr +3, Maghrib +3), on 1 March 2026.
test.describe("in Baghdad", () => {
  test.use({
    geolocation: { latitude: 33.32, longitude: 44.37 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Baghdad",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · IraqMuslim World League (Iraq)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Iraq");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:09", Shuruq: "06:30", Duhr: "12:20", Asr: "15:34", Maghrib: "18:02", Isha: "19:17" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("iraq:33.32,44.37");
  });
});

// Lebanon has no list of places either: its times are calculated at the phone's own point with the method that fits
// the Beirut table Dar al-Fatwa's Quran radio shows (19.5°/17.5°, Shafi'i Asr, the sun 15 hours early, Maghrib +5),
// on 1 March 2026 (that table: 04:36 06:06 11:50 15:05 17:39 18:55).
test.describe("in Beirut", () => {
  test.use({
    geolocation: { latitude: 33.89, longitude: 35.48 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Beirut",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · LebanonDar al-Fatwa (Lebanon)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Lebanon");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "04:36", Shuruq: "06:08", Duhr: "11:50", Asr: "15:05", Maghrib: "17:38", Isha: "18:53" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("lebanon:33.89,35.48");
  });
});

// Yemen's six cities each have a method fitted to the Ministry of Endowments' 2026 table; the table is not shipped,
// so they are Calculated. Its table for Aden on 1 March 2026 is within a minute of these.
test.describe("in Aden", () => {
  test.use({
    geolocation: { latitude: 12.8, longitude: 45.03 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Aden",
  });

  test("finds Aden, with its own method, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · AdenMinistry of Endowments and Guidance (Yemen)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Aden");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:11", Shuruq: "06:16", Duhr: "12:14", Asr: "15:33", Maghrib: "18:09", Isha: "19:16" });
  });
});

// Niger has no list of places: its times are calculated at the phone's own point with the method of the Bureau of
// Islamic Translations' Niamey calendar (Fajr 18°, Isha 75 minutes after sunset, Shafi'i Asr), on 1 March 2026.
test.describe("in Niamey", () => {
  test.use({
    geolocation: { latitude: 13.51, longitude: 2.11 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Niamey",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · NigerBureau of Islamic Translations, Niger (BUTIN)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Niger");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:57", Shuruq: "07:08", Duhr: "13:04", Asr: "16:25", Maghrib: "19:00", Isha: "20:15" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("niger:13.51,2.11");
  });
});

// Afghanistan has no list of places: its times are calculated at the phone's own point with the method nearest the
// ministry's permanent Kabul table (18°/18°, Hanafi Asr, Fajr +1, Dhuhr +1, Maghrib +4), on 1 March 2026.
test.describe("in Kabul", () => {
  test.use({
    geolocation: { latitude: 34.56, longitude: 69.21 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Kabul",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · AfghanistanMinistry of Guidance, Hajj and Endowments (Afghanistan)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Afghanistan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:00", Shuruq: "06:23", Duhr: "12:07", Asr: "16:08", Maghrib: "17:53", Isha: "19:13" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("afghanistan:34.56,69.21");
  });
});

// China has no list of places and no national timetable: its times are calculated at the phone's own point with the
// Muslim World League's 18°/17°, Hanafi Asr and Dhuhr +5, on 1 March 2026.
test.describe("in Beijing", () => {
  test.use({
    geolocation: { latitude: 39.9, longitude: 116.41 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Shanghai",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · ChinaMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · China");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:19", Shuruq: "06:48", Duhr: "12:32", Asr: "16:23", Maghrib: "18:06", Isha: "19:30" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("china:39.90,116.41");
  });
});

// Syria has no list of places: its times are calculated at the phone's own point with the method that fits the
// Ministry of Endowments' region tables (18°/17°, Shafi'i Asr a day and a half early, Dhuhr +1, Maghrib +2), on 1 March 2026.
test.describe("in Damascus", () => {
  test.use({
    geolocation: { latitude: 33.5138, longitude: 36.2765 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Damascus",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · SyriaMinistry of Endowments (Syria)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Syria");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:41", Shuruq: "07:03", Duhr: "12:48", Asr: "16:02", Maghrib: "18:33", Isha: "19:49" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("syria:33.51,36.28");
  });
});

// Tanzania has no list of places and no official timetable: its times are calculated at the phone's own point with
// the Muslim World League's 18°/17° and Shafi'i Asr, on 1 March 2026.
test.describe("in Dar es Salaam", () => {
  test.use({
    geolocation: { latitude: -6.7924, longitude: 39.2083 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Dar_es_Salaam",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · TanzaniaMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Tanzania");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:18", Shuruq: "06:29", Duhr: "12:35", Asr: "15:38", Maghrib: "18:42", Isha: "19:48" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("tanzania:-6.79,39.21");
  });
});

// Mali has no list of places and no official timetable: its times are calculated at the phone's own point with the
// Muslim World League's 18°/17° and Shafi'i Asr, on 1 March 2026.
test.describe("in Bamako", () => {
  test.use({
    geolocation: { latitude: 12.6392, longitude: -8.0029 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Bamako",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · MaliMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Mali");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:37", Shuruq: "06:48", Duhr: "12:44", Asr: "16:05", Maghrib: "18:41", Isha: "19:48" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("mali:12.64,-8.00");
  });
});

// Senegal has no list of places: its times are calculated at the phone's own point with the method that fits CERFI's
// tables (Fajr 77 minutes before sunrise, Isha 60 after Maghrib, Shafi'i Asr, all 1.3 minutes later), on 1 March 2026.
test.describe("in Dakar", () => {
  test.use({
    geolocation: { latitude: 14.6928, longitude: -17.4467 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Dakar",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · SenegalCentre for Islamic Studies, Research and Training (CERFI)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Senegal");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:11", Shuruq: "07:27", Duhr: "13:23", Asr: "16:45", Maghrib: "19:19", Isha: "20:19" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("senegal:14.69,-17.45");
  });
});

// Russia has no list of places: Tatarstan's times use DUM RT's method and the rest of Russia DUM RF's, both at the
// phone's own point, on 1 March 2026.
test.describe("in Kazan", () => {
  test.use({
    geolocation: { latitude: 55.7887, longitude: 49.1221 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Moscow",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · TatarstanSpiritual Administration of Muslims of the Republic of Tatarstan (DUM RT)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Tatarstan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "04:33", Shuruq: "06:36", Duhr: "11:56", Asr: "15:21", Maghrib: "17:18", Isha: "19:00" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("tatarstan:55.79,49.12");
  });
});

test.describe("in Makhachkala", () => {
  test.use({
    geolocation: { latitude: 42.9831, longitude: 47.5047 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Moscow",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · DagestanMuftiate of the Republic of DagestanCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Dagestan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "04:55", Shuruq: "06:24", Duhr: "12:07", Asr: "15:09", Maghrib: "17:43", Isha: "18:57" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("dagestan:42.98,47.50");
  });
});

test.describe("in Moscow", () => {
  test.use({
    geolocation: { latitude: 55.7558, longitude: 37.6173 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Moscow",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · RussiaSpiritual Administration of Muslims of the Russian Federation (DUM RF)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Russia");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:18", Shuruq: "07:16", Duhr: "12:47", Asr: "15:23", Maghrib: "18:09", Isha: "19:45" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("russia:55.76,37.62");
  });
});

// Somalia, Burkina Faso and Côte d'Ivoire have no official timetable: the Muslim World League's 18°/17° at the phone's point, on 1 March 2026.
test.describe("in Mogadishu", () => {
  test.use({
    geolocation: { latitude: 2.0469, longitude: 45.3182 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Mogadishu",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · SomaliaMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Somalia");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:00", Shuruq: "06:09", Duhr: "12:11", Asr: "15:26", Maghrib: "18:13", Isha: "19:19" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("somalia:2.05,45.32");
  });
});

// Burkina Faso: the Muslim World League's 18°/17° at the phone's point, on 1 March 2026.
test.describe("in Ouagadougou", () => {
  test.use({
    geolocation: { latitude: 12.3714, longitude: -1.5197 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Ouagadougou",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · Burkina FasoMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Burkina Faso");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:11", Shuruq: "06:22", Duhr: "12:18", Asr: "15:39", Maghrib: "18:15", Isha: "19:22" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("burkinafaso:12.37,-1.52");
  });
});

// Côte d'Ivoire: the Muslim World League's 18°/17° at the phone's point, on 1 March 2026.
test.describe("in Abidjan", () => {
  test.use({
    geolocation: { latitude: 5.3364, longitude: -4.0267 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Abidjan",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · Côte d'IvoireMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Côte d'Ivoire");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:18", Shuruq: "06:28", Duhr: "12:28", Asr: "15:46", Maghrib: "18:29", Isha: "19:34" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("cotedivoire:5.34,-4.03");
  });
});

// Guinea: the method fitted to its religious affairs office's 2026 Conakry Ramadan table, which prints Fajr 06:00,
// sunrise 07:09, iftar 19:09 and Isha 20:15 on 1 March 2026 (its Dhuhr and Asr are congregation times).
test.describe("in Conakry", () => {
  test.use({
    geolocation: { latitude: 9.537, longitude: -13.6773 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Conakry",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · GuineaSecretariat General for Religious Affairs (SGAR)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Guinea");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:00", Shuruq: "07:09", Duhr: "13:08", Asr: "16:27", Maghrib: "19:09", Isha: "20:15" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("guinea:9.54,-13.68");
  });
});

// Libya: a method fitted to the Awqaf's 122 city tables, at the phone's point. Tripoli's table prints 06:11, 07:35,
// 13:23, 16:35, 19:08 and 20:27 on 1 March 2026.
test.describe("in Tripoli", () => {
  test.use({
    geolocation: { latitude: 32.8872, longitude: 13.1913 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Tripoli",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · LibyaGeneral Authority of Awqaf and Islamic AffairsCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Libya");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:11", Shuruq: "07:35", Duhr: "13:23", Asr: "16:35", Maghrib: "19:08", Isha: "20:28" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("libya:32.89,13.19");
  });
});

// Benghazi's table moved Fajr to the true dawn (15°); it prints exactly these times on 1 March 2026.
test.describe("in Benghazi", () => {
  test.use({
    geolocation: { latitude: 32.1167, longitude: 20.0667 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Tripoli",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · LibyaGeneral Authority of Awqaf and Islamic AffairsCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Libya");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:00", Shuruq: "07:07", Duhr: "12:56", Asr: "16:08", Maghrib: "18:41", Isha: "20:00" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("libya:32.12,20.07");
  });
});

// Azerbaijan: the Caucasus Muslims Board's method fitted to Baku's tables (05:54, 07:14, 12:53, 16:49, 18:47 and
// 19:47 on 1 March 2026), at the phone's point; the later (Hanafi) Asr.
test.describe("in Baku", () => {
  test.use({
    geolocation: { latitude: 40.3777, longitude: 49.892 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Baku",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · AzerbaijanCaucasus Muslims BoardCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Azerbaijan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:55", Shuruq: "07:14", Duhr: "12:53", Asr: "16:48", Maghrib: "18:46", Isha: "19:46" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("azerbaijan:40.38,49.89");
  });
});

// Tajikistan: the Muslim World League's 18°/17° with the later (Hanafi) Asr at the phone's point, on 1 March 2026.
test.describe("in Dushanbe", () => {
  test.use({
    geolocation: { latitude: 38.5598, longitude: 68.787 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Dushanbe",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · TajikistanMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Tajikistan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:29", Shuruq: "06:57", Duhr: "12:37", Asr: "16:35", Maghrib: "18:18", Isha: "19:41" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("tajikistan:38.56,68.79");
  });
});

// Kyrgyzstan: the method fitted to the muftiate's Bishkek table (06:04, 07:38, 13:14, 17:06, 18:56 and 20:13 on 1 March
// 2026), at the phone's point; the later (Hanafi) Asr.
test.describe("in Bishkek", () => {
  test.use({
    geolocation: { latitude: 42.8746, longitude: 74.5698 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Bishkek",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · KyrgyzstanSpiritual Administration of Muslims of KyrgyzstanCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Kyrgyzstan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:04", Shuruq: "07:38", Duhr: "13:14", Asr: "17:07", Maghrib: "18:57", Isha: "20:14" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("kyrgyzstan:42.87,74.57");
  });
});

// The Philippines: no published timetable; the Muslim World League's 18°/17°, Shafi'i Asr, at the phone's point.
test.describe("in Manila", () => {
  test.use({
    geolocation: { latitude: 14.5995, longitude: 120.9842 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Manila",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · PhilippinesMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Philippines");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:02", Shuruq: "06:13", Duhr: "12:08", Asr: "15:30", Maghrib: "18:04", Isha: "19:11" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("philippines:14.60,120.98");
  });
});

// Turkmenistan: no published timetable; the Muslim World League's 18°/17° with the later (Hanafi) Asr.
test.describe("in Ashgabat", () => {
  test.use({
    geolocation: { latitude: 37.9601, longitude: 58.3261 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Ashgabat",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · TurkmenistanMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Turkmenistan");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:11", Shuruq: "07:39", Duhr: "13:19", Asr: "17:18", Maghrib: "19:00", Isha: "20:22" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("turkmenistan:37.96,58.33");
  });
});

// Mauritania: no published timetable; the Muslim World League's 18°/17°, Shafi'i Asr, at the phone's point.
test.describe("in Nouakchott", () => {
  test.use({
    geolocation: { latitude: 18.0735, longitude: -15.9582 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Nouakchott",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · MauritaniaMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Mauritania");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:10", Shuruq: "07:23", Duhr: "13:16", Asr: "16:38", Maghrib: "19:10", Isha: "20:18" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("mauritania:18.07,-15.96");
  });
});

// France: no shared national timetable; the Muslim World League's 18°/17° at the phone's point.
test.describe("in Paris", () => {
  test.use({
    geolocation: { latitude: 48.8566, longitude: 2.3522 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Paris",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · FranceMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · France");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:48", Shuruq: "07:33", Duhr: "13:03", Asr: "15:59", Maghrib: "18:34", Isha: "20:13" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("france:48.86,2.35");
  });
});

// Italy: no shared timetable; the Muslim World League's 18°/17°, as UCOII gives it, at the phone's point.
test.describe("in Rome", () => {
  test.use({
    geolocation: { latitude: 41.9028, longitude: 12.4964 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Rome",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · ItalyMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Italy");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:13", Shuruq: "06:45", Duhr: "12:22", Asr: "15:29", Maghrib: "18:00", Isha: "19:27" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("italy:41.90,12.50");
  });
});

// Everywhere no authority covers yet: the Muslim World League's 18°/17° at the phone's point, under the country's name.
test.describe("in Nairobi", () => {
  test.use({
    geolocation: { latitude: -1.2921, longitude: 36.8219 },
    permissions: ["geolocation"],
    timezoneId: "Africa/Nairobi",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · KenyaMuslim World LeagueCalculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Kenya");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:32", Shuruq: "06:41", Duhr: "12:45", Asr: "15:56", Maghrib: "18:49", Isha: "19:54" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("world-ke:-1.29,36.82");
  });
});

// Lyon: a method fitted to the shared calendar of the Rhône imams' theological council (CTIR).
test.describe("in Lyon", () => {
  test.use({
    geolocation: { latitude: 45.764, longitude: 4.8357 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Paris",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · LyonRhône imams' theological council (CTIR)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Lyon");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:01", Shuruq: "07:19", Duhr: "12:58", Asr: "15:55", Maghrib: "18:30", Isha: "19:41" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("lyon:45.76,4.84");
  });
});

// Germany: the mosque associations' shared calendar, published per city; Berlin's table from 22 Dec 2026.
test.describe("in Berlin", () => {
  test.use({
    geolocation: { latitude: 52.52, longitude: 13.405 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Berlin",
  });

  test("shows the shared calendar's published times, as Official", async ({ page }) => {
    await pinDate(page, "2027-01-15T11:00:00Z");
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · BerlinGerman mosque associations’ shared calendar (DITIB, IGMG and others)Official"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Berlin");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:07", Shuruq: "08:03", Duhr: "12:21", Asr: "14:06", Maghrib: "16:28", Isha: "18:11" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("germany:11002");
  });
});

// Cyprus: Diyanet's district tables, published from 23 Dec 2026; Lefkoşa's (Nicosia's) here.
test.describe("in Nicosia", () => {
  test.use({
    geolocation: { latitude: 35.1728, longitude: 33.354 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Nicosia",
  });

  test("shows Diyanet's published times, as Official", async ({ page }) => {
    await pinDate(page, "2027-01-15T10:00:00Z");
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · Lefkoşa (Nicosia)Diyanet İşleri Başkanlığı (Turkey)Official"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Lefkoşa (Nicosia)");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "05:25", Shuruq: "06:47", Duhr: "12:00", Asr: "14:41", Maghrib: "17:03", Isha: "18:21" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("cyprus:146268");
  });
});

// Belgium: the Executive of the Muslims of Belgium's 2026 booklet, one table for Brussels, Antwerp and Charleroi.
test.describe("in Brussels", () => {
  test.use({
    geolocation: { latitude: 50.8467, longitude: 4.3525 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Brussels",
  });

  test("shows the EMB's published times, as Official", async ({ page }) => {
    await pinDate(page, "2026-12-23T10:00:00Z");
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · BrusselsExecutive of the Muslims of Belgium (EMB)Official"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Brussels");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:41", Shuruq: "08:41", Duhr: "12:42", Asr: "14:25", Maghrib: "16:42", Isha: "18:42" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("belgium:2800866");
  });
});

// Palestine: no published timetable; the Jordanian ministry's method at the phone's point, Gaza's horizon at sea level.
test.describe("in Gaza", () => {
  test.use({
    geolocation: { latitude: 31.5017, longitude: 34.4668 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Gaza",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · PalestineMinistry of Awqaf and Islamic Affairs (Jordan)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Palestine");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "04:49", Shuruq: "06:07", Duhr: "11:54", Asr: "15:12", Maghrib: "17:44", Isha: "19:01" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("palestine:31.50,34.47");
  });
});

// United States: no shared national timetable; ISNA's 15°/15° at the phone's point, Dhuhr +1 minute, Shafi'i Asr.
test.describe("in Washington", () => {
  test.use({
    geolocation: { latitude: 38.9072, longitude: -77.0369 },
    permissions: ["geolocation"],
    timezoneId: "America/New_York",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await pinDate(page, "2026-12-22T17:00:00Z");
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · United StatesIslamic Society of North America (ISNA)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · United States");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "06:04", Shuruq: "07:24", Duhr: "12:08", Asr: "14:32", Maghrib: "16:50", Isha: "18:10" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("unitedstates:38.91,-77.04");
  });
});

// Israel's clock: calculated as Palestine (the Islamic Council for Fatwa's Jerusalem times are Jordan's method).
test.describe("in Nazareth", () => {
  test.use({
    geolocation: { latitude: 32.6996, longitude: 35.3035 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Jerusalem",
  });

  test("calculates the times at the phone's point, as Calculated", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · PalestineMinistry of Awqaf and Islamic Affairs (Jordan)Calculated"
    );
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Palestine");

    await goHome(page);
    await expect
      .poll(() => todayTimes(page))
      .toEqual({ Fajr: "04:45", Shuruq: "06:01", Duhr: "11:51", Asr: "15:08", Maghrib: "17:41", Isha: "18:58" });
    await expect
      .poll(() =>
        page.evaluate(() => JSON.parse(localStorage.getItem("CapacitorStorage.settings") ?? "{}").location)
      )
      .toBe("palestine:32.70,35.30");
  });
});

test.describe("in London", () => {
  test.use({ geolocation: { latitude: 51.52, longitude: -0.1 }, permissions: ["geolocation"] });

  test("finds London's timetable, which is no authority's place", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · London");
  });
});

test.describe("in Reykjavik", () => {
  test.use({ geolocation: { latitude: 64.15, longitude: -21.94 }, permissions: ["geolocation"] });

  test("says how far the nearest supported place is, and keeps London", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);

    const alert = page.locator("ion-alert");
    await expect(alert).toContainText("No supported place nearby");
    await expect(alert).toContainText(/km away/);
    await alert.getByRole("button", { name: "OK" }).click();
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("London, England");
  });
});

test.describe("with location turned off", () => {
  test.use({ permissions: [] });

  test("says so, and keeps the place chosen", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await useCurrentLocation(page);

    const alert = page.locator("ion-alert");
    await expect(alert).toContainText("Location is off");
    await alert.getByRole("button", { name: "OK" }).click();
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("London, England");
  });
});

test.describe("pretending, from the debug menu's Places screen", () => {
  // The phone is in Reykjavik, with no place near; the debug menu says Almaty.
  test.use({ geolocation: { latitude: 64.15, longitude: -21.94 }, permissions: ["geolocation"] });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("CapacitorStorage.debugMode", "on");
    });
  });

  test("Current location finds the pretend location's place, until the real one is back", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await page.getByTestId("debug-places-row").click();
    await page.getByTestId("fake-location-almaty").click();
    await expect(page.getByTestId("fake-location-state")).toContainText("uses Almaty");
    await expect(page.getByTestId("fake-location-state")).toContainText("Finds Almaty (KZ)");

    await page.goBack();
    await expect(page.getByTestId("debug-places-row")).toContainText("Pretending to be at Almaty");
    await useCurrentLocation(page);
    await expect(page.getByTestId("place-row-current")).toContainText("Spiritual Administration of Muslims of Kazakhstan");
    await backToSettings(page);
    await expect(homeName(page)).toHaveText("Current location · Almaty");

    // Back to the real location: Reykjavik, which has no place nearby.
    await page.getByTestId("debug-places-row").click();
    await page.getByTestId("fake-location-clear").click();
    await expect(page.getByTestId("fake-location-state")).toContainText("uses the phone's location");
    await page.goBack();
    // Tapping Current location while it is chosen looks nothing up, so
    // choose another place first.
    await openPlaces(page);
    await page.getByTestId("place-row-london").getByRole("radio").click();
    await page.getByTestId("place-row-current").getByRole("radio").click();
    await expect(page.locator("ion-alert")).toContainText("No supported place nearby");
  });

  test("chooses any place from the search", async ({ page }) => {
    await completeSetup(page);
    await openSettings(page);
    await page.getByTestId("debug-places-row").click();
    await page.getByTestId("debug-places-search").locator("input").fill("jeddah");
    await page.getByTestId("debug-place-saudi:74").click();
    await page.goBack();
    await expect(homeName(page)).toHaveText("Jeddah, Makkah");
  });
});
