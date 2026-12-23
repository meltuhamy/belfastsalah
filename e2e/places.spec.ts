import { test, expect, type Page } from "@playwright/test";
import { CalculationMethod, Coordinates, PrayerTimes } from "adhanfork";
import {
  LOCATION_ROW,
  addPlace,
  chooseHome,
  completeSetup,
  goHome,
  monthRows,
  openMonth,
  openPlaceSettings,
  savePlace,
  openPlaces,
  openSettings,
  pinDate,
  todayTimes,
} from "./support/app";

// The Places screen (MEL-429): home is Current location or one of the
// reader's places, each with its own method and Asr. Following the phone, home
// moves on launch without asking, and a toast says so when the city changes.

// Noon in Jeddah, 1 March 2026, in Ramadan.
const NOON_IN_JEDDAH = "2026-03-01T09:00:00Z";

// The Umm al-Qura calendar's published table for Jeddah, 1 March 2026.
const JEDDAH = {
  Fajr: "05:28",
  Shuruq: "06:44",
  Duhr: "12:36",
  Asr: "15:58",
  Maghrib: "18:28",
  Isha: "20:28",
};

// london-2026.json, 1 March (earlier Asr).
const LONDON = {
  Fajr: "05:06",
  Shuruq: "06:43",
  Duhr: "12:18",
  Asr: "15:04",
  Maghrib: "17:44",
  Isha: "19:10",
};

/** London by the Muslim World League's angles at the timetable's point, worked out here with adhan itself. */
function londonByMwl(): Record<string, string> {
  const times = new PrayerTimes(
    new Coordinates(51.5073, -0.12755),
    new Date(2026, 2, 1),
    CalculationMethod.MuslimWorldLeague()
  );
  const hhmm = (d: Date) =>
    d.toLocaleTimeString("en-GB", {
      timeZone: "Europe/London",
      hour: "2-digit",
      minute: "2-digit",
    });
  return {
    Fajr: hhmm(times.fajr),
    Shuruq: hhmm(times.sunrise),
    Duhr: hhmm(times.dhuhr),
    Asr: hhmm(times.asr),
    Maghrib: hhmm(times.maghrib),
    Isha: hhmm(times.isha),
  };
}

async function backToPlaces(page: Page) {
  await page
    .locator(".PlaceMethodPage ion-button[router-link='/settings/places']")
    .click();
  await expect(page.getByTestId("places-list")).toBeVisible();
}

async function backToSettings(page: Page) {
  await page.locator(".PlacesPage ion-button[router-link='/settings']").click();
  await expect(page.locator(LOCATION_ROW)).toBeVisible();
}

const radio = (page: Page, location: string) =>
  page.getByTestId(`place-row-${location}`).getByRole("radio");

/** Stored settings, changed and reloaded: a state the app would have reached by itself. */
async function storeSettings(page: Page, change: Record<string, unknown>) {
  await page.evaluate((patch) => {
    const key = "CapacitorStorage.settings";
    const settings = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...settings, ...patch }));
  }, change);
  await page.reload();
}

test.beforeEach(async ({ page }) => {
  await pinDate(page, NOON_IN_JEDDAH);
});

test("lists Current location and home, and says what home is in Settings", async ({
  page,
}) => {
  await completeSetup(page);
  await openSettings(page);
  await expect(page.locator(LOCATION_ROW)).toHaveAttribute(
    "aria-label",
    "Location and method"
  );
  await expect(page.getByTestId("home-name")).toHaveText("London, England");
  await expect(page.getByTestId("home-method")).toHaveText(
    "London Unified Prayer TimetableOfficial"
  );

  await openPlaces(page);
  await expect(radio(page, "current")).toHaveAttribute("aria-checked", "false");
  await expect(radio(page, "london")).toHaveAttribute("aria-checked", "true");
});

test("adds a place without moving home, then makes it home", async ({
  page,
}) => {
  await completeSetup(page);
  await openSettings(page);
  await openPlaces(page);
  await addPlace(page, "jedd", "saudi:74");
  await expect(page.getByTestId("place-row-saudi:74")).toContainText(
    "Umm al-Qura calendar (Saudi Arabia)Official"
  );
  await expect(radio(page, "london")).toHaveAttribute("aria-checked", "true");
  await backToSettings(page);
  await goHome(page);
  await expect.poll(() => todayTimes(page)).toEqual(LONDON);

  await openSettings(page);
  await chooseHome(page, "saudi:74", "jedd");
  await expect(page.getByTestId("home-name")).toHaveText("Jeddah, Makkah");
  await goHome(page);
  await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);
});

