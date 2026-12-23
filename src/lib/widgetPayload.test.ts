import { buildWidgetPayload, WIDGET_PAYLOAD_VERSION } from "./widgetPayload";
import { noticeAt } from "./announcements";
import { AsrMethod, PrayerLocation } from "./PrayerTimes";
import { AppSettings, getDefaultSettings } from "./settings";
import {
  UK_TIME_ZONE,
  formatDateInZone,
  formatTimeInZone,
  getDeviceTimeZone,
  zonesAgree,
} from "./timeZone";

// The payload is where all the widget's thinking happens - the native side
// only binds fields to views - so this is where the widget is actually tested.
//
// Expectations come from src/prayer_data rather than from the running app, and
// the dates are in winter, when the UK is on GMT and the times on screen are
// the timetable's own strings.

function settingsWith(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    ...getDefaultSettings(),
    location: PrayerLocation.London,
    ...overrides,
  };
}

// london-2026.json, 15 February.
const LONDON_15_FEB = ["05:35", "07:12", "12:20", "14:46", "17:19", "18:49"];
const MORNING = new Date("2026-02-15T10:00:00Z");

describe("buildWidgetPayload", () => {
  it("Should produce nothing before a location has been chosen", async () => {
    expect(await buildWidgetPayload(null, MORNING)).toBeNull();
    expect(
      await buildWidgetPayload(settingsWith({ location: null }), MORNING)
    ).toBeNull();
  });

  it("Should carry today's six times, as printed on the timetable", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING))!;

    expect(payload.version).toEqual(WIDGET_PAYLOAD_VERSION);
    expect(payload.locationLabel).toEqual("London");
    expect(payload.days[0].dateLabel).toEqual("Sun 15 Feb");
    expect(payload.days[0].prayers.map((p) => p.time)).toEqual(LONDON_15_FEB);
    expect(payload.days[0].prayers.map((p) => p.name)).toEqual([
      "Fajr",
      "Shuruq",
      "Duhr",
      "Asr",
      "Maghrib",
      "Isha",
    ]);
  });

  it("Should carry the sun size only when it is not the usual one (MEL-405)", async () => {
    const normal = { shuruq: 1, duhr: 1, asr: 1, maghrib: 1 };
    const usual = (await buildWidgetPayload(settingsWith({ sunSize: normal }), MORNING))!;
    expect("sunSize" in usual).toBe(false);

    // The default, Huge at the horizon, is carried.
    const byDefault = (await buildWidgetPayload(settingsWith(), MORNING))!;
    expect(byDefault.sunSize).toEqual({ shuruq: 3, duhr: 2, asr: 2, maghrib: 3 });

    const sunSize = { shuruq: 2.5, duhr: 1, asr: 1.4, maghrib: 2.5 };
    const larger = (await buildWidgetPayload(settingsWith({ sunSize }), MORNING))!;
    expect(larger.sunSize).toEqual(sunSize);
  });

  it("Should carry the sun's sink only when it is on (MEL-405)", async () => {
    // Missing reads as the card's default: five minutes, plunging.
    const byDefault = (await buildWidgetPayload(settingsWith(), MORNING))!;
    expect(byDefault.sunSink).toEqual({ seconds: 300, ease: "plunge" });

    const sunSink = { seconds: 60, ease: "linger" } as const;
    const set = (await buildWidgetPayload(settingsWith({ sunSink }), MORNING))!;
    expect(set.sunSink).toEqual(sunSink);

    const off = (await buildWidgetPayload(
      settingsWith({ sunSink: { seconds: 0, ease: "smooth" } }),
      MORNING
    ))!;
    expect("sunSink" in off).toBe(false);
  });

  it("Should carry the sky the theme asks for, and where it is seen from", async () => {
    // Sea is a new install's default: the widgets draw the real atmosphere.
    const sea = (await buildWidgetPayload(settingsWith(), MORNING))!;
    expect(sea.skyStyle).toEqual("sea");
    expect(sea.place).toEqual({ lat: 51.5073, lon: -0.12755 });

    const sky = (await buildWidgetPayload(
      settingsWith({ theme: "sky" }),
      MORNING
    ))!;
    expect(sky.skyStyle).toEqual("sky");

    // A theme that is not Sea keeps the painted sky, whichever it is.
    for (const theme of ["light", "dark", "system"] as const) {
      expect(
        (await buildWidgetPayload(settingsWith({ theme }), MORNING))!.skyStyle
      ).toEqual("sky");
    }

    const istanbul = (await buildWidgetPayload(
      settingsWith({ location: PrayerLocation.Istanbul }),
      MORNING
    ))!;
    expect(istanbul.place).toEqual({ lat: 41.014, lon: 28.972 });
  });

  it("Should name home as the today card does, the city while following the phone round it", async () => {
    // Çekmeköy, one of Istanbul's districts (MEL-429).
    const cekmekoy = "diyanet:9539" as PrayerLocation;
    const following = (await buildWidgetPayload(
      settingsWith({ location: cekmekoy, home: "current", currentPlace: cekmekoy }),
      MORNING
    ))!;
    expect(following.locationLabel).toEqual("Istanbul");
    const fixed = (await buildWidgetPayload(settingsWith({ location: cekmekoy }), MORNING))!;
    expect(fixed.locationLabel).toEqual("Çekmeköy");
  });

  it("Should follow the location", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith({ location: PrayerLocation.Belfast }),
      MORNING
    ))!;
    expect(payload.locationLabel).toEqual("Belfast");
    // belfast-2019.json, 15 February.
    expect(payload.days[0].prayers.map((p) => p.time)).toEqual([
      "06:01",
      "07:43",
      "12:39",
      "15:00",
      "17:33",
      "19:10",
    ]);
  });

  it("Should follow the Asr method", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith({ asrMethod: AsrMethod.Later }),
      MORNING
    ))!;
    expect(payload.days[0].prayers[3]).toEqual({ name: "Asr", time: "15:26" });
  });

  it("Should follow the clock the user reads times in", async () => {
    // The whole reason display strings are built here rather than natively:
    // the setting is applied once, by the same function the app screens use.
    const onDeviceClock = (await buildWidgetPayload(
      settingsWith({ showTimesInDeviceZone: true }),
      MORNING
    ))!;
    const onTimetableClock = (await buildWidgetPayload(
      settingsWith({ showTimesInDeviceZone: false }),
      MORNING
    ))!;

    expect(onTimetableClock.days[0].prayers.map((p) => p.time)).toEqual(
      LONDON_15_FEB
    );

    // Compared by offset rather than by zone name, because the suite runs
    // under five zones and in February UTC shows the same clock as London -
    // a name comparison here would call that a difference and fail.
    const shown = onDeviceClock.days[0].prayers.map((p) => p.time);
    if (zonesAgree(UK_TIME_ZONE, getDeviceTimeZone(), MORNING)) {
      expect(shown).toEqual(LONDON_15_FEB);
    } else {
      expect(shown).not.toEqual(LONDON_15_FEB);
    }
    // Either way the instants are identical - only the rendering differs.
    expect(onDeviceClock.upcoming[0].at).toEqual(
      onTimetableClock.upcoming[0].at
    );
  });

  it("Should write the widget's times in the chosen format", async () => {
    const twelveHour = (await buildWidgetPayload(
      settingsWith({ timeFormat: "12" }),
      MORNING
    ))!;

    expect(twelveHour.days[0].prayers.map((p) => p.time)).toEqual([
      "5:35",
      "7:12",
      "12:20",
      "2:46",
      "5:19",
      "6:49",
    ]);
    expect(twelveHour.upcoming[0].time).toEqual("12:20");

    // System follows the device, so the same settings can render either way.
    const systemOn24 = (await buildWidgetPayload(
      settingsWith({ timeFormat: "system" }),
      MORNING,
      31,
      true
    ))!;
    const systemOn12 = (await buildWidgetPayload(
      settingsWith({ timeFormat: "system" }),
      MORNING,
      31,
      false
    ))!;
    expect(systemOn24.days[0].prayers[0].time).toEqual("05:35");
    expect(systemOn12.days[0].prayers[0].time).toEqual("5:35");
  });
});

