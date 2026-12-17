import { describe, expect, it } from "vitest";
import {
  announcementCard,
  announcementNotices,
  announcementPolicy,
  answerBoundary,
  boundaryRows,
  clearBoundary,
  dismissGreeting,
  EMPTY_ANNOUNCEMENTS,
  noticeAt,
} from "./announcements";
import {
  hijriDate,
  hijriDateLabel,
  hijriMonthSpan,
  hijriMonthStart,
  supportsHijri,
} from "./hijri";
import { AppSettings, getDefaultSettings } from "./settings";
import { AsrMethod, Prayer, PrayerLocation, createPrayerTimes } from "./PrayerTimes";
import { timetableZoneFor } from "./PrayerTimeData";
import { ZonedDateParts, zonedTime } from "./timeZone";
import { nextDay } from "./hijri";

if (!supportsHijri()) {
  throw new Error("This engine has no Umm al-Qura calendar.");
}

const LONDON = timetableZoneFor(PrayerLocation.London);
const ISTANBUL = timetableZoneFor(PrayerLocation.Istanbul);

async function maghribs(
  location: PrayerLocation,
  days: Array<ZonedDateParts>
): Promise<(day: ZonedDateParts) => Date | null> {
  const zone = timetableZoneFor(location);
  const times = createPrayerTimes(location, AsrMethod.Earlier);
  const map = new Map<string, Date>();
  for (const day of days) {
    const midday = zonedTime(day.year, day.month, day.day, 12 * 60, zone);
    const row = await times.getDay(midday);
    map.set(`${day.year}-${day.month}-${day.day}`, row[Prayer.Maghrib].time);
  }
  return (day) => map.get(`${day.year}-${day.month}-${day.day}`) ?? null;
}

function around(day: ZonedDateParts): Array<ZonedDateParts> {
  return [-2, -1, 0, 1, 2, 3, 8, 9, 10].map((shift) => nextDay(day, shift));
}

const march8: ZonedDateParts = { year: 2027, month: 3, day: 8 };
const may6: ZonedDateParts = { year: 2027, month: 5, day: 6 };

function settingsFor(location: PrayerLocation): AppSettings {
  return { ...getDefaultSettings(), location };
}

describe("announcementPolicy", () => {
  it("is the place, not the calendar", () => {
    expect(announcementPolicy(PrayerLocation.London)).toBe("sighting");
    expect(announcementPolicy(PrayerLocation.Belfast)).toBe("sighting");
    expect(announcementPolicy(PrayerLocation.Istanbul)).toBe("calculated");
    expect(announcementPolicy(null)).toBeNull();
  });
});

