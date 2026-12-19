import React from "react";
import { IonIcon, IonItem, IonLabel } from "@ionic/react";
import { homeOutline } from "ionicons/icons";
import { AppSettings } from "../lib/settings";
import { followedName, homeOf } from "../lib/places";
import { placeLabel } from "../lib/placeLabels";
import MethodLine from "./MethodLine";
import "./PlacesUI.css";

/**
 * Settings' location and method row (MEL-429): home's name, its method and
 * its Asr, opening the Places screen.
 */
const LocationMethodRow: React.FC<{ settings: AppSettings; href: string }> = ({ settings, href }) => {
  if (settings.location === null) return null;
  const following = homeOf(settings) === "current";
  return (
    <IonItem
      routerLink={href}
      detail={true}
      className="places-ui LocationMethodRow"
      aria-label="Location and method"
      data-testid="location-method-row"
    >
      <IonIcon icon={homeOutline} slot="start" />
      <IonLabel className="ion-text-wrap">
        <span className="LocationMethodRow__title" data-testid="home-name">
          {following ? `Current location · ${followedName(settings.location)}` : placeLabel(settings.location)}
        </span>
        <span data-testid="home-method">
          <MethodLine
            location={settings.location}
            method={settings.method}
            asrMethod={settings.asrMethod}
            className="LocationMethodRow__method"
          />
        </span>
      </IonLabel>
    </IonItem>
  );
};

export default LocationMethodRow;
