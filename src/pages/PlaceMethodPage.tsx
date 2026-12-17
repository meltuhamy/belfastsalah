import React from "react";
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonRadio,
  IonRadioGroup,
  IonSegment,
  IonSegmentButton,
  IonToolbar,
  useIonRouter,
} from "@ionic/react";
import { Redirect, useParams } from "react-router-dom";
import { arrowBack } from "ionicons/icons";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import FullPageSpinner from "../components/FullPageSpinner";
import { useSettings } from "../lib/useSettings";
import supportsHanafiAsr, { AsrMethod, PrayerLocation } from "../lib/PrayerTimes";
import { isKnownLocation } from "../lib/PrayerTimeData";
import { CALCULATED_METHODS, MethodId, methodDetail, officialSource } from "../lib/calculationMethods";
import { homeOf, placeSettings, removePlace, savedPlaces, setPlaceSettings } from "../lib/places";
import { placeLabel, placeName } from "../lib/placeLabels";
import "./PlaceMethodPage.css";

/**
 * A place's method and Asr (MEL-429), from its sliders button on the Places
 * screen. `/settings/place/current` is Current location's city, which has
 * no settings of its own: changing them adds it to the places.
 */
const PlaceMethodPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [settings, setSettings, hydrated] = useSettings();
  const router = useIonRouter();

  if (!hydrated || settings == null) return <FullPageSpinner />;

  const isCurrent = id === "current";
  const location = (isCurrent ? settings.currentPlace : decodeURIComponent(id)) as PrayerLocation | null;
  if (location == null || !isKnownLocation(location)) return <Redirect to="/settings/places" />;

  const saved = savedPlaces(settings).some((p) => p.location === location);
  const place = placeSettings(settings, location);
  const method = place.method ?? "official";
  const canRemove = saved && homeOf(settings) !== location;
  const hanafiAvailable = supportsHanafiAsr(location, method);

  const change = (update: { method?: MethodId; asrMethod?: AsrMethod }) =>
    setSettings(setPlaceSettings(settings, location, update));

  return (
    <IonPage className="PlaceMethodPage">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/settings/places" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>{placeLabel(location)}</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          {!saved && (
            <p className="PlaceMethodPage__note" data-testid="adds-place-note">
              Changing these adds {placeName(location)} to your places, so they apply whenever you're here.
            </p>
          )}
          <IonList>
            <IonRadioGroup
              value={method}
              onIonChange={(event) => void change({ method: event.detail.value as MethodId })}
            >
              <IonListHeader>
                <IonLabel>Recommended</IonLabel>
              </IonListHeader>
              <IonItem data-testid="method-official">
                <IonRadio value="official" justify="space-between">
                  <IonLabel className="ion-text-wrap">
                    <h2>
                      {officialSource(location)}
                      <span className="OfficialBadge">Official</span>
                    </h2>
                    <p>The times {placeName(location)}'s mosques follow</p>
                  </IonLabel>
                </IonRadio>
              </IonItem>
              <IonListHeader>
                <IonLabel>Or calculate with</IonLabel>
              </IonListHeader>
              {CALCULATED_METHODS.map((m) => (
                <IonItem key={m.id} data-testid={`method-${m.id}`}>
                  <IonRadio value={m.id} justify="space-between">
                    <IonLabel className="ion-text-wrap">
                      <h2>{m.name}</h2>
                      <p>{methodDetail(m.id)}</p>
                    </IonLabel>
                  </IonRadio>
                </IonItem>
              ))}
            </IonRadioGroup>
          </IonList>
          <h2 className="PlaceMethodPage__heading">Asr</h2>
          {hanafiAvailable ? (
            <>
              <IonSegment
                className="PlaceMethodPage__asr"
                value={place.asrMethod}
                data-testid="asr-switch"
                onIonChange={(event) => void change({ asrMethod: event.detail.value as AsrMethod })}
              >
                <IonSegmentButton value={AsrMethod.Shafi} data-testid="asr-standard">
                  <IonLabel>Standard</IonLabel>
                </IonSegmentButton>
                <IonSegmentButton value={AsrMethod.Hanafi} data-testid="asr-hanafi">
                  <IonLabel>Hanafi</IonLabel>
                </IonSegmentButton>
              </IonSegment>
              <p className="PlaceMethodPage__note">
                Hanafi puts Asr later: when a shadow is twice an object's length.
              </p>
            </>
          ) : (
            <p className="PlaceMethodPage__note" data-testid="asr-official-only">
              {officialSource(location)} gives one Asr, Standard. Choose a calculation method for Hanafi.
            </p>
          )}
          {canRemove && (
            <div className="PlaceMethodPage__remove">
              <IonButton
                fill="clear"
                color="danger"
                data-testid="remove-place"
                onClick={async () => {
                  await setSettings(removePlace(settings, location));
                  if (router.canGoBack()) router.goBack();
                  else router.push("/settings/places", "back");
                }}
              >
                Remove {placeName(location)} from your places
              </IonButton>
            </div>
          )}
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default PlaceMethodPage;
