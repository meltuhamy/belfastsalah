import React, { useMemo, useState } from "react";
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
  IonSearchbar,
  IonToolbar,
  useIonRouter,
} from "@ionic/react";
import { arrowBack, checkmark } from "ionicons/icons";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import FullPageSpinner from "../components/FullPageSpinner";
import { useSettings } from "../lib/useSettings";
import { addPlace, savedPlaces } from "../lib/places";
import { countries, countryName, placesIn, searchPlaces, type PlaceResult } from "../lib/placeSearch";
import "./AddPlacePage.css";

/**
 * "Add a place" (MEL-429): every place with its own authority's times, found
 * by name, region or country, or listed by country. Adding one does not make
 * it home; it is there to choose, and in the month view's chips.
 */
const AddPlacePage: React.FC = () => {
  const [settings, setSettings, hydrated] = useSettings();
  const router = useIonRouter();
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState<string | null>(null);
  const allCountries = useMemo(() => countries(), []);

  const results: Array<PlaceResult> = useMemo(() => {
    if (country !== null && query === countryName(country)) return placesIn(country);
    return searchPlaces(query);
  }, [query, country]);

  if (!hydrated || settings == null) return <FullPageSpinner />;
  const added = new Set(savedPlaces(settings).map((p) => p.location));

  const choose = async (result: PlaceResult) => {
    if (!added.has(result.location)) await setSettings(addPlace(settings, result.location));
    if (router.canGoBack()) router.goBack();
    else router.push("/settings/places", "back");
  };

  return (
    <IonPage className="AddPlacePage">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/settings/places" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>Add a place</PageTitle>
        </IonToolbar>
        <IonToolbar>
          <IonSearchbar
            value={query}
            debounce={0}
            placeholder="City or country"
            data-testid="place-search"
            onIonInput={(event) => setQuery(event.detail.value ?? "")}
          />
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          {query.trim() === "" ? (
            <>
              <p className="AddPlacePage__hint">Try Jeddah, Almaty or Cairo, or choose a country.</p>
              <div className="AddPlacePage__countries" data-testid="place-countries">
                {allCountries.map(({ code, name }) => (
                  <button
                    key={code}
                    type="button"
                    className="AddPlacePage__country"
                    onClick={() => {
                      setCountry(code);
                      setQuery(name);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </>
          ) : results.length === 0 ? (
            <p className="AddPlacePage__hint">No places match "{query}".</p>
          ) : (
            <IonList data-testid="place-results">
              {results.map((result) => (
                <IonItem
                  key={result.location}
                  button
                  detail={false}
                  data-testid={`place-result-${result.location}`}
                  onClick={() => void choose(result)}
                >
                  <IonLabel className="ion-text-wrap">
                    <h2>
                      {result.name}
                      {result.region ? `, ${result.region}` : ""}
                      <span className="AddPlacePage__cc"> {countryName(result.country)}</span>
                    </h2>
                    <p>{result.source}</p>
                  </IonLabel>
                  {added.has(result.location) && (
                    <IonIcon slot="end" icon={checkmark} aria-label="Added" color="primary" />
                  )}
                </IonItem>
              ))}
            </IonList>
          )}
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default AddPlacePage;