describe("the days", () => {
  // The widget shows the day of the prayer it counts down to, so the payload
  // has to carry days beyond today - otherwise a widget left alone shows the
  // day the app was last opened on, date and all.

  it("Should carry each day's own date and times", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING, 7))!;

    expect(payload.days[1].dateLabel).toEqual("Mon 16 Feb");
    // london-2026.json, 16 February.
    expect(payload.days[1].prayers.map((p) => p.time)).toEqual([
      "05:33",
      "07:10",
      "12:20",
      "14:47",
      "17:21",
      "18:51",
    ]);
    expect(payload.days.length).toBeGreaterThanOrEqual(7);
  });

  it("Should point each upcoming prayer at its own day", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING, 7))!;

    for (const u of payload.upcoming) {
      const day = payload.days[u.day];
      expect(day.prayers.find((p) => p.name === u.name)!.time).toEqual(u.time);
    }
    // 10:00, so today's Duhr is next. Fajr points at the night's display row,
    // not at its own calendar day: see the cases below.
    expect(payload.upcoming[0].day).toEqual(0);
  });

  it("Should keep the evening's calendar days before the display rows", async () => {
    const lateEvening = new Date("2026-02-15T20:00:00Z");
    const payload = (await buildWidgetPayload(settingsWith(), lateEvening))!;

    // Today is still carried by the calendar days, even though nothing ahead
    // belongs to it; the row the Fajr points at is today's date again.
    expect(payload.days[0].dateLabel).toEqual("Sun 15 Feb");
    expect(payload.days[1].dateLabel).toEqual("Mon 16 Feb");
    expect(payload.upcoming[0].day).toBeGreaterThanOrEqual(2);
  });

  it("Should not carry days past the horizon", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING, 7))!;
    const last = payload.upcoming[payload.upcoming.length - 1];
    const calendarDays =
      payload.days.length -
      payload.upcoming.filter((u) => u.name === "Fajr").length;
    // The last prayer of the horizon is on a calendar day, not on a night row.
    expect(last.day).toBeLessThan(calendarDays);
    expect(
      payload.upcoming
        .filter((u) => u.name === "Fajr")
        .every((u) => u.day >= calendarDays)
    ).toBe(true);
  });
});

