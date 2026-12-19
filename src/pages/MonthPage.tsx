import {
  IonButton,
  IonButtons,
  IonCard,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonToolbar,
  useIonViewDidEnter,
  useIonViewWillEnter,
} from "@ionic/react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  arrowBack,
  chevronBack,
  chevronForward,
  todayOutline,
} from "ionicons/icons";
import MonthPrayerTable from "../components/MonthPrayerTable";
import MonthPicker from "../components/MonthPicker";
import MonthPlaceChips from "../components/MonthPlaceChips";
import { PlaceChoice, placeChoices, settingsAt } from "../lib/places";
import { PrayerLocation } from "../lib/PrayerTimeData";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import { getZonedDateParts } from "../lib/timeZone";
import { now as clockNow } from "../lib/clock";
import { firstTimetableYear, timetableZoneFor } from "../lib/PrayerTimeData";
import { SettingsOverride, useSettings } from "../lib/useSettings";
import { setMonthCalendar, useMonthCalendar } from "../lib/monthCalendar";
import { hijriCalendarFor, hijriDate, supportsHijri } from "../lib/hijri";
import { overridesFor } from "../lib/announcements";
import {
  MonthCalendarMode,
  MonthHijriOptions,
  ShownMonth,
  gregorianMonthView,
  hijriMonthView,
  monthSpanLabel,
  monthTitle,
  stepMonth,
} from "../lib/monthView";
import "./MonthPage.css";

/** Every year from `first` to `last`, in order: what the year wheel offers. */
function yearRange(first: number, last: number): Array<number> {
  const years: Array<number> = [];
  for (let year = first; year <= last; year++) years.push(year);
  return years;
}

const EMPTY_HIJRI_MONTH: ShownMonth = { year: 1448, month: 7 };

/**
 * The whole month, opened from the Month button on home (MEL-363), in either
 * calendar (MEL-392).
 *
 * It opens on the timetable's current month and points at today (MEL-397).
 * A small toggle switches the whole screen to the Hijri month; the choice is
 * this screen's own (`monthCalendar.ts`), not the app's "Show dates". The
 * month and year are native selects in that calendar, and the arrows step a
 * month either way, across the turn of a year in either calendar. They sit
 * under the toolbar, in the header, so they stay put as the table scrolls
 * under them. The Today button beside the toggle brings back the current
 * month and points at today.
 */
