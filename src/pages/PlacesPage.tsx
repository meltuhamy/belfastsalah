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
  IonPage,
  IonToolbar,
} from "@ionic/react";
import { add, arrowBack, navigate, optionsOutline } from "ionicons/icons";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import FullPageSpinner from "../components/FullPageSpinner";
import MethodLine from "../components/MethodLine";
import { useSettings } from "../lib/useSettings";
import { PrayerLocation } from "../lib/PrayerTimes";
import { chooseHome, currentIsSaved, foundAt, homeOf, placeSettings, savedPlaces } from "../lib/places";
import { placeLabel } from "../lib/placeLabels";
import { useFindNearby } from "../lib/useFindNearby";
import { AppSettings } from "../lib/settings";
import "./PlacesPage.css";

/** The link to a place's method screen; "current" for Current location's. */
export function placeHref(location: PrayerLocation | "current"): string {
  return `/settings/place/${encodeURIComponent(location)}`;
}

type Radio = "on" | "off" | "here";

// The radio's state is on the dot, not the row: Ionic copies a row's aria
// attributes inside once, when it first renders, and never again.
const RadioDot: React.FC<{ state: Radio; label: string }> = ({ state, label }) => (
  <span
    className={`PlacesPage__radio PlacesPage__radio--${state}`}
    role="radio"
    aria-checked={state === "on"}
    aria-label={label}
  />
);

/**
 * The Places screen (MEL-429), from Settings' "Location and Method" row:
 * Current location, then the reader's places, then "Add a place".
 *
 * Tapping a row makes it home: the place reminders, widgets and the home
 * screen use. Only the sliders button opens a place's method and Asr.
 *
 * When the phone is in one of the places, that place is listed straight
 * under Current location, whose row shrinks to its name: the place's own row
 * says everything, and its grey dot says home is there for now.
 */
const PlacesPage: React.FC = () => {
  const [settings, setSettings, hydrated] = useSettings();
  const findNearby = useFindNearby();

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
    <IonPage className="PlacesPage">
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
          <IonList data-testid="places-list" role="radiogroup" aria-label="Home: the place reminders and widgets use">
            <IonItem
              button
              detail={false}
              lines={hereIsSaved ? "none" : "full"}
              className={`PlacesPage__row${hereIsSaved ? " PlacesPage__row--compact" : ""}`}
              data-testid="place-row-current"
              onClick={() => void followPhone()}
            >
              <span slot="start" className="PlacesPage__start">
                <RadioDot state={home === "current" ? "on" : "off"} label="Current location" />
              </span>
              <IonLabel className="ion-text-wrap">
                <h2>
                  <IonIcon icon={navigate} className="PlacesPage__arrow" aria-hidden="true" />
                  Current location
                </h2>
                {!hereIsSaved && (
                  <p>
                    {here && hereSettings ? (
                      <>
                        {placeLabel(here)} ·{" "}
                        <MethodLine location={here} method={hereSettings.method} asrMethod={hereSettings.asrMethod} />
                      </>
                    ) : (
                      "Uses the nearest place with its own times"
                    )}
                  </p>
                )}
              </IonLabel>
              {!hereIsSaved && here && (
                <IonButton
                  slot="end"
                  fill="clear"
                  className="PlacesPage__sliders"
                  routerLink={placeHref("current")}
                  aria-label={`${placeLabel(here)} settings`}
                  data-testid="place-settings-current"
                  onClick={(event) => event.stopPropagation()}
                >
                  <IonIcon slot="icon-only" icon={optionsOutline} />
                </IonButton>
              )}
            </IonItem>
            {ordered.map((place) => {
              const radio: Radio =
                home === place.location ? "on" : home === "current" && here === place.location ? "here" : "off";
              return (
                <IonItem
                  key={place.location}
                  button
                  detail={false}
                  className="PlacesPage__row"
                  data-testid={`place-row-${place.location}`}
                  onClick={() => void save(chooseHome(settings, place.location))}
                >
                  <span slot="start" className="PlacesPage__start">
                    <RadioDot state={radio} label={placeLabel(place.location)} />
                  </span>
                  <IonLabel className="ion-text-wrap">
                    <h2>{placeLabel(place.location)}</h2>
                    <p>
                      <MethodLine location={place.location} method={place.method} asrMethod={place.asrMethod} />
                    </p>
                  </IonLabel>
                  <IonButton
                    slot="end"
                    fill="clear"
                    className="PlacesPage__sliders"
                    routerLink={placeHref(place.location)}
                    aria-label={`${placeLabel(place.location)} settings`}
                    data-testid={`place-settings-${place.location}`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <IonIcon slot="icon-only" icon={optionsOutline} />
                  </IonButton>
                </IonItem>
              );
            })}
          </IonList>
          <div className="PlacesPage__add">
            <IonButton fill="outline" routerLink="/settings/places/add" data-testid="add-place">
              <IonIcon slot="start" icon={add} />
              Add a place
            </IonButton>
          </div>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default PlacesPage;