describe("between Isha and Fajr", () => {
  // The app's strip holds the evening's Shuruq to Isha and puts the coming
  // Fajr last, highlighted (src/lib/prayerStrip.ts). The widget reads the row
  // `upcoming[0].day` points at, so this is what it has to be given.

  const rowFor = (
    payload: Awaited<ReturnType<typeof buildWidgetPayload>>,
    at: number
  ) => {
    const next = payload!.upcoming.find((u) => u.at > at)!;
    return { next, row: payload!.days[next.day] };
  };

  it("Should show the evening's five passed times with Fajr last, before midnight", async () => {
    const at = Date.parse("2026-02-15T20:00:00Z");
    const { next, row } = rowFor(
      await buildWidgetPayload(settingsWith(), new Date(at)),
      at
    );

    expect(next.name).toEqual("Fajr");
    expect(row.dateLabel).toEqual("Sun 15 Feb");
    // The day card's date overnight is the reader's own: it turns over at
    // their midnight, and the widget is told when and to what.
    expect(row.dateAfter).toEqual({
      at: Date.parse("2026-02-16T00:00:00Z"),
      label: "Mon 16 Feb",
    });
    expect(row.prayers.map((p) => p.name)).toEqual([
      "Shuruq",
      "Duhr",
      "Asr",
      "Maghrib",
      "Isha",
      "Fajr",
    ]);
    expect(row.prayers.map((p) => p.time)).toEqual([
      "07:12",
      "12:20",
      "14:46",
      "17:19",
      "18:49",
      "05:33",
    ]);
    // london-2026.json, 16 February: the Fajr on the end comes from tomorrow.
    expect(row.prayers[5].time).toEqual(next.time);
  });

  it("Should use yesterday's evening after midnight, still with Fajr last", async () => {
    const at = Date.parse("2026-02-16T02:00:00Z");
    const { next, row } = rowFor(
      await buildWidgetPayload(settingsWith(), new Date(at)),
      at
    );

    expect(next.name).toEqual("Fajr");
    expect(row.dateAfter?.label).toEqual("Mon 16 Feb");
    expect(row.dateAfter!.at).toBeLessThanOrEqual(at);
    expect(row.prayers.map((p) => p.time)).toEqual([
      "07:12",
      "12:20",
      "14:46",
      "17:19",
      "18:49",
      "05:33",
    ]);
  });

  it("Should turn the night's date over at the reader's own midnight", async () => {
    // On the device's clock, under whichever zone the suite runs in
    // (test:zones): where that zone's midnight falls between Isha and Fajr,
    // the date turns over exactly then, to the date Fajr falls on there.
    const zone = getDeviceTimeZone();
    const settings = settingsWith({ showTimesInDeviceZone: true });
    const payload = (await buildWidgetPayload(settings, MORNING))!;
    const nights = payload.upcoming.filter((u) => u.name === "Fajr");
    expect(nights.length).toBeGreaterThan(80);

    for (const fajr of nights) {
      const row = payload.days[fajr.day];
      if (row.dateAfter === undefined) {
        expect(formatDateInZone(new Date(fajr.at), zone)).toEqual(
          row.dateLabel
        );
        continue;
      }
      expect(formatTimeInZone(new Date(row.dateAfter.at), zone)).toEqual(
        "00:00"
      );
      expect(row.dateAfter.at).toBeLessThanOrEqual(fajr.at);
      expect(row.dateAfter.label).toEqual(
        formatDateInZone(new Date(fajr.at), zone)
      );
      expect(row.dateAfter.label).not.toEqual(row.dateLabel);
    }
  });

  it("Should leave the calendar days with one date each", async () => {
    const at = Date.parse("2026-02-15T20:00:00Z");
    const payload = (await buildWidgetPayload(settingsWith(), new Date(at)))!;
    const next = payload.upcoming.find((u) => u.at > at)!;

    expect(
      payload.days.slice(0, next.day).every((d) => d.dateAfter === undefined)
    ).toBe(true);
  });

  it("Should go back to the new day at Fajr", async () => {
    const at = Date.parse("2026-02-16T05:33:00Z");
    const { next, row } = rowFor(
      await buildWidgetPayload(settingsWith(), new Date(at)),
      at
    );

    // The instant itself counts as passed, as the native nextAfter does.
    expect(next.name).toEqual("Shuruq");
    expect(row.dateLabel).toEqual("Mon 16 Feb");
    expect(row.prayers.map((p) => p.name)).toEqual([
      "Fajr",
      "Shuruq",
      "Duhr",
      "Asr",
      "Maghrib",
      "Isha",
    ]);
    expect(row.prayers.map((p) => p.time)).toEqual([
      "05:33",
      "07:10",
      "12:20",
      "14:47",
      "17:21",
      "18:51",
    ]);
  });

  it("Should leave the daytime strip unchanged", async () => {
    const { next, row } = rowFor(
      await buildWidgetPayload(settingsWith(), MORNING),
      MORNING.getTime()
    );

    expect(next.name).toEqual("Duhr");
    expect(row.dateLabel).toEqual("Sun 15 Feb");
    expect(row.prayers.map((p) => p.time)).toEqual(LONDON_15_FEB);
  });
});

