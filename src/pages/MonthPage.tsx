import {
  IonButton,
  IonButtons,
  IonCard,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonToolbar,
} from "@ionic/react";
import React, { useMemo, useState } from "react";
import { arrowBack, chevronBack, chevronForward } from "ionicons/icons";
import MonthPrayerTable from "../components/MonthPrayerTable";
import MonthPicker from "../components/MonthPicker";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import { getZonedDateParts } from "../lib/timeZone";
import { firstTimetableYear, timetableZoneFor } from "../lib/PrayerTimeData";
import { useSettings } from "../lib/useSettings";
import { useMonthCalendar } from "../lib/monthCalendar";
import { hijriCalendarFor, hijriDate, hijriMonthSpan, supportsHijri } from "../lib/hijri";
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
 * It opens on the timetable's current month, with today highlighted; a small
 * toggle switches the whole screen to the Hijri month, and the screen
 * remembers which it was left on. The picker's wheels follow the toggle, and
 * its Today button returns to the current month. The arrows step a month
 * either way, across the turn of a year in either calendar.
 */
const MonthPage: React.FC = () => {
  const [appSettings] = useSettings();
  const [calendarMode, setCalendarMode] = useMonthCalendar();
  // The timetable's calendar, so the page opens on the right month for
  // someone whose device is on a different date.
  const today = getZonedDateParts(
    new Date(),
    timetableZoneFor(appSettings?.location ?? null)
  );

  // Nothing Hijri on an engine without Umm al-Qura: no toggle, no second
  // date, and the Gregorian month alone.
  const hijri: MonthHijriOptions | null = useMemo(() => {
    if (appSettings == null || !supportsHijri()) return null;
    return {
      calendar: hijriCalendarFor(appSettings),
      adjustment: appSettings.hijriAdjustment,
    };
  }, [appSettings]);
  const mode: MonthCalendarMode = hijri == null ? "gregorian" : calendarMode;

  const todayKey = `${today.year}-${today.month}-${today.day}`;
  const hijriKey = hijri == null ? "" : `${hijri.calendar}-${hijri.adjustment}`;
  const todayHijri = useMemo(() => {
    if (hijri == null) return null;
    return hijriDate(today, hijri.calendar, hijri.adjustment);
    // `todayKey` covers the day; `hijriKey` the calendar and adjustment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, hijriKey]);
  const currentHijri: ShownMonth =
    todayHijri == null
      ? EMPTY_HIJRI_MONTH
      : { year: todayHijri.year, month: todayHijri.month };

  // Each calendar keeps its own place: switching the toggle back and forth
  // returns to the month that was on show, rather than jumping.
  const [gregorianChosen, setGregorianChosen] = useState<ShownMonth | null>(null);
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
          other: monthSpanLabel("hijri", shownHijri.year, shownHijri.month, hijri),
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
  const canGoBack = (() => {
    if (firstYear == null) return true;
    if (mode !== "hijri" || hijri == null) {
      return prev.year >= firstYear;
    }
    const span = hijriMonthSpan(
      prev.year,
      prev.month,
      hijri.calendar,
      hijri.adjustment
    );
    return span == null || span.start.year >= firstYear;
  })();

  // The years the wheels offer: the timetable's own, and a few ahead.
  const years = useMemo(() => {
    const first = firstYear ?? today.year - 1;
    const last = Math.max(today.year + 3, shownHijri.year, gregorian.year);
    if (mode !== "hijri" || hijri == null) {
      return yearRange(first, last);
    }
    const start = hijriDate(
      { year: first, month: 1, day: 1 },
      hijri.calendar,
      hijri.adjustment
    );
    const end = hijriDate(
      { year: today.year + 3, month: 12, day: 31 },
      hijri.calendar,
      hijri.adjustment
    );
    return yearRange(
      start?.year ?? EMPTY_HIJRI_MONTH.year,
      end?.year ?? EMPTY_HIJRI_MONTH.year
    );
    // `hijriKey` covers the calendar and adjustment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    firstYear,
    today.year,
    shownHijri.year,
    gregorian.year,
    hijriKey,
  ]);

  const pickerToday: ShownMonth =
    mode === "hijri" ? currentHijri : { month: today.month - 1, year: today.year };

  return (
    <IonPage className="MonthPage">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>Month</PageTitle>
          {hijri != null && (
            <IonButtons slot="end">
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
                    onClick={() => void setCalendarMode(value)}
                  >
                    {value === "gregorian" ? "Gregorian" : "Hijri"}
                  </button>
                ))}
              </div>
            </IonButtons>
          )}
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <nav className="MonthPage__nav" aria-label="Months">
            <IonButton
              fill="clear"
              className="MonthPage__step"
              data-testid="previous-month"
              aria-label={`Previous month, ${prevTitle}`}
              disabled={!canGoBack}
              onClick={() =>
                mode === "hijri" ? setHijriChosen(prev) : setGregorianChosen(prev)
              }
            >
              <IonIcon slot="icon-only" icon={chevronBack} aria-hidden="true" />
            </IonButton>
            <MonthPicker
              mode={mode}
              year={shown.year}
              month={shown.month}
              title={view.title}
              other={view.other}
              years={years}
              today={pickerToday}
              hijri={hijri}
              onChange={(value) =>
                mode === "hijri"
                  ? setHijriChosen(value)
                  : setGregorianChosen(value)
              }
            />
            <IonButton
              fill="clear"
              className="MonthPage__step"
              data-testid="next-month"
              aria-label={`Next month, ${nextTitle}`}
              onClick={() =>
                mode === "hijri" ? setHijriChosen(next) : setGregorianChosen(next)
              }
            >
              <IonIcon slot="icon-only" icon={chevronForward} aria-hidden="true" />
            </IonButton>
          </nav>
          <IonCard className="MonthPage__card">
            <MonthPrayerTable view={view} />
          </IonCard>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default MonthPage;
