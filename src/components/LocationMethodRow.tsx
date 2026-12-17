import React from "react";
import { IonIcon, IonItem, IonLabel } from "@ionic/react";
import { map } from "ionicons/icons";
import { AppSettings } from "../lib/settings";
import { homeOf } from "../lib/places";
import { placeLabel } from "../lib/placeLabels";
import MethodLine from "./MethodLine";

/**
 * Settings' "Location and Method" row (MEL-429): home's name, its method and
 * its Asr, opening the Places screen.
 */
const LocationMethodRow: React.FC<{ settings: AppSettings; href: string }> = ({ settings, href }) => {
  if (settings.location === null) return null;
  const following = homeOf(settings) === "current";
  return (
    <IonItem routerLink={href} detail={true} data-testid="location-method-row">
      <IonIcon icon={map} slot="start" />
      <IonLabel className="ion-text-wrap">
        <p className="settings-list__overline">Location and Method</p>
        <h2 data-testid="home-name">
          {following ? `Current location · ${placeLabel(settings.location)}` : placeLabel(settings.location)}
        </h2>
        <p data-testid="home-method">
          <MethodLine location={settings.location} method={settings.method} asrMethod={settings.asrMethod} />
        </p>
      </IonLabel>
    </IonItem>
  );
};

export default LocationMethodRow;
