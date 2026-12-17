import React from "react";
import {
  IonHeader,
  IonToolbar,
  IonPage,
  IonContent,
  IonButtons,
  IonButton,
  IonIcon,
} from "@ionic/react";
import { home } from "ionicons/icons";
import { useSettings } from "../lib/useSettings";
import FullPageSpinner from "../components/FullPageSpinner";
import SettingsList from "../components/SettingsList";
import { AppSettings } from "../lib/settings";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";

const SettingsTab: React.FC = () => {
  const [settings, setNewSettings] = useSettings();
  if (settings == null) {
    return <FullPageSpinner />;
  }
  const setSetting = (o: Partial<AppSettings>) =>
    setNewSettings({ ...settings, ...o });

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <PageTitle>Settings</PageTitle>
          <IonButtons slot="primary">
            <IonButton routerLink="/" routerDirection="back" aria-label="Home">
              <IonIcon slot="icon-only" icon={home} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <SettingsList
            settings={settings}
            onNotifyChange={(notify) => setSetting({ notify })}
            notificationSettingsHref="/settings/notifications"
            onLocationChange={(location, asrMethod) =>
              setSetting({ location, asrMethod })
            }
            placesHref="/settings/places"
            onAsrMethodChange={(asrMethod) => setSetting({ asrMethod })}
            onThemeChange={(theme) => setSetting({ theme })}
            onTimeFormatChange={(timeFormat) => setSetting({ timeFormat })}
            onShowTimesInDeviceZoneChange={(showTimesInDeviceZone) =>
              // Choosing here answers the home screen prompt too, so it does
              // not turn up later asking a question already settled.
              setSetting({ showTimesInDeviceZone, timeZoneNoticeSeen: true })
            }
            onHijriDatesChange={(hijriDates) => setSetting({ hijriDates })}
            hijriDateHref="/settings/hijri"
          />
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default SettingsTab;