describe("the upcoming list", () => {
  it("Should start with the next prayer and run in order", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING))!;

    // 10:00, so Duhr at 12:20 is next.
    expect(payload.upcoming[0].name).toEqual("Duhr");
    expect(payload.upcoming[0].time).toEqual("12:20");
    expect(new Date(payload.upcoming[0].at).toISOString()).toEqual(
      "2026-02-15T12:20:00.000Z"
    );

    const times = payload.upcoming.map((u) => u.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.every((t) => t > MORNING.getTime())).toBe(true);
  });

  it("Should carry a display time for prayers beyond today", async () => {
    // The "show the time instead of a countdown" mode needs this when the
    // next prayer is tomorrow's, which today's rows cannot supply.
    const lateEvening = new Date("2026-02-15T20:00:00Z");
    const payload = (await buildWidgetPayload(settingsWith(), lateEvening))!;
    expect(payload.upcoming[0].name).toEqual("Fajr");
    // london-2026.json, 16 February.
    expect(payload.upcoming[0].time).toEqual("05:33");
  });

  it("Should not include prayers that have already passed today", async () => {
    // Just before Isha: only Isha should remain from today.
    const evening = new Date("2026-02-15T18:00:00Z");
    const payload = (await buildWidgetPayload(settingsWith(), evening))!;
    expect(payload.upcoming[0].name).toEqual("Isha");
    expect(payload.upcoming[1].name).toEqual("Fajr");
  });

  it("Should cross month and year boundaries", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith(),
      new Date("2026-12-30T10:00:00Z"),
      7
    ))!;
    const years = new Set(
      payload.upcoming.map((u) => new Date(u.at).getUTCFullYear())
    );
    expect(years).toContain(2026);
    expect(years).toContain(2027);
  });

  it("Should cover the horizon it is asked for and stop there", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING, 7))!;
    const horizonEnd = MORNING.getTime() + 7 * 24 * 60 * 60 * 1000;

    expect(payload.upcoming.every((u) => u.at <= horizonEnd)).toBe(true);
    // Six a day for a week, give or take the part-day at each end.
    expect(payload.upcoming.length).toBeGreaterThan(6 * 6);
    expect(payload.upcoming.length).toBeLessThanOrEqual(6 * 8);
  });

  it("Should stay correct across the spring clock change", async () => {
    // The UK springs forward on 2026-03-29. Instants are UTC, so the gap
    // between consecutive days' Fajr should stay near 24h, not jump by an hour.
    const payload = (await buildWidgetPayload(
      settingsWith(),
      new Date("2026-03-27T10:00:00Z"),
      5
    ))!;
    const fajrs = payload.upcoming
      .filter((u) => u.name === "Fajr")
      .map((u) => u.at);

    expect(fajrs.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < fajrs.length; i++) {
      const hours = (fajrs[i] - fajrs[i - 1]) / 3_600_000;
      expect(hours).toBeGreaterThan(22);
      expect(hours).toBeLessThan(26);
    }
  });

  it("Should keep going for a location with only one year of data", async () => {
    // Belfast ships 2019 only and is served it whatever year is asked for.
    const payload = (await buildWidgetPayload(
      settingsWith({ location: PrayerLocation.Belfast }),
      MORNING,
      30
    ))!;
    expect(payload.upcoming.length).toBeGreaterThan(6 * 29);
  });
});

