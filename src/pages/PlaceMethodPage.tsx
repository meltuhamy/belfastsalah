import React, { useEffect, useState } from "react";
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
import { AsrMethod, PrayerLocation, defaultAsr } from "../lib/PrayerTimes";
import { authorityPlace, isKnownLocation } from "../lib/PrayerTimeData";
import { SAME_AS_METHOD } from "../lib/authoritySource";
import { CALCULATED_METHODS, MethodId, methodDetail, officialSource } from "../lib/calculationMethods";
import { homeOf, placeSettings, removePlace, savePlaceSettings, savedPlaces } from "../lib/places";
import { officialBadge, placeName } from "../lib/placeLabels";
import AsrSwitch from "../components/AsrSwitch";
import "../components/PlacesUI.css";
import "./PlaceMethodPage.css";

/** One method: a radio, its name and angles, and Official for the place's own. */
const MethodChoice: React.FC<{
  id: MethodId;
  chosen: MethodId;
  name: string;
  detail?: string;
  /** The badge on the place's own times: "Official", or "Calculated" for the UK's cities. */
  official?: string;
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
    {official && <span className="pl-badge">{official}</span>}
  </button>
);

/**
 * A place's method and Asr (MEL-429), from its sliders button on the Places
 * screen. Nothing changes until Save; back leaves them as they were.
 * `/settings/place/current` is Current location's city, which has no
 * settings of its own: saving something other than its official times adds
 * it to the places.
 */
const PlaceMethodPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [settings, setSettings, hydrated] = useSettings();
  const router = useIonRouter();
  const [draft, setDraft] = useState<{ method: MethodId; asrMethod: AsrMethod } | null>(null);
  // A fresh draft each time the screen is for another place.
  useEffect(() => setDraft(null), [id]);

  if (!hydrated || settings == null) return <FullPageSpinner />;

  const isCurrent = id === "current";
  const location = (isCurrent ? settings.currentPlace : decodeURIComponent(id)) as PrayerLocation | null;
  if (location == null || !isKnownLocation(location)) return <Redirect to="/settings/places" />;

  const saved = savedPlaces(settings).some((p) => p.location === location);
  const place = placeSettings(settings, location);
  const stored = { method: place.method ?? "official", asrMethod: place.asrMethod };
  const chosen = draft ?? stored;
  const method = chosen.method;
  const changed = chosen.method !== stored.method || chosen.asrMethod !== stored.asrMethod;
  const canRemove = saved && homeOf(settings) !== location;
  // A method-only place's official times are a method's (a UK city's the Moonsighting Committee's): not listed twice.
  const sameAsOfficial = SAME_AS_METHOD[authorityPlace(location)?.authority ?? ""] ?? null;

  const change = (update: { method?: MethodId; asrMethod?: AsrMethod }) => setDraft({ ...chosen, ...update });
  const leave = () => {
    setDraft(null);
    if (router.canGoBack()) router.goBack();
    else router.push("/settings/places", "back");
  };
  const save = async () => {
    await setSettings(savePlaceSettings(settings, location, chosen));
    leave();
  };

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
          <IonButtons slot="end">
            <IonButton strong color="primary" className="PlaceMethodPage__save" disabled={!changed} data-testid="save-place" onClick={() => void save()}>
              Save
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <div role="radiogroup" aria-label="Method">
            <div className="pl-header">Recommended</div>
            <MethodChoice
              id="official"
              chosen={method}
              name={officialSource(location)}
              official={officialBadge(location)}
              onPick={() => change({ method: "official" })}
            />
            <div className="pl-header">Or calculate with</div>
            {CALCULATED_METHODS.filter((m) => m.id !== sameAsOfficial).map((m) => (
              <MethodChoice
                key={m.id}
                id={m.id}
                chosen={method}
                name={m.name}
                detail={methodDetail(m.id)}
                onPick={() => change({ method: m.id })}
              />
            ))}
          </div>
          <AsrSwitch asrMethod={chosen.asrMethod} defaultAsr={defaultAsr(location)} onChange={(asrMethod) => change({ asrMethod })} />
          {canRemove && (
            <button
              type="button"
              className="PlaceMethodPage__remove"
              data-testid="remove-place"
              onClick={async () => {
                await setSettings(removePlace(settings, location));
                leave();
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