test("calculates a place's times with another method, for home and the month", async ({
  page,
}) => {
  await completeSetup(page);
  await openSettings(page);
  await openPlaces(page);
  await openPlaceSettings(page, "london");
  await page.getByTestId("method-mwl").click();
  await savePlace(page);
  await expect(page.getByTestId("place-row-london")).toContainText(
    "Muslim World LeagueEarlier Asr"
  );
  await backToSettings(page);
  await expect(page.getByTestId("home-method")).toHaveText(
    "Muslim World LeagueEarlier Asr"
  );

  const expected = londonByMwl();
  expect(expected.Fajr).not.toBe(LONDON.Fajr);
  await goHome(page);
  await expect.poll(() => todayTimes(page)).toEqual(expected);
  await openMonth(page);
  await expect
    .poll(async () => (await monthRows(page))[0].slice(1))
    .toEqual(Object.values(expected));
});

test("keeps each place's Asr through a change of method", async ({ page }) => {
  await completeSetup(page);
  await openSettings(page);
  await openPlaces(page);
  await addPlace(page, "jedd", "saudi:74");
  await openPlaceSettings(page, "saudi:74");
  await page.getByTestId("method-ummalqura").click();
  await page.getByTestId("asr-later").click();
  await savePlace(page);
  await expect(page.getByTestId("place-row-saudi:74")).toContainText(
    "Umm al-QuraLater Asr"
  );
  // Back to the official times, keeping Later: the printed Asr, moved.
  await openPlaceSettings(page, "saudi:74");
  await page.getByTestId("method-official").click();
  await savePlace(page);
  await expect(page.getByTestId("place-row-saudi:74")).toContainText(
    "OfficialLater Asr, adjusted"
  );
});

test("starts a place on the Asr its authority prints: Kazakhstan's later", async ({
  page,
}) => {
  await completeSetup(page);
  await openSettings(page);
  await openPlaces(page);
  await addPlace(page, "almaty", "kazakhstan:72");
  // Its own Asr: no Asr named on the row.
  await expect(page.getByTestId("place-row-kazakhstan:72")).toContainText(
    "Official"
  );
  await expect(page.getByTestId("place-row-kazakhstan:72")).not.toContainText(
    "Asr"
  );
  await openPlaceSettings(page, "kazakhstan:72");
  await expect(page.getByTestId("asr-switch")).toHaveAttribute(
    "data-value",
    "later"
  );
  await page.getByTestId("asr-earlier").click();
  await savePlace(page);
  await expect(page.getByTestId("place-row-kazakhstan:72")).toContainText(
    "OfficialEarlier Asr, adjusted"
  );
});

