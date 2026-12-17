import React, { useMemo, useState } from "react";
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
import { useSettings } from "../lib/useSettings";
import { addPlace, savedPlaces } from "../lib/places";
import { countries, countryName, placesIn, searchPlaces, type PlaceResult } from "../lib/placeSearch";
import "../components/PlacesUI.css";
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
    <IonPage className="AddPlacePage places-ui">
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonButton routerLink="/settings/places" routerDirection="back" aria-label="Back">
              <IonIcon slot="icon-only" icon={arrowBack} />
            </IonButton>
          </IonButtons>
          <PageTitle>Add a place</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <div className="AddPlacePage__search">
            <label className="AddPlacePage__field" data-testid="place-search">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
              </svg>
              <input
                value={query}
                placeholder="Search for a city"
                aria-label="Search for a city"
                autoComplete="off"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
          {results.map((result) => (
            <button
              key={result.location}
              type="button"
              className="AddPlacePage__result"
              data-testid={`place-result-${result.location}`}
              onClick={() => void choose(result)}
            >
              <span className="pl-title">
                {result.name}
                {result.region ? `, ${result.region}` : ""} <span className="pl-sub">{result.country}</span>
                {added.has(result.location) && <span className="AddPlacePage__added"> · Added</span>}
              </span>
              <span className="pl-sub">{result.source}</span>
            </button>
          ))}
          {query.trim() !== "" && results.length === 0 && (
            <p className="AddPlacePage__hint">No places match "{query}".</p>
          )}
          {query.trim() === "" && (
            <>
              <p className="AddPlacePage__hint">Try Jeddah, Almaty or Cairo.</p>
              <div className="pl-header">Or by country</div>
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
          )}
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

export default AddPlacePage;
