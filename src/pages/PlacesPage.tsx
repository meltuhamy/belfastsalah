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
import { arrowBack } from "ionicons/icons";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import FullPageSpinner from "../components/FullPageSpinner";
import MethodLine from "../components/MethodLine";
import { useSettings } from "../lib/useSettings";
import { PrayerLocation } from "../lib/PrayerTimes";
import { chooseHome, currentIsSaved, followedDetail, foundAt, homeOf, placeSettings, savedPlaces } from "../lib/places";
import { placeLabel, placeName } from "../lib/placeLabels";
import { useFindNearby } from "../lib/useFindNearby";
import { AppSettings } from "../lib/settings";
import "../components/PlacesUI.css";
import "./PlacesPage.css";

/** The link to a place's method screen; "current" for Current location's. */
export function placeHref(location: PrayerLocation | "current"): string {
  return `/settings/place/${encodeURIComponent(location)}`;
}

type Radio = "on" | "off" | "here";

const RadioDot: React.FC<{ state: Radio }> = ({ state }) => (
  <span className={`pl-radio pl-radio--${state} PlacesPage__radio--${state}`} aria-hidden="true" />
);

/** The sliders: a place's method and Asr. */
const SlidersIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </svg>
);

type RowProps = {
  testId: string;
  title: string;
  radio: Radio;
  checked: boolean;
  details?: React.ReactNode;
  onChoose: () => void;
  settingsHref?: string;
  settingsLabel?: string;
};

/** One row: a radio for home over the whole row, and the sliders on the right. */
const PlaceRow: React.FC<RowProps> = ({ testId, title, radio, checked, details, onChoose, settingsHref, settingsLabel }) => {
  const router = useIonRouter();
  return (
    <div className="PlacesPage__row" data-testid={`place-row-${testId}`}>
      <button type="button" role="radio" aria-checked={checked} className="PlacesPage__choose" onClick={onChoose}>
        <RadioDot state={radio} />
        <span className="PlacesPage__text">
          <span className="pl-title">{title}</span>
          {details}
        </span>
      </button>
      {settingsHref && (
        <button
          type="button"
          className="PlacesPage__sliders"
          aria-label={settingsLabel}
          data-testid={`place-settings-${testId}`}
          onClick={() => router.push(settingsHref)}
        >
          <SlidersIcon />
        </button>
      )}
    </div>
  );
};

/**
 * The Places screen (MEL-429), from Settings' "Location and Method" row:
 * Current location, then the reader's places, then "Add a place".
 *
 * Tapping a row makes it home: the place reminders, widgets and the home
 * screen use. Only the sliders button opens a place's method and Asr.
 *
 * When the phone is in one of the places, that place is listed straight
 * under Current location, which says it is using it: the place's own row
 * has its settings, and its grey dot says home is there for now.
 */
const PlacesPage: React.FC = () => {
  const [settings, setSettings, hydrated] = useSettings();
  const findNearby = useFindNearby();
  const router = useIonRouter();

  if (!hydrated || settings == null) return <FullPageSpinner />;

  const save = (next: AppSettings) => setSettings(next);
  const home = homeOf(settings);
  const here = settings.currentPlace ?? null;
  const hereIsSaved = currentIsSaved(settings);
  const places = savedPlaces(settings);
  // The place the phone is in goes first, under Current location.
  const ordered = hereIsSaved
    ? [places.find((p) => p.location === here)!, ...places.filter((p) => p.location !== here)]
    : places;

  const followPhone = async () => {
    // Already following the phone: nothing to look up again.
    if (home === "current") return;
    // Where the phone last was, at once, when it has been found before.
    let next = settings.currentPlace ? chooseHome(settings, "current") : settings;
    if (next !== settings) await save(next);
    // Then wherever it is now. Not found the first time: home stays put.
    const found = await findNearby();
    if (found) {
      next = foundAt(chooseHome(next, "current"), found);
      await save(next);
    }
  };

  const hereSettings = here ? placeSettings(settings, here) : null;


  return (
    <IonPage className="PlacesPage places-ui">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/settings" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>Places</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <div data-testid="places-list" role="radiogroup" aria-label="Home: the place reminders and widgets use">
            <PlaceRow
              testId="current"
              title={here ? `Current location · ${followedDetail(here)}` : "Current location"}
              radio={home === "current" ? "on" : "off"}
              checked={home === "current"}
              onChoose={() => void followPhone()}
              details={
                hereIsSaved && here ? (
                  <span className="pl-sub" data-testid="current-uses">Using {placeName(here)}, below</span>
                ) : here && hereSettings ? (
                  <MethodLine location={here} method={hereSettings.method} asrMethod={hereSettings.asrMethod} />
                ) : (
                  <span className="pl-sub">Uses the nearest place with its own times</span>
                )
              }
              settingsHref={!hereIsSaved && here ? placeHref("current") : undefined}
              settingsLabel={here ? `Method for ${placeLabel(here)}` : undefined}
            />
            {ordered.map((place) => (
              <PlaceRow
                key={place.location}
                testId={place.location}
                title={placeLabel(place.location)}
                radio={home === place.location ? "on" : home === "current" && here === place.location ? "here" : "off"}
                checked={home === place.location}
                onChoose={() => home !== place.location && void save(chooseHome(settings, place.location))}
                details={<MethodLine location={place.location} method={place.method} asrMethod={place.asrMethod} />}
                settingsHref={placeHref(place.location)}
                settingsLabel={`Method for ${placeLabel(place.location)}`}
              />
            ))}
          </div>
          <button
            type="button"
            className="PlacesPage__add"
            data-testid="add-place"
            onClick={() => router.push("/settings/places/add")}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add a place
          </button>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default PlacesPage;
