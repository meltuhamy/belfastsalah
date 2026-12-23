import React, { useEffect, useState } from "react";
import {
  IonHeader,
  IonToolbar,
  IonPage,
  IonContent,
  IonButton,
} from "@ionic/react";
import { useSettings } from "../lib/useSettings";
import { getDefaultSettings, AppSettings } from "../lib/settings";
import { PrayerLocation } from "../lib/PrayerTimes";
import { Theme } from "../lib/theme";
import SettingsList from "../components/SettingsList";
import { finishSetup } from "../lib/places";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import { SplashScreen } from "@capacitor/splash-screen";
import PageTitle from "../components/PageTitle";

type Props = {
  /**
   * Setup keeps its answers local until Done, but a theme you cannot see is
   * not a theme you can choose, so this one is reported as it changes and
   * applied straight away.
   */
  onThemePreview: (newTheme: Theme) => void;
};

const SetupPage: React.FC<Props> = ({ onThemePreview }) => {
  useEffect(() => {
    SplashScreen.hide();
  }, []);

  // Setup shows the same list the settings screen does, so there is nothing
  // here that needs its own layout - only the starting values and the button
  // that commits them.
  const [inputSettings, setInputSettings] = useState<AppSettings>(() => ({
    ...getDefaultSettings(),
    location: PrayerLocation.London,
  }));
  const [, setAppSettings] = useSettings();

  // Functional update: this screen re-renders every second off the app's
  // ticker, so reading inputSettings from the render closure left a window
  // where an update could be written on top of a stale snapshot.
  const setSetting = (o: Partial<AppSettings>) =>
    setInputSettings((previous) => ({ ...previous, ...o }));

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <PageTitle>Set up</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent class="ion-padding">
        <CenteredMaxWidthContainer>
          <SettingsList
            settings={inputSettings}
            onNotifyChange={(notify) => setSetting({ notify })}
            onLocationChange={(location, asrMethod, nearby) =>
              // Found by "Nearest to me": home follows the phone from then
              // on (MEL-429). Chosen from the list: that place, fixed.
              setSetting(
                nearby
                  ? { location, asrMethod, home: "current", currentPlace: location }
                  : { location, asrMethod, home: undefined, currentPlace: null }
              )
            }
            onAsrMethodChange={(asrMethod) => setSetting({ asrMethod })}
            onThemeChange={(theme) => {
              setSetting({ theme });
              onThemePreview(theme);
            }}
            onTimeFormatChange={(timeFormat) => setSetting({ timeFormat })}
            onShowTimesInDeviceZoneChange={(showTimesInDeviceZone) =>
              setSetting({ showTimesInDeviceZone, timeZoneNoticeSeen: true })
            }
          />
          <IonButton
            className="ion-margin-top"
            expand="block"
            onClick={() => setAppSettings(finishSetup(inputSettings))}
          >
            Done
          </IonButton>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default SetupPage;