test("changes nothing until Save", async ({ page }) => {
  await completeSetup(page);
  await openSettings(page);
  await openPlaces(page);
  await openPlaceSettings(page, "london");
  await expect(page.getByTestId("save-place")).toHaveAttribute("disabled", "");
  await page.getByTestId("method-mwl").click();
  await page.getByTestId("asr-later").click();
  await backToPlaces(page);
  await expect(page.getByTestId("place-row-london")).toContainText(
    "London Unified Prayer TimetableOfficial"
  );
  await openPlaceSettings(page, "london");
  await expect(page.getByTestId("method-official")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await expect(page.getByTestId("asr-switch")).toHaveAttribute(
    "data-value",
    "earlier"
  );
});

test("removes a place, but never home", async ({ page }) => {
  await completeSetup(page);
  await openSettings(page);
  await openPlaces(page);
  await openPlaceSettings(page, "london");
  await expect(page.getByTestId("remove-place")).toHaveCount(0);
  await backToPlaces(page);
  await addPlace(page, "jedd", "saudi:74");
  await openPlaceSettings(page, "saudi:74");
  await page.getByTestId("remove-place").click();
  await expect(page.getByTestId("places-list")).toBeVisible();
  await expect(page.getByTestId("place-row-saudi:74")).toHaveCount(0);
});

test.describe("in Jeddah", () => {
  test.use({
    geolocation: { latitude: 21.54, longitude: 39.17 },
    permissions: ["geolocation"],
  });

  test("changing Current location's settings adds the city to the places", async ({
    page,
  }) => {
    await completeSetup(page);
    await openSettings(page);
    await openPlaces(page);
    await page.getByTestId("place-row-current").click();
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · Jeddah"
    );
    await expect(page.getByTestId("place-row-saudi:74")).toHaveCount(0);

    // Its official times, saved, change nothing: Jeddah is not added.
    await openPlaceSettings(page, "current");
    await page.getByTestId("method-mwl").click();
    await page.getByTestId("method-official").click();
    await expect(page.getByTestId("save-place")).toHaveAttribute(
      "disabled",
      ""
    );
    await backToPlaces(page);
    await expect(page.getByTestId("place-row-saudi:74")).toHaveCount(0);

    await openPlaceSettings(page, "current");
    await page.getByTestId("method-mwl").click();
    await savePlace(page);

    // Jeddah is one of the places now, straight under Current location,
    // which says it is using it; the grey dot says home is there.
    const rows = page.locator("[data-testid^=place-row-]");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toHaveAttribute(
      "data-testid",
      "place-row-saudi:74"
    );
    await expect(page.getByTestId("place-row-current")).toHaveText(
      "Current location · JeddahUsing Jeddah, below"
    );
    await expect(page.getByTestId("place-settings-current")).toHaveCount(0);
    await expect(
      page.getByTestId("place-row-saudi:74").locator(".PlacesPage__radio--here")
    ).toBeVisible();
    await expect(radio(page, "current")).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  test.describe("on launch, with home following the phone from London", () => {
    test.beforeEach(async ({ page }) => {
      await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
      await storeSettings(page, { home: "current", currentPlace: "london" });
    });

    test("moves home to Jeddah without asking, and says so", async ({
      page,
    }) => {
      await expect.poll(() => todayTimes(page)).toEqual(JEDDAH);
      await expect(page.getByText("Now using Jeddah's times")).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByText("Notifications updated")).toHaveCount(0);
      // The today card names it, with the arrow for Current location.
      await expect(page.getByTestId("day-place")).toHaveText("Jeddah");
      await expect(page.getByTestId("day-place-following")).toBeVisible();
    });
  });
});

test.describe("following the phone across Istanbul", () => {
  // Çekmeköy's own centre: Diyanet gives it its own times, a minute off Istanbul's.
  test.use({
    geolocation: { latitude: 41.04, longitude: 29.175 },
    permissions: ["geolocation"],
  });

  test("takes Çekmeköy's times quietly, and still says Istanbul", async ({
    page,
  }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "istanbul",
      location: "istanbul",
    });

    await expect(page.getByTestId("day-place")).toHaveText("Istanbul");
    await expect(page.getByTestId("day-place-following")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("CapacitorStorage.settings")!)
              .currentPlace
        )
      )
      .toBe("diyanet:9539");
    await page.waitForTimeout(1000);
    await expect(page.getByText(/Now using/)).toHaveCount(0);
    await expect(page.getByTestId("day-place")).toHaveText("Istanbul");

    // Which timetable it is on is one place only: Places.
    await openSettings(page);
    await expect(page.getByTestId("home-name")).toHaveText(
      "Current location · Istanbul"
    );
    await openPlaces(page);
    await expect(page.getByTestId("place-row-current")).toContainText(
      "Current location · Çekmeköy, Istanbul"
    );
  });
});

test.describe("following the phone to a UK city", () => {
  // Leeds has no timetable of its own: it is calculated with the Moonsighting Committee's method.
  test.use({
    geolocation: { latitude: 53.8, longitude: -1.55 },
    permissions: ["geolocation"],
  });

  test("moves from London to Leeds, calculated", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Leeds's times")).toBeVisible();
    await expect(page.getByTestId("day-place")).toHaveText("Leeds");
    // prayer-places' point for Leeds (GeoNames), as the library computes it.
    const day = new PrayerTimes(
      new Coordinates(53.796, -1.548),
      new Date(2026, 2, 1),
      CalculationMethod.MoonsightingCommittee()
    );
    const hhmm = (d: Date) =>
      d.toLocaleTimeString("en-GB", {
        timeZone: "Europe/London",
        hour: "2-digit",
        minute: "2-digit",
      });
    // Wait for the switch from London's times.
    await expect
      .poll(async () => {
        const times = await todayTimes(page);
        return [times.Fajr, times.Maghrib, times.Isha];
      })
      .toEqual([hhmm(day.fajr), hhmm(day.maghrib), hhmm(day.isha)]);

    await openSettings(page);
    await expect(page.getByTestId("home-name")).toHaveText(
      "Current location · Leeds"
    );
    // Its recommended times are the Moonsighting Committee's, listed once.
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "Moonsighting Committee"
    );
    await expect(page.getByTestId("method-official")).toContainText(
      "Calculated"
    );
    await expect(page.getByTestId("method-moonsighting")).toHaveCount(0);
  });

  test("keeps London's timetable in outer London", async ({
    page,
    context,
  }) => {
    await context.setGeolocation({ latitude: 51.3762, longitude: -0.0982 });
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });
    await page.waitForTimeout(1000);
    await expect(page.getByTestId("day-place")).toHaveText("London");
    await expect(page.getByText(/Now using/)).toHaveCount(0);
  });
});