describe("the card", () => {
  it("asks London at Maghrib on 29 Ramadan, and not before", async () => {
    const maghribOn = await maghribs(PrayerLocation.London, around(march8));
    const maghrib = maghribOn(march8)!;
    const stored = EMPTY_ANNOUNCEMENTS;
    const before = announcementCard({
      now: new Date(maghrib.getTime() - 1000),
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored,
      maghribOn,
    });
    expect(before).toBeNull();

    const asking = announcementCard({
      now: maghrib,
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored,
      maghribOn,
    });
    expect(asking).toMatchObject({
      kind: "ask",
      title: "Eid tomorrow?",
      yesLabel: "Yes",
      noLabel: "No",
      stacked: false,
    });
  });

  it("Yes and No move only Shawwal, and Undo returns to the question", async () => {
    const maghribOn = await maghribs(PrayerLocation.London, around(march8));
    const now = new Date(maghribOn(march8)!.getTime() + 60_000);
    let settings = settingsFor(PrayerLocation.London);
    const asking = announcementCard({
      now,
      location: settings.location,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    expect(asking?.kind).toBe("ask");
    if (asking?.kind !== "ask") return;

    settings = answerBoundary(settings, asking.monthKey, asking.yesDelta);
    const yes = announcementCard({
      now,
      location: settings.location,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: {
        boundaries: settings.hijriAnnouncements!.london!.boundaries,
        dismissed: [],
      },
      maghribOn,
    });
    expect(yes).toMatchObject({ kind: "line", text: "Eid Mubarak", action: "undo" });
    // The calendar already had 1 Shawwal that night, so Yes stores no shift.
    const turned = nextDay(march8, 1);
    expect(hijriDateLabel(hijriDate(turned, "umalqura", 0)!)).toBe("1 Shawwal 1448");
    expect(
      hijriDate(turned, "umalqura", 0, settings.hijriAnnouncements!.london!.boundaries)
    ).toEqual(hijriDate(turned, "umalqura", 0));

    settings = answerBoundary(settings, asking.monthKey, asking.noDelta);
    const no = announcementCard({
      now,
      location: settings.location,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: {
        boundaries: settings.hijriAnnouncements!.london!.boundaries,
        dismissed: [],
      },
      maghribOn,
    });
    expect(no).toMatchObject({
      kind: "line",
      text: "Eid on Wed 10 Mar",
      action: "undo",
    });
    expect(
      hijriDate(turned, "umalqura", 0, settings.hijriAnnouncements!.london!.boundaries)
    ).toEqual({ year: 1448, month: 9, day: 30 });
    // The month after Shawwal is unmoved.
    const dhul = hijriDate(
      { year: 2027, month: 5, day: 7 },
      "umalqura",
      0,
      settings.hijriAnnouncements!.london!.boundaries
    );
    expect(dhul).toEqual(hijriDate({ year: 2027, month: 5, day: 7 }, "umalqura", 0));

    settings = clearBoundary(settings, asking.monthKey);
    const undone = announcementCard({
      now,
      location: settings.location,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    expect(undone).toMatchObject({ kind: "ask", title: "Eid tomorrow?" });
  });

  it("drops an unanswered question at the next Maghrib and keeps the calendar", async () => {
    const days = around(march8);
    const maghribOn = await maghribs(PrayerLocation.London, days);
    const nextMaghrib = maghribOn(nextDay(march8, 1))!;
    const card = announcementCard({
      now: nextMaghrib,
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    expect(card).toBeNull();
    expect(hijriDate(nextDay(march8, 2), "umalqura", 0)).toEqual({
      year: 1448,
      month: 10,
      day: 2,
    });
  });

  it("names Eid al-Adha's date on 29 Dhu al-Qaʿdah, and greets on the eve the answer chose", async () => {
    const maghribOn = await maghribs(PrayerLocation.London, around(may6));
    const now = new Date(maghribOn(may6)!.getTime() + 60_000);
    const asking = announcementCard({
      now,
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    expect(asking).toMatchObject({
      kind: "ask",
      title: "Dhul Hijjah tomorrow?",
      yesLabel: "Yes, Eid Sun 16 May",
      noLabel: "No, Eid Mon 17 May",
      stacked: true,
    });
    if (asking?.kind !== "ask") return;

    let settings = answerBoundary(
      settingsFor(PrayerLocation.London),
      asking.monthKey,
      asking.noDelta
    );
    const answered = announcementCard({
      now,
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: {
        boundaries: settings.hijriAnnouncements!.london!.boundaries,
        dismissed: [],
      },
      maghribOn,
    });
    expect(answered).toMatchObject({
      kind: "line",
      text: "Eid al-Adha on Mon 17 May",
      action: "undo",
    });

    // 9 Dhu al-Hijjah, the day the No put it on: 16 May, after Maghrib.
    const eve = { year: 2027, month: 5, day: 16 };
    const eveMaghrib = await maghribs(PrayerLocation.London, around(eve));
    const greeting = announcementCard({
      now: new Date(eveMaghrib(eve)!.getTime() + 60_000),
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: {
        boundaries: settings.hijriAnnouncements!.london!.boundaries,
        dismissed: [],
      },
      maghribOn: eveMaghrib,
    });
    expect(greeting).toMatchObject({
      kind: "line",
      text: "Eid Mubarak",
      action: "dismiss",
    });
    const onEid = nextDay(eve, 1);
    expect(
      hijriDate(onEid, "umalqura", 0, settings.hijriAnnouncements!.london!.boundaries)
    ).toEqual({ year: 1448, month: 12, day: 10 });
  });

  it("never asks Istanbul, and shows Eid Mubarak until it is dismissed", async () => {
    const maghribOn = await maghribs(PrayerLocation.Istanbul, around(march8));
    const now = new Date(maghribOn(march8)!.getTime() + 60_000);
    const greeting = announcementCard({
      now,
      location: PrayerLocation.Istanbul,
      timeZone: ISTANBUL,
      calendar: "diyanet",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    expect(greeting).toMatchObject({
      kind: "line",
      text: "Eid Mubarak",
      action: "dismiss",
    });
    if (greeting?.kind !== "line" || greeting.dismissId == null) return;
    const settings = dismissGreeting(settingsFor(PrayerLocation.Istanbul), greeting.dismissId);
    const gone = announcementCard({
      now,
      location: PrayerLocation.Istanbul,
      timeZone: ISTANBUL,
      calendar: "diyanet",
      adjustment: 0,
      stored: {
        boundaries: {},
        dismissed: settings.hijriAnnouncements!.istanbul!.dismissed,
      },
      maghribOn,
    });
    expect(gone).toBeNull();
  });

  it("asks Belfast the same question", async () => {
    const zone = timetableZoneFor(PrayerLocation.Belfast);
    const maghribOn = await maghribs(PrayerLocation.Belfast, around(march8));
    const card = announcementCard({
      now: new Date(maghribOn(march8)!.getTime() + 60_000),
      location: PrayerLocation.Belfast,
      timeZone: zone,
      calendar: "umalqura",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    expect(card).toMatchObject({ kind: "ask", title: "Eid tomorrow?" });
  });
});

describe("the evening it asks on", () => {
  const cardOn = async (
    day: ZonedDateParts,
    adjustment: number,
    boundaries: Record<string, number>
  ) => {
    const maghribOn = await maghribs(PrayerLocation.London, around(day));
    return announcementCard({
      now: new Date(maghribOn(day)!.getTime() + 60_000),
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment,
      stored: { boundaries, dismissed: [] },
      maghribOn,
    });
  };

  it("is the 29th the reader sees, once Settings' ±day has corrected it", async () => {
    // A day behind the calendar: 8 March is the 28th, and the 29th is the 9th.
    expect(await cardOn(march8, -1, {})).toBeNull();
    const ninth = nextDay(march8, 1);
    const card = await cardOn(ninth, -1, {});
    expect(card).toMatchObject({ kind: "ask", title: "Eid tomorrow?" });
    if (card?.kind !== "ask") return;
    const tenth = nextDay(march8, 2);
    expect(
      hijriDate(tenth, "umalqura", -1, { [card.monthKey]: card.yesDelta })
    ).toEqual({ year: 1448, month: 10, day: 1 });
    expect(
      hijriDate(tenth, "umalqura", -1, { [card.monthKey]: card.noDelta })
    ).toEqual({ year: 1448, month: 9, day: 30 });
  });

  it("still asks about Eid when Ramadan was announced a day late", async () => {
    // Ramadan 1452 has 29 days in the calendar, so a late start would have
    // left 28, and no 29th to ask on.
    const late = { "1452-09": 1 };
    const start = hijriMonthStart(1452, 9, "umalqura", late)!;
    expect(await cardOn(nextDay(start, 27), 0, late)).toBeNull();
    const card = await cardOn(nextDay(start, 28), 0, late);
    expect(card).toMatchObject({ kind: "ask", title: "Eid tomorrow?" });
    if (card?.kind !== "ask") return;
    for (const [delta, day] of [
      [card.yesDelta, 29],
      [card.noDelta, 30],
    ]) {
      expect(
        hijriMonthStart(1452, 10, "umalqura", { ...late, [card.monthKey]: delta })
      ).toEqual(nextDay(start, day));
    }
  });
});

describe("the morning after", () => {
  it("asks about today, so a truthful Yes is the right day", async () => {
    const maghribOn = await maghribs(PrayerLocation.London, around(march8));
    const on = (now: Date) =>
      announcementCard({
        now,
        location: PrayerLocation.London,
        timeZone: LONDON,
        calendar: "umalqura",
        adjustment: 0,
        stored: EMPTY_ANNOUNCEMENTS,
        maghribOn,
      });
    const midnight = zonedTime(2027, 3, 9, 0, LONDON);
    expect(on(new Date(midnight.getTime() - 1000))).toMatchObject({
      title: "Eid tomorrow?",
    });
    const today = on(midnight);
    expect(today).toMatchObject({ kind: "ask", title: "Eid today?" });
    if (today?.kind !== "ask") return;
    expect(
      hijriMonthStart(1448, 10, "umalqura", { [today.monthKey]: today.yesDelta })
    ).toEqual({ year: 2027, month: 3, day: 9 });
  });
});

describe("changing an earlier answer", () => {
  it("drops a later one it makes impossible, so no month is 28 or 31 days", () => {
    for (const ramadan of [-1, 0]) {
      for (const shawwal of [-1, 0, 1]) {
        let settings = settingsFor(PrayerLocation.London);
        settings = answerBoundary(settings, "1448-09", ramadan);
        settings = answerBoundary(settings, "1448-10", shawwal);
        const other = ramadan === 0 ? -1 : 0;
        for (const edited of [
          answerBoundary(settings, "1448-09", other),
          clearBoundary(settings, "1448-09"),
        ]) {
          const kept = edited.hijriAnnouncements!.london!.boundaries;
          const span = hijriMonthSpan(1448, 9, "umalqura", 0, kept)!;
          expect([29, 30]).toContain(span.days);
          for (const row of boundaryRows(edited, LONDON)) {
            expect(row.otherDelta).not.toBeNull();
          }
        }
      }
    }
  });

  it("keeps a later answer that still holds", () => {
    let settings = settingsFor(PrayerLocation.London);
    settings = answerBoundary(settings, "1448-09", -1);
    settings = answerBoundary(settings, "1448-10", 0);
    settings = answerBoundary(settings, "1448-09", 0);
    expect(settings.hijriAnnouncements!.london!.boundaries).toEqual({
      "1448-09": 0,
      "1448-10": 0,
    });
  });
});

describe("boundaryRows", () => {
  it("names the date after a Yes too, not the greeting", () => {
    const settings = answerBoundary(
      settingsFor(PrayerLocation.London),
      "1448-10",
      0
    );
    expect(boundaryRows(settings, LONDON)[0]).toMatchObject({
      detail: "Eid on Tue 9 Mar",
      otherLabel: "A day later",
    });
  });

  it("lists an answer and offers the other day", () => {
    const settings = answerBoundary(
      settingsFor(PrayerLocation.London),
      "1448-10",
      1
    );
    const rows = boundaryRows(settings, LONDON);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      key: "1448-10",
      title: "Shawwal 1448",
      detail: "Eid on Wed 10 Mar",
      otherDelta: 0,
      otherLabel: "A day earlier",
    });
  });
});

describe("widget notices", () => {
  it("writes an ask for London until it is answered, and a greeting after Yes", async () => {
    const maghribOn = await maghribs(PrayerLocation.London, around(march8));
    const from = maghribOn(march8)!.getTime();
    const to = maghribOn(nextDay(march8, 1))!.getTime();
    const midnight = zonedTime(2027, 3, 9, 0, LONDON).getTime();
    const now = new Date(Date.UTC(2027, 2, 8, 12));
    const open = announcementNotices({
      now,
      until: now.getTime() + 3 * 86_400_000,
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    const ask = open.find((notice) => notice.kind === "ask");
    expect(ask).toMatchObject({
      from,
      to: midnight,
      text: "Eid tomorrow? ›",
      kind: "ask",
      link: "/",
    });
    expect(noticeAt(open, from)).toMatchObject({ kind: "ask" });
    expect(noticeAt(open, midnight)).toMatchObject({
      kind: "ask",
      text: "Eid today? ›",
      to,
    });
    expect(noticeAt(open, from - 1)).toBeNull();
    expect(noticeAt(open, to)).toBeNull();

    const answered = announcementNotices({
      now,
      until: now.getTime() + 3 * 86_400_000,
      location: PrayerLocation.London,
      timeZone: LONDON,
      calendar: "umalqura",
      adjustment: 0,
      stored: { boundaries: { "1448-10": 0 }, dismissed: [] },
      maghribOn,
    });
    expect(answered.some((notice) => notice.kind === "ask")).toBe(false);
    expect(noticeAt(answered, from + 60_000)).toMatchObject({
      kind: "greeting",
      text: "Eid Mubarak",
    });
  });

  it("gives Istanbul a greeting and no ask", async () => {
    const maghribOn = await maghribs(PrayerLocation.Istanbul, around(march8));
    const now = new Date(Date.UTC(2027, 2, 8, 12));
    const notices = announcementNotices({
      now,
      until: now.getTime() + 3 * 86_400_000,
      location: PrayerLocation.Istanbul,
      timeZone: ISTANBUL,
      calendar: "diyanet",
      adjustment: 0,
      stored: EMPTY_ANNOUNCEMENTS,
      maghribOn,
    });
    expect(notices.some((notice) => notice.kind === "ask")).toBe(false);
    expect(notices.some((notice) => notice.text === "Eid Mubarak")).toBe(true);
  });
});