const MonthPage: React.FC = () => {
  const [storedSettings] = useSettings();
  // The place on show (MEL-429): the reader's own, or one they added. Each
  // time the screen opens it starts on their own place.
  const [shownPlace, setShownPlace] = useState<PrayerLocation | null>(null);
  useIonViewWillEnter(() => setShownPlace(null));
  const choices = useMemo(
    () => (storedSettings == null ? [] : placeChoices(storedSettings)),
    [storedSettings]
  );
  const shownChoice: PlaceChoice | undefined =
    choices.find((choice) => choice.location === shownPlace) ?? choices[0];
  // Everything below reads the place on show: its timetable's today, its
  // first year, its Hijri calendar.
  const appSettings = useMemo(
    () =>
      storedSettings == null || shownChoice == null
        ? storedSettings
        : settingsAt(storedSettings, shownChoice),
    [storedSettings, shownChoice]
  );
  const chosenCalendar = useMonthCalendar();
  // Until the screen's own toggle is used, the calendar Show dates puts first.
  const calendarMode: MonthCalendarMode =
    chosenCalendar ??
    (appSettings?.hijriDates === "hijri-first" ? "hijri" : "gregorian");
  // The timetable's calendar, so the page opens on the right month for
  // someone whose device is on a different date.
  const today = getZonedDateParts(
    clockNow(),
    timetableZoneFor(appSettings?.location ?? null)
  );

  // Nothing Hijri on an engine without Umm al-Qura: no toggle, no second
  // date, and the Gregorian month alone.
  const hijri: MonthHijriOptions | null = useMemo(() => {
    if (appSettings == null || !supportsHijri()) return null;
    return {
      calendar: hijriCalendarFor(appSettings),
      adjustment: appSettings.hijriAdjustment,
      overrides: overridesFor(appSettings),
    };
  }, [appSettings]);
  const mode: MonthCalendarMode = hijri == null ? "gregorian" : calendarMode;

  const todayKey = `${today.year}-${today.month}-${today.day}`;
  const hijriKey =
    hijri == null
      ? ""
      : `${hijri.calendar}-${hijri.adjustment}-${JSON.stringify(hijri.overrides ?? {})}`;
  const todayHijri = useMemo(() => {
    if (hijri == null) return null;
    return hijriDate(today, hijri.calendar, hijri.adjustment, hijri.overrides);
    // `todayKey` covers the day; `hijriKey` the calendar and adjustment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, hijriKey]);
  const currentHijri: ShownMonth =
    todayHijri == null
      ? EMPTY_HIJRI_MONTH
      : { year: todayHijri.year, month: todayHijri.month };

  // Each calendar keeps its own place: switching the toggle back and forth
  // returns to the month that was on show, rather than jumping.
  const [gregorianChosen, setGregorianChosen] = useState<ShownMonth | null>(
    null
  );
  const [hijriChosen, setHijriChosen] = useState<ShownMonth | null>(null);
  const gregorian: ShownMonth = gregorianChosen ?? {
    month: today.month - 1,
    year: today.year,
  };
  const shownHijri: ShownMonth = hijriChosen ?? currentHijri;
  const shown = mode === "hijri" ? shownHijri : gregorian;

  const view = useMemo(() => {
    if (mode === "hijri") {
      return (
        hijriMonthView(shownHijri.year, shownHijri.month, hijri, today) ?? {
          mode: "hijri" as const,
          year: shownHijri.year,
          month: shownHijri.month,
          title: monthTitle("hijri", shownHijri.year, shownHijri.month),
          other: monthSpanLabel(
            "hijri",
            shownHijri.year,
            shownHijri.month,
            hijri
          ),
          entries: [],
        }
      );
    }
    return gregorianMonthView(gregorian.year, gregorian.month, hijri, today);
    // `todayKey` and `hijriKey` cover what `today` and `hijri` hold.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    gregorian.year,
    gregorian.month,
    shownHijri.year,
    shownHijri.month,
    todayKey,
    hijriKey,
  ]);

  const prev = stepMonth(mode, shown, -1);
  const next = stepMonth(mode, shown, 1);
  const prevTitle = monthTitle(mode, prev.year, prev.month);
  const nextTitle = monthTitle(mode, next.year, next.month);

  // Not back past the location's first timetable: before it, the file after
  // would be shown under the wrong year.
  const firstYear =
    appSettings?.location != null
      ? firstTimetableYear(appSettings.location)
      : null;
  // The first Hijri month that begins in that year. The Hijri selects offer
  // the whole of its Hijri year, whose first months begin the year before, so
  // a choice before it is brought forward to it, as the arrow stops there.
  const firstHijri = useMemo<ShownMonth | null>(() => {
    if (firstYear == null || hijri == null) return null;
    const first = hijriDate(
      { year: firstYear, month: 1, day: 1 },
      hijri.calendar,
      hijri.adjustment,
      hijri.overrides
    );
    if (first == null) return null;
    const month = { year: first.year, month: first.month };
    return first.day === 1 ? month : stepMonth("hijri", month, 1);
    // `hijriKey` covers the calendar and adjustment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstYear, hijriKey]);
  const beforeFirstHijri = (value: ShownMonth) =>
    firstHijri != null &&
    value.year * 12 + value.month < firstHijri.year * 12 + firstHijri.month;
  const canGoBack = (() => {
    if (firstYear == null) return true;
    if (mode !== "hijri" || hijri == null) {
      return prev.year >= firstYear;
    }
    return !beforeFirstHijri(prev);
  })();

  // The years the wheels offer: the timetable's own, and a few ahead.
  const years = useMemo(() => {
    const first = firstYear ?? today.year - 1;
    // Always the year on show too: the arrows go past both ends of the
    // range, and a select whose value is not among its options shows no year.
    if (mode !== "hijri" || hijri == null) {
      return yearRange(
        Math.min(first, gregorian.year),
        Math.max(today.year + 3, gregorian.year)
      );
    }
    const start = hijriDate(
      { year: first, month: 1, day: 1 },
      hijri.calendar,
      hijri.adjustment,
      hijri.overrides
    );
    const end = hijriDate(
      { year: today.year + 3, month: 12, day: 31 },
      hijri.calendar,
      hijri.adjustment,
      hijri.overrides
    );
    return yearRange(
      Math.min(start?.year ?? shownHijri.year, shownHijri.year),
      Math.max(end?.year ?? shownHijri.year, shownHijri.year)
    );
    // `hijriKey` covers the calendar and adjustment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, firstYear, today.year, shownHijri.year, gregorian.year, hijriKey]);

  // A month chosen from the arrows or the selects, or the other calendar's
  // month when today is not on show, starts at its 1st (MEL-407): left where
  // it was, the next month opened at the bottom, with its first days out of
  // sight. A count, so it runs once the new month is rendered, and again on
  // every choice.
  const content = useRef<HTMLIonContentElement>(null);
  const [toTop, setToTop] = useState(0);
  useEffect(() => {
    if (toTop === 0) return;
    void content.current?.scrollToTop(0);
  }, [toTop]);

  const setCalendarMode = (value: MonthCalendarMode) => {
    if (value === mode) return;
    // Today on show: the other calendar opens on its month, pointing at it.
    // Otherwise each calendar keeps its own place.
    const todayShown = view.entries.some(
      (entry) => entry.kind === "day" && entry.isToday
    );
    void setMonthCalendar(value);
    if (todayShown) showToday();
    else setToTop((n) => n + 1);
  };

  const choose = (value: ShownMonth) => {
    if (mode === "hijri") {
      setHijriChosen(
        beforeFirstHijri(value) && firstHijri != null ? firstHijri : value
      );
    } else {
      setGregorianChosen(value);
    }
    setToTop((n) => n + 1);
  };

  // Flat until the page scrolls, as on home: a shadow under the toolbar with
  // nothing beneath it to cast it on looked like the screen was cut off.
  const [scrolled, setScrolled] = useState(false);
  const page = useRef<HTMLElement>(null);

  // Today: the current month in both calendars, then today's row brought
  // into view and lit up for a moment. A count, so every tap goes again.
  const [pointAt, setPointAt] = useState(0);
  function showToday() {
    setGregorianChosen(null);
    setHijriChosen(null);
    setPointAt((n) => n + 1);
  }
  // Opened from home's Month button, the screen goes straight to today, once
  // the page has slid in: scrolling during the transition went nowhere. It
  // opens on today's month already, so nothing is reset - a month chosen
  // while the page was still sliding in stays, with no today to point at.
  useIonViewDidEnter(() => setPointAt((n) => n + 1));
  useEffect(() => {
    if (pointAt === 0) return;
    const row = page.current?.querySelector<HTMLElement>(
      ".MonthPrayerTable__row[aria-current='date']"
    );
    if (row == null) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollIntoView({
      block: "center",
      behavior: still ? "auto" : "smooth",
    });
    row.classList.remove("MonthPrayerTable__row--flash");
    // Read layout between, so the animation starts again on a second tap.
    void row.offsetWidth;
    row.classList.add("MonthPrayerTable__row--flash");
    const done = () => row.classList.remove("MonthPrayerTable__row--flash");
    row.addEventListener("animationend", done, { once: true });
    return () => row.removeEventListener("animationend", done);
  }, [pointAt]);

  /** The arrows and the month's selects, under the toolbar. */
  const nav = (
    <nav className="MonthPage__nav" aria-label="Months">
      <IonButton
        fill="clear"
        className="MonthPage__step"
        data-testid="previous-month"
        aria-label={`Previous month, ${prevTitle}`}
        disabled={!canGoBack}
        onClick={() => choose(prev)}
      >
        <IonIcon slot="icon-only" icon={chevronBack} aria-hidden="true" />
      </IonButton>
      <MonthPicker
        mode={mode}
        year={shown.year}
        month={shown.month}
        other={view.other}
        years={years}
        onChange={choose}
      />
      <IonButton
        fill="clear"
        className="MonthPage__step"
        data-testid="next-month"
        aria-label={`Next month, ${nextTitle}`}
        onClick={() => choose(next)}
      >
        <IonIcon slot="icon-only" icon={chevronForward} aria-hidden="true" />
      </IonButton>
    </nav>
  );

  return (
    <IonPage className="MonthPage" ref={page}>
      <IonHeader className={scrolled ? undefined : "ion-no-border"}>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>Month</PageTitle>
          <IonButtons slot="end">
            <IonButton
              className="MonthPage__today"
              data-testid="show-today"
              aria-label="Today"
              onClick={showToday}
            >
              <IonIcon slot="icon-only" icon={todayOutline} />
            </IonButton>
            {hijri != null && (
              <div
                className="MonthPage__toggle"
                role="group"
                aria-label="Calendar"
                data-testid="calendar-toggle"
              >
                {(["gregorian", "hijri"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`MonthPage__toggle-option${
                      mode === value ? " MonthPage__toggle-option--current" : ""
                    }`}
                    aria-pressed={mode === value}
                    data-testid={`calendar-${value}`}
                    onClick={() => setCalendarMode(value)}
                  >
                    {value === "gregorian" ? "Gregorian" : "Hijri"}
                  </button>
                ))}
              </div>
            )}
          </IonButtons>
        </IonToolbar>
        {/* A toolbar of its own, so it takes the header's colours in every
            theme and the table's own header row sticks right under it. */}
        <IonToolbar className="MonthPage__nav-bar">
          <CenteredMaxWidthContainer>{nav}</CenteredMaxWidthContainer>
        </IonToolbar>
        {choices.length > 0 && (
          <IonToolbar className="MonthPage__nav-bar">
            <MonthPlaceChips
              choices={choices}
              shown={shownChoice?.location ?? null}
              onChoose={(choice) => {
                setShownPlace(choice.location);
                // Its month and today, as for a newly chosen month.
                setGregorianChosen(null);
                setHijriChosen(null);
                setPointAt((n) => n + 1);
              }}
            />
          </IonToolbar>
        )}
      </IonHeader>
      <IonContent
        ref={content}
        scrollEvents={true}
        onIonScroll={(event) => setScrolled(event.detail.scrollTop > 0)}
      >
        <CenteredMaxWidthContainer>
          <IonCard className="MonthPage__card">
            {/* Its clock too: another place's month reads in its own time. */}
            <SettingsOverride.Provider
              value={shownChoice?.own === false ? appSettings : null}
            >
              <MonthPrayerTable
                view={view}
                location={appSettings?.location ?? null}
                asrMethod={appSettings?.asrMethod ?? null}
                method={appSettings?.method}
              />
            </SettingsOverride.Provider>
          </IonCard>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default MonthPage;
