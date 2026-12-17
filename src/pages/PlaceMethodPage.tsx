import React from "react";
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonPage,
  IonToolbar,
  useIonRouter,
} from "@ionic/react";
import { Redirect, useParams } from "react-router-dom";
import { arrowBack } from "ionicons/icons";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import FullPageSpinner from "../components/FullPageSpinner";
import { useSettings } from "../lib/useSettings";
import { AsrMethod, PrayerLocation } from "../lib/PrayerTimes";
import { isKnownLocation } from "../lib/PrayerTimeData";
import { CALCULATED_METHODS, MethodId, methodDetail, officialSource } from "../lib/calculationMethods";
import { homeOf, placeSettings, removePlace, savedPlaces, setPlaceSettings } from "../lib/places";
import { placeName } from "../lib/placeLabels";
import "../components/PlacesUI.css";
import "./PlaceMethodPage.css";

/** One method: a radio, its name and angles, and Official for the place's own. */
const MethodChoice: React.FC<{
  id: MethodId;
  chosen: MethodId;
  name: string;
  detail?: string;
  official?: boolean;
  onPick: () => void;
}> = ({ id, chosen, name, detail, official, onPick }) => (
  <button
    type="button"
    role="radio"
    aria-checked={id === chosen}
    className="PlaceMethodPage__choice"
    data-testid={`method-${id}`}
    onClick={onPick}
  >
    <span className={`pl-radio${id === chosen ? " pl-radio--on" : ""}`} aria-hidden="true" />
    <span className="PlaceMethodPage__choice-text">
      <span className="pl-title">{name}</span>
      {detail && <span className="pl-sub">{detail}</span>}
    </span>
    {official && <span className="pl-badge">Official</span>}
  </button>
);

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

  const change = (update: { method?: MethodId; asrMethod?: AsrMethod }) =>
    setSettings(setPlaceSettings(settings, location, update));

  return (
    <IonPage className="PlaceMethodPage places-ui">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/settings/places" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>{placeName(location)}</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          {!saved && (
            <p className="PlaceMethodPage__note" data-testid="adds-place-note">
              Changing these adds {placeName(location)} to your places, so they apply whenever you're here.
            </p>
          )}
          <div role="radiogroup" aria-label="Method">
            <div className="pl-header">Recommended</div>
            <MethodChoice
              id="official"
              chosen={method}
              name={officialSource(location)}
              official
              onPick={() => void change({ method: "official" })}
            />
            <div className="pl-header">Or calculate with</div>
            {CALCULATED_METHODS.map((m) => (
              <MethodChoice
                key={m.id}
                id={m.id}
                chosen={method}
                name={m.name}
                detail={methodDetail(m.id)}
                onPick={() => void change({ method: m.id })}
              />
            ))}
          </div>
          <div className="pl-header PlaceMethodPage__asr-header">Asr</div>
          <div
            role="radiogroup"
            aria-label="Asr"
            className="PlaceMethodPage__asr"
            data-testid="asr-switch"
            data-value={place.asrMethod}
          >
            {([AsrMethod.Shafi, AsrMethod.Hanafi] as const).map((asr) => (
              <button
                key={asr}
                type="button"
                role="radio"
                aria-checked={place.asrMethod === asr}
                className={place.asrMethod === asr ? "PlaceMethodPage__asr--on" : undefined}
                data-testid={asr === AsrMethod.Shafi ? "asr-standard" : "asr-hanafi"}
                onClick={() => void change({ asrMethod: asr })}
              >
                {asr === AsrMethod.Shafi ? "Standard" : "Hanafi"}
              </button>
            ))}
          </div>
          <p className="PlaceMethodPage__note">Hanafi puts Asr later: when a shadow is twice an object's length.</p>
          {canRemove && (
            <button
              type="button"
              className="PlaceMethodPage__remove"
              data-testid="remove-place"
              onClick={async () => {
                await setSettings(removePlace(settings, location));
                if (router.canGoBack()) router.goBack();
                else router.push("/settings/places", "back");
              }}
            >
              Remove {placeName(location)} from your places
            </button>
          )}
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default PlaceMethodPage;