test.describe("following the phone to Kuala Lumpur", () => {
  test.use({
    geolocation: { latitude: 3.14, longitude: 101.69 },
    permissions: ["geolocation"],
  });

  test("takes JAKIM's times for the city's zone", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(
      page.getByText("Now using Kuala Lumpur's times")
    ).toBeVisible();
    // JAKIM's published times for zone WLY01, 1 March 2026 (e-solat.gov.my).
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "06:17",
        Shuruq: "07:23",
        Duhr: "13:28",
        Asr: "16:43",
        Maghrib: "19:29",
        Isha: "20:38",
      });

    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText("JAKIM");
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Manama", () => {
  test.use({
    geolocation: { latitude: 26.2235, longitude: 50.586 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Bahrain",
  });

  test("takes the Bahrain ministry's times", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Manama's times")).toBeVisible();
    // The Ministry of Justice, Islamic Affairs and Waqf's times (MyGov app), 1 March 2026.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "04:44",
        Shuruq: "06:00",
        Duhr: "11:51",
        Asr: "15:10",
        Maghrib: "17:40",
        Isha: "18:55",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText("Bahrain");
  });
});

test.describe("following the phone to Prishtina", () => {
  test.use({
    geolocation: { latitude: 42.6727, longitude: 21.1669 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Belgrade",
  });

  test("takes the Islamic Community of Kosovo's Takvim", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Prishtinë's times")).toBeVisible();
    // The Takvim 2026 (dituriaislame.com), 1 March, Imsak as Fajr, a minute early for Prishtina (its page 6).
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "04:33",
        Shuruq: "06:03",
        Duhr: "11:50",
        Asr: "14:58",
        Maghrib: "17:32",
        Isha: "19:02",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText("Kosovo");
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Sofia", () => {
  test.use({
    geolocation: { latitude: 42.6975, longitude: 23.3242 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Sofia",
  });

  test("takes the Chief Mufti's Office of Bulgaria's times", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Sofia's times")).toBeVisible();
    // grandmufti.bg, Sofia, 1 March 2026.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:29",
        Shuruq: "06:57",
        Duhr: "12:44",
        Asr: "15:48",
        Maghrib: "18:22",
        Isha: "19:43",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText("Bulgaria");
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Sarajevo", () => {
  test.use({
    geolocation: { latitude: 43.8563, longitude: 18.4131 },
    permissions: ["geolocation"],
    timezoneId: "Europe/Sarajevo",
  });

  test("takes the Islamic Community of Bosnia and Herzegovina's vaktija", async ({
    page,
  }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Sarajevo's times")).toBeVisible();
    // The Islamic Community's vaktija (vaktija.ba), 1 March 2026.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "04:48",
        Shuruq: "06:18",
        Duhr: "12:00",
        Asr: "15:03",
        Maghrib: "17:40",
        Isha: "18:59",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "Islamic Community of Bosnia and Herzegovina"
    );
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Colombo", () => {
  test.use({
    geolocation: { latitude: 6.9355, longitude: 79.8487 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Colombo",
  });

  test("takes the All Ceylon Jamiyyathul Ulama's times", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Colombo's times")).toBeVisible();
    // ACJU's zone 01 (Colombo, Gampaha, Kalutara) table, 1 March 2026, Shafi'i Asr.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:07",
        Shuruq: "06:24",
        Duhr: "12:24",
        Asr: "15:43",
        Maghrib: "18:24",
        Isha: "19:33",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "All Ceylon Jamiyyathul Ulama"
    );
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Dhaka", () => {
  test.use({
    geolocation: { latitude: 23.7104, longitude: 90.4074 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Dhaka",
  });

  test("takes the Islamic Foundation Bangladesh's times", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Dhaka's times")).toBeVisible();
    // The Islamic Foundation Bangladesh's 2026 district table for Dhaka, 1 March.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:07",
        Shuruq: "06:20",
        Duhr: "12:14",
        Asr: "16:22",
        Maghrib: "18:05",
        Isha: "19:18",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "Islamic Foundation Bangladesh"
    );
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Tashkent", () => {
  test.use({
    geolocation: { latitude: 41.2995, longitude: 69.2401 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Tashkent",
  });

  test("takes the Muslim Board of Uzbekistan's times", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Tashkent's times")).toBeVisible();
    // The Muslim Board of Uzbekistan's 2026 table for Tashkent, 1 March.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:40",
        Shuruq: "06:53",
        Duhr: "12:41",
        Asr: "16:29",
        Maghrib: "18:16",
        Isha: "19:28",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "Muslim Board of Uzbekistan"
    );
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Gilgit", () => {
  // 203 km from Jamia Banuri's nearest place: a calculated town.
  test.use({
    geolocation: { latitude: 35.92, longitude: 74.31 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Karachi",
  });

  test("calculates with the Karachi method, Hanafi Asr, and says so", async ({
    page,
  }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Gilgit's times")).toBeVisible();
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:08",
        Shuruq: "06:33",
        Duhr: "12:15",
        Asr: "16:16",
        Maghrib: "17:57",
        Isha: "19:23",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "University of Islamic Sciences, Karachi"
    );
    await expect(page.getByTestId("method-official")).toContainText(
      "Calculated"
    );
  });
});

test.describe("following the phone to New Delhi", () => {
  test.use({
    geolocation: { latitude: 28.6139, longitude: 77.209 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Kolkata",
  });

  test("calculates mainland India with the Karachi method, Hanafi Asr, and says so", async ({
    page,
  }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using New Delhi's times")).toBeVisible();
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:28",
        Shuruq: "06:46",
        Duhr: "12:33",
        Asr: "16:42",
        Maghrib: "18:21",
        Isha: "19:39",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "University of Islamic Sciences, Karachi"
    );
    await expect(page.getByTestId("method-official")).toContainText(
      "Calculated"
    );
  });
});

test.describe("following the phone to Kozhikode", () => {
  test.use({
    geolocation: { latitude: 11.2588, longitude: 75.7804 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Kolkata",
  });

  test("uses AzanTimes Kerala's official times with Shafi'i Asr", async ({
    page,
  }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Kozhikode's times")).toBeVisible();
    // AzanTimes Kerala's 2026 table for Kozhikode, 1 March.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:24",
        Shuruq: "06:42",
        Duhr: "12:42",
        Asr: "16:02",
        Maghrib: "18:40",
        Isha: "19:49",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText(
      "AzanTimes Kerala"
    );
    await expect(page.getByTestId("method-official")).toContainText("Official");
  });
});

test.describe("following the phone to Singapore's border with Johor", () => {
  // The Woodlands waterfront: Johor Bahru is a little nearer than Singapore's
  // Woodlands, but the phone keeps Singapore's time zone.
  test.use({
    geolocation: { latitude: 1.45, longitude: 103.765 },
    permissions: ["geolocation"],
    timezoneId: "Asia/Singapore",
  });

  test("takes MUIS's times, not Malaysia's", async ({ page }) => {
    await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
    await storeSettings(page, {
      home: "current",
      currentPlace: "london",
      location: "london",
    });

    await expect(page.getByText("Now using Woodlands's times")).toBeVisible();
    // MUIS's 2026 timetable for all of Singapore (data.gov.sg), 1 March.
    await expect
      .poll(() => todayTimes(page))
      .toEqual({
        Fajr: "05:57",
        Shuruq: "07:15",
        Duhr: "13:18",
        Asr: "16:31",
        Maghrib: "19:21",
        Isha: "20:29",
      });
    await openSettings(page);
    await openPlaces(page);
    await openPlaceSettings(page, "current");
    await expect(page.getByTestId("method-official")).toContainText("MUIS");
  });
});

test("stays put on launch when home is a place, with no arrow", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 21.54, longitude: 39.17 });
  await completeSetup(page, { settings: { timeZoneNoticeSeen: "true" } });
  await page.reload();
  await expect.poll(() => todayTimes(page)).toEqual(LONDON);
  await page.waitForTimeout(1500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/Now using/)).toHaveCount(0);
  await expect(page.getByTestId("day-place")).toHaveText("London");
  await expect(page.getByTestId("day-place-following")).toHaveCount(0);
});