describe("the Hijri date (MEL-394)", () => {
  // Umm al-Qura, London's own: Shaʿban 1447 began on 20 January 2026, so
  // 15 February is its 27th, and the 28th from that evening's Maghrib -
  // 17:19 on the timetable.
  const MAGHRIB_15_FEB = Date.parse("2026-02-15T17:19:00Z");

  it("Should tell the widgets which dates Settings shows", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith({ hijriDates: "hijri-first" }),
      MORNING
    ))!;
    expect(payload.hijriDates).toEqual("hijri-first");
  });

  it("Should write the day's dates as finished text, turning at Maghrib", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING))!;
    const sunday = {
      weekday: "Sun",
      gregorian: "15 Feb",
      gregorianYear: "2026",
    };
    expect(payload.days[0].dates).toEqual([
      { ...sunday, hijri: "27 Shaʿban", hijriYear: "1447" },
      {
        from: MAGHRIB_15_FEB,
        ...sunday,
        hijri: "28 Shaʿban",
        hijriYear: "1447",
      },
    ]);
  });

  it("Should not turn the day at Maghrib when it is set to turn at midnight", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith({ hijriDayStart: "midnight" }),
      MORNING
    ))!;
    expect(payload.days[0].dates.map((d) => d.hijri)).toEqual(["27 Shaʿban"]);
  });

  it("Should follow the calendar and the adjustment", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith({ hijriAdjustment: 1 }),
      MORNING
    ))!;
    expect(payload.days[0].dates[0].hijri).toEqual("28 Shaʿban");
  });

  it("Should keep the turned date overnight, and turn the Gregorian at midnight", async () => {
    const at = Date.parse("2026-02-15T20:00:00Z");
    const payload = (await buildWidgetPayload(settingsWith(), new Date(at)))!;
    const next = payload.upcoming.find((u) => u.at > at)!;
    expect(payload.days[next.day].dates).toEqual([
      {
        weekday: "Sun",
        gregorian: "15 Feb",
        gregorianYear: "2026",
        hijri: "28 Shaʿban",
        hijriYear: "1447",
      },
      {
        from: Date.parse("2026-02-16T00:00:00Z"),
        weekday: "Mon",
        gregorian: "16 Feb",
        gregorianYear: "2026",
        hijri: "28 Shaʿban",
        hijriYear: "1447",
      },
    ]);
  });

  it("Should turn the night's Hijri date at the place's midnight when set to", async () => {
    const at = Date.parse("2026-02-15T20:00:00Z");
    const payload = (await buildWidgetPayload(
      settingsWith({ hijriDayStart: "midnight" }),
      new Date(at)
    ))!;
    const next = payload.upcoming.find((u) => u.at > at)!;
    expect(
      payload.days[next.day].dates.map((d) => [d.from, d.gregorian, d.hijri])
    ).toEqual([
      [undefined, "15 Feb", "27 Shaʿban"],
      [Date.parse("2026-02-16T00:00:00Z"), "16 Feb", "28 Shaʿban"],
    ]);
  });

  it("Should turn Istanbul's date at its own Maghrib, in Diyanet's calendar", async () => {
    // Diyanet's Jumada II 1448 begins a day before Umm al-Qura's
    // (hijriDiyanetDeltas.ts), on 10 November 2026; Maghrib on 1 December
    // is 17:44 in Istanbul.
    const payload = (await buildWidgetPayload(
      settingsWith({ location: PrayerLocation.Istanbul }),
      new Date("2026-12-01T09:00:00Z")
    ))!;
    expect(
      payload.days[0].dates.map((d) => [
        d.from,
        d.weekday,
        d.hijri,
        d.hijriYear,
      ])
    ).toEqual([
      [undefined, "Tue", "22 Jumada II", "1448"],
      [Date.parse("2026-12-01T14:44:00Z"), "Tue", "23 Jumada II", "1448"],
    ]);
  });

  it("Should carry the Gregorian year, which turns with the date", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith(),
      new Date("2026-12-31T20:00:00Z")
    ))!;
    const next = payload.upcoming.find(
      (u) => u.at > Date.parse("2026-12-31T20:00:00Z")
    )!;
    expect(
      payload.days[next.day].dates.map((d) => [d.gregorian, d.gregorianYear])
    ).toEqual([
      ["31 Dec", "2026"],
      ["1 Jan", "2027"],
    ]);
  });

  it("Should give every row its dates", async () => {
    const payload = (await buildWidgetPayload(settingsWith(), MORNING))!;
    for (const day of payload.days) {
      const [first] = day.dates;
      expect(`${first.weekday} ${first.gregorian}`).toEqual(day.dateLabel);
      expect(day.dates[0].from).toBeUndefined();
    }
  });

  it("Should ask London and Belfast from Maghrib on 29 Ramadan, and greet after an answer", async () => {
    const now = new Date("2027-03-08T12:00:00Z");
    const london = (await buildWidgetPayload(settingsWith(), now, 3))!;
    const ask = london.notices?.find((notice) => notice.kind === "ask");
    expect(ask?.text).toBe("Eid tomorrow? ›");
    expect(ask?.link).toBe("/");
    expect(noticeAt(london.notices ?? [], ask!.from)).toMatchObject({ kind: "ask" });
    expect(noticeAt(london.notices ?? [], ask!.from - 1)).toBeNull();
    // From midnight the day asked about is today, until the next Maghrib.
    const today = noticeAt(london.notices ?? [], ask!.to);
    expect(today?.text).toBe("Eid today? ›");
    expect(noticeAt(london.notices ?? [], today!.to)).toBeNull();

    const belfast = (await buildWidgetPayload(
      settingsWith({ location: PrayerLocation.Belfast }),
      now,
      3
    ))!;
    expect(belfast.notices?.some((notice) => notice.kind === "ask")).toBe(true);

    const answered = (await buildWidgetPayload(
      settingsWith({
        hijriAnnouncements: {
          london: { boundaries: { "1448-10": 0 }, dismissed: [] },
        },
      }),
      now,
      3
    ))!;
    expect(answered.notices?.some((notice) => notice.kind === "ask")).toBe(false);
    expect(noticeAt(answered.notices ?? [], ask!.from + 60_000)?.text).toBe(
      "Eid Mubarak"
    );
    // The answered date is the one the payload's rows already carry.
    const during = answered.days[0].dates.find(
      (dates) => dates.from != null && dates.from >= ask!.from
    );
    expect(during?.hijri).toBe("1 Shawwal");
  });

  it("Should greet Istanbul and never ask it", async () => {
    const payload = (await buildWidgetPayload(
      settingsWith({ location: PrayerLocation.Istanbul }),
      new Date("2027-03-08T12:00:00Z"),
      3
    ))!;
    expect(payload.notices?.some((notice) => notice.kind === "ask")).toBe(false);
    expect(payload.notices?.some((notice) => notice.kind === "greeting")).toBe(
      true
    );
  });
});
