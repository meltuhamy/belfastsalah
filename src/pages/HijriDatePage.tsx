import React from "react";
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonSegment,
  IonSegmentButton,
  IonToolbar,
} from "@ionic/react";
import { Redirect } from "react-router-dom";
import { arrowBack } from "ionicons/icons";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import FullPageSpinner from "../components/FullPageSpinner";
import { useSettings } from "../lib/useSettings";
import { useTodayHijri } from "../lib/useHijri";
import { useDisplayTimeZone } from "../lib/useDisplayTimeZone";
import { formatDateInZone, zonedTime } from "../lib/timeZone";
import { AppSettings } from "../lib/settings";
import {
  arabicHijriDate,
  HijriCalendar,
  HijriDayStart,
  hijriCalendarFor,
  hijriCalendarLabels,
  hijriDateLabel,
  hijriDayStartLabels,
  HIJRI_ADJUSTMENT_LIMIT,
  HIJRI_CALENDARS,
  HIJRI_DAY_STARTS,
  nextDay,
  supportsHijri,
} from "../lib/hijri";
import {
  answerBoundary,
  boundaryRows,
  clearBoundary,
} from "../lib/announcements";
import "./HijriDatePage.css";

/** "As calculated", "+1 day" or "−2 days" over the Adjust buttons. */
function adjustmentLabel(days: number): string {
  if (days === 0) {
    return "As calculated";
  }
  return days > 0
    ? `+${days} day${days === 1 ? "" : "s"}`
    : `−${-days} day${-days === 1 ? "" : "s"}`;
}

/**
 * The Hijri date screen (MEL-391), from the Hijri date row in settings:
 * today's date, in both calendars side by side under the English one, with
 * −/+ to correct it by up to two days, the calendar it is counted by, and
 * whether its day turns at Maghrib or at midnight.
 *
 * An answered month boundary is listed under Announcements, where it can be
 * moved to the other day or cleared (MEL-393). A month nobody answered is
 * put right with the ±day above, not by asking again.
 *
 * On an engine without Umm al-Qura the screen is not there at all, and a link
 * to it - an old one, or the browser's back button - is sent to settings.
 */
const HijriDatePage: React.FC = () => {
  const [settings, setSettings, hydrated] = useSettings();
  const today = useTodayHijri();
  const timeZone = useDisplayTimeZone();

  if (!supportsHijri()) {
    return <Redirect to="/settings" />;
  }
  if (!hydrated || settings == null || today == null) {
    return <FullPageSpinner />;
  }

  const setSetting = (change: Partial<AppSettings>) =>
    setSettings({ ...settings, ...change });
  const calendar = hijriCalendarFor(settings);
  const dayStart = settings.hijriDayStart;
  // The Gregorian day whose Maghrib began this date: the day before the one
  // it belongs to, or the day itself when it turns at midnight.
  const captionDay = dayStart === "maghrib" ? nextDay(today.day, -1) : today.day;
  const captionDate = formatDateInZone(
    zonedTime(captionDay.year, captionDay.month, captionDay.day, 12 * 60, timeZone),
    timeZone
  );
  const adjust = settings.hijriAdjustment;
  const boundaries = boundaryRows(settings, timeZone);

  return (
    <IonPage className="HijriDatePage">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/settings" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>Hijri date</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <section
            className="HijriDatePage__card"
            aria-label="Today's Hijri date"
          >
            <p className="HijriDatePage__caption">
              {dayStart === "maghrib" ? "Since Maghrib" : "Today"},{" "}
              {captionDate}
            </p>
            <p className="HijriDatePage__date" data-testid="hijri-date">
              {hijriDateLabel(today.date)}
            </p>
            <p
              className="HijriDatePage__arabic"
              lang="ar"
              dir="rtl"
              data-testid="hijri-date-arabic"
            >
              {arabicHijriDate(today.date)}
            </p>
            <div className="HijriDatePage__adjust">
              <IonButton
                fill="outline"
                shape="round"
                className="HijriDatePage__step"
                aria-label="One day earlier"
                data-testid="hijri-earlier"
                disabled={adjust <= -HIJRI_ADJUSTMENT_LIMIT}
                onClick={() => setSetting({ hijriAdjustment: adjust - 1 })}
              >
                −
              </IonButton>
              <div className="HijriDatePage__status">
                <span data-testid="hijri-adjust-status">
                  {adjustmentLabel(adjust)}
                </span>
                <span className="HijriDatePage__adjust-label">Adjust</span>
              </div>
              <IonButton
                fill="outline"
                shape="round"
                className="HijriDatePage__step"
                aria-label="One day later"
                data-testid="hijri-later"
                disabled={adjust >= HIJRI_ADJUSTMENT_LIMIT}
                onClick={() => setSetting({ hijriAdjustment: adjust + 1 })}
              >
                +
              </IonButton>
            </div>
          </section>

          {boundaries.length > 0 && (
            <>
              <h2 className="HijriDatePage__heading">Announcements</h2>
              <div data-testid="hijri-announcements">
                {boundaries.map((row) => (
                  <div key={row.key} className="HijriDatePage__boundary">
                    <p className="HijriDatePage__boundary-title">{row.title}</p>
                    <p className="HijriDatePage__boundary-detail">{row.detail}</p>
                    <div className="HijriDatePage__boundary-actions">
                      {row.otherDelta != null && (
                        <IonButton
                          fill="clear"
                          data-testid={`hijri-boundary-change-${row.key}`}
                          onClick={() =>
                            setSettings(
                              answerBoundary(settings, row.key, row.otherDelta!),
                              { quiet: true }
                            )
                          }
                        >
                          {row.otherLabel}
                        </IonButton>
                      )}
                      <IonButton
                        fill="clear"
                        data-testid={`hijri-boundary-clear-${row.key}`}
                        onClick={() =>
                          setSettings(clearBoundary(settings, row.key), { quiet: true })
                        }
                      >
                        Clear
                      </IonButton>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <h2 className="HijriDatePage__heading">Calendar</h2>
          <IonRadioGroup
            value={calendar}
            onIonChange={(event) =>
              setSetting({ hijriCalendar: event.detail.value as HijriCalendar })
            }
          >
            {HIJRI_CALENDARS.map((option) => (
              <IonItem key={option}>
                <IonRadio
                  slot="start"
                  value={option}
                  data-testid={`hijri-calendar-${option}`}
                />
                <IonLabel>
                  <h3>{hijriCalendarLabels[option].name}</h3>
                  <p>{hijriCalendarLabels[option].place}</p>
                </IonLabel>
              </IonItem>
            ))}
          </IonRadioGroup>

          <h2 className="HijriDatePage__heading">New day begins at</h2>
          <IonSegment
            className="HijriDatePage__segment"
            value={dayStart}
            aria-label="New day begins at"
            onIonChange={(event) =>
              setSetting({ hijriDayStart: event.detail.value as HijriDayStart })
            }
          >
            {HIJRI_DAY_STARTS.map((start) => (
              <IonSegmentButton key={start} value={start}>
                <IonLabel>{hijriDayStartLabels[start]}</IonLabel>
              </IonSegmentButton>
            ))}
          </IonSegment>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default HijriDatePage;
