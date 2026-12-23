import React, { useEffect, useState } from "react";
import { moveHomeTo } from "../lib/places";
import {
  IonBackButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonToolbar,
} from "@ionic/react";
import { calendarOutline } from "ionicons/icons";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import { useSettings } from "../lib/useSettings";
import { timetableZoneFor } from "../lib/PrayerTimeData";
import { PrayerLocation } from "../lib/PrayerTimes";
import {
  DebugPreset,
  debugPresets,
  parseWallClock,
  pinDebugMoment,
  previewMarkerLabel,
  usePinnedAt,
} from "../lib/debugDayPreview";
import "./DayPreviewPage.css";

/**
 * Preview a day, a screen of the debug menu (DebugSettings).
 *
 * The same pin as `belfastsalah://debug/at`, which does nothing until debug
 * mode is on. Opened from the menu once it is; the row below is that entry.
 */
export const DayPreviewMenuRow: React.FC = () => {
  const at = usePinnedAt();
  const [settings] = useSettings();
  const zone = timetableZoneFor(settings?.location ?? null);
  return (
    <IonItem
      routerLink="/settings/debug/day"
      detail={true}
      data-testid="debug-preview-day"
    >
      <IonIcon icon={calendarOutline} slot="start" />
      <IonLabel>
        <h3>Preview a day</h3>
        <p>
          {at == null
            ? "The app and the widgets, on a chosen day"
            : previewMarkerLabel(at, zone)}
        </p>
      </IonLabel>
    </IonItem>
  );
};

const DayPreviewPage: React.FC = () => {
  const [settings, setSettings] = useSettings();
  const at = usePinnedAt();
  const location = settings?.location ?? PrayerLocation.London;
  const asrMethod = settings?.asrMethod;
  const zone = timetableZoneFor(location);
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [presets, setPresets] = useState<Array<DebugPreset>>([]);

  useEffect(() => {
    if (asrMethod == null) return;
    let live = true;
    void debugPresets(location, asrMethod).then((next) => {
      if (live) setPresets(next);
    });
    return () => {
      live = false;
    };
  }, [location, asrMethod]);

  const apply = () => {
    const parsed = parseWallClock(draft, zone);
    if (parsed == null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    void pinDebugMoment(parsed);
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/settings" />
          </IonButtons>
          <PageTitle>Preview a day</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <IonList data-testid="debug-day-preview">
            <IonItem lines="none" className="settings-list__note-item">
              <p className="settings-list__note">
                {at == null
                  ? "Showing the real time. Reminders stay on the real clock."
                  : `${previewMarkerLabel(at, zone)}. Reminders stay on the real clock.`}
              </p>
            </IonItem>
            {presets.map((preset) => (
              <IonItem
                key={preset.id}
                button
                detail={false}
                data-testid={`preview-preset-${preset.id}`}
                onClick={() => {
                  void (async () => {
                    if (
                      preset.location != null &&
                      settings != null &&
                      settings.location !== preset.location
                    ) {
                      await setSettings(
                        moveHomeTo(settings, preset.location),
                        { quiet: true }
                      );
                    }
                    await pinDebugMoment(preset.at);
                  })();
                }}
              >
                <IonLabel className="ion-text-wrap">
                  <h3>{preset.label}</h3>
                </IonLabel>
              </IonItem>
            ))}
            <IonItem>
              <IonLabel position="stacked">Date and time</IonLabel>
              <input
                data-testid="preview-day-input"
                className="DayPreview__input"
                aria-label="Date and time"
                placeholder="2027-03-08T18:30"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setInvalid(false);
                }}
              />
            </IonItem>
            {invalid && (
              <IonItem lines="none" className="settings-list__note-item">
                <p className="settings-list__note" data-testid="preview-day-error">
                  Use a time like 2027-03-08T18:30
                </p>
              </IonItem>
            )}
            <IonItem
              button
              detail={false}
              data-testid="preview-day-apply"
              onClick={apply}
            >
              <IonLabel>
                <h3>Preview this moment</h3>
              </IonLabel>
            </IonItem>
            <IonItem
              button
              detail={false}
              disabled={at == null}
              data-testid="preview-day-clear"
              onClick={() => void pinDebugMoment(null)}
            >
              <IonLabel>
                <h3>Use the real time</h3>
              </IonLabel>
            </IonItem>
          </IonList>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default DayPreviewPage;
