import React, { useEffect, useMemo, useState } from "react";
import { moveHomeTo } from "../lib/places";
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonSearchbar,
  IonToolbar,
} from "@ionic/react";
import { checkmark, locateOutline, navigateOutline } from "ionicons/icons";
import { AUTHORITIES, places, type IndexedPlace } from "prayer-places";
import CenteredMaxWidthContainer from "../components/CenteredMaxWidthContainer";
import PageTitle from "../components/PageTitle";
import { useSettings } from "../lib/useSettings";
import { PrayerLocation } from "../lib/PrayerTimeData";
import { nearestPlaceTo, placeAt, NEARBY_KM, type NearbyResult } from "../lib/nearbyPlace";
import {
  FAKE_LOCATION_PRESETS,
  setFakeLocation,
  useFakeLocation,
  type FakeLocation,
} from "../lib/debugLocation";

/** At most this many search results, so typing stays quick on a phone. */
const MAX_RESULTS = 60;

function authorityName(authority: string): string {
  return AUTHORITIES[authority]?.name ?? authority;
}

/** What "Nearest to me" would find at a point, in a line. */
function nearestLine(result: NearbyResult): string {
  switch (result.kind) {
    case "found":
      return `Finds ${result.place.name} (${result.place.country}), ${Math.round(result.distanceKm)} km · ${authorityName(result.place.authority)}`;
    case "none":
      return result.nearest
        ? `Finds nothing: nearest is ${result.nearest.name} (${result.nearest.country}), ${Math.round(result.distanceKm!)} km`
        : "Finds nothing";
    default:
      return "";
  }
}

/** Lower case, without accents, for matching "kokshetau" to "Kökşetau". */
function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ı/g, "i")
    .toLowerCase();
}

type Searchable = { place: IndexedPlace; text: string };

/**
 * The debug menu's Places screen: try "Nearest to me" from anywhere, and
 * jump to any of prayer-places' places.
 *
 * - A pretend location (debugLocation.ts) stands in for the phone's in the
 *   real "Nearest to me" flow, alerts and all, until it is cleared or debug
 *   mode is turned off.
 * - Every place can be chosen directly, by name, region, country code or
 *   authority, to check its times without knowing where it is.
 */
const PlacesDebugPage: React.FC = () => {
  const [settings, setSettings] = useSettings();
  const fake = useFakeLocation();
  const [query, setQuery] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  // What the app would find there: in Turkey, the district's place.
  const [fakeResult, setFakeResult] = useState<NearbyResult | null>(null);
  useEffect(() => {
    let live = true;
    if (fake) void placeAt(fake.latitude, fake.longitude).then((result) => live && setFakeResult(result));
    else setFakeResult(null);
    return () => {
      live = false;
    };
  }, [fake]);

  const index = useMemo<Array<Searchable>>(
    () =>
      places.map((place) => ({
        place,
        text: fold(
          [place.name, place.local, place.region, place.country, place.authority, place.key].join(" ")
        ),
      })),
    []
  );

  const results = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    return index
      .filter(({ text }) => words.every((word) => text.includes(word)))
      .slice(0, MAX_RESULTS)
      .map(({ place }) => place);
  }, [index, query]);

  const choosePlace = async (place: IndexedPlace) => {
    if (!settings) return;
    const location = place.id as PrayerLocation;
    await setSettings(moveHomeTo(settings, location));
  };

  const pretend = (point: FakeLocation) => void setFakeLocation(point);

  const custom = (): FakeLocation | null => {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (latitude.trim() === "" || longitude.trim() === "") return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { label: `${lat}, ${lon}`, latitude: lat, longitude: lon };
  };
  const customPoint = custom();

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/settings" />
          </IonButtons>
          <PageTitle>Places</PageTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <CenteredMaxWidthContainer>
          <IonList data-testid="debug-places">
            <IonListHeader>
              <IonLabel>Pretend location</IonLabel>
            </IonListHeader>
            <IonItem lines="none" className="settings-list__note-item">
              <p className="settings-list__note" data-testid="fake-location-state">
                {fake
                  ? `"Nearest to me" in settings uses ${fake.label}, not the phone's location. ${fakeResult ? nearestLine(fakeResult) + "." : ""}`
                  : `"Nearest to me" in settings uses the phone's location. Pick a point to use instead; places within ${NEARBY_KM} km are found.`}
              </p>
            </IonItem>
            {fake && (
              <>
                {fakeResult?.kind === "found" && (
                  <IonItem
                    button
                    detail={false}
                    data-testid="fake-location-choose"
                    onClick={() => void choosePlace(fakeResult.place)}
                  >
                    <IonIcon icon={checkmark} slot="start" />
                    <IonLabel>
                      <h3>Switch to {fakeResult.place.name} now</h3>
                      <p>Or try "Nearest to me" in settings, for the whole flow</p>
                    </IonLabel>
                  </IonItem>
                )}
                <IonItem
                  button
                  detail={false}
                  data-testid="fake-location-clear"
                  onClick={() => void setFakeLocation(null)}
                >
                  <IonIcon icon={navigateOutline} slot="start" />
                  <IonLabel>
                    <h3>Use the real location</h3>
                  </IonLabel>
                </IonItem>
              </>
            )}
            {FAKE_LOCATION_PRESETS.map((point) => (
              <IonItem
                key={point.label}
                button
                detail={false}
                data-testid={`fake-location-${point.label.split(" ")[0].toLowerCase()}`}
                onClick={() => pretend(point)}
              >
                <IonIcon
                  icon={fake?.label === point.label ? checkmark : locateOutline}
                  slot="start"
                />
                <IonLabel className="ion-text-wrap">
                  <h3>{point.label}</h3>
                  <p>{nearestLine(nearestPlaceTo(point.latitude, point.longitude))}</p>
                </IonLabel>
              </IonItem>
            ))}
            <IonItem>
              <IonInput
                label="Latitude"
                labelPlacement="stacked"
                inputmode="decimal"
                placeholder="43.24"
                value={latitude}
                data-testid="fake-latitude"
                onIonInput={(event) => setLatitude(String(event.detail.value ?? ""))}
              />
              <IonInput
                label="Longitude"
                labelPlacement="stacked"
                inputmode="decimal"
                placeholder="76.89"
                value={longitude}
                data-testid="fake-longitude"
                onIonInput={(event) => setLongitude(String(event.detail.value ?? ""))}
              />
              <IonButton
                slot="end"
                disabled={customPoint == null}
                data-testid="fake-location-custom"
                onClick={() => customPoint && pretend(customPoint)}
              >
                Use
              </IonButton>
            </IonItem>

            <IonListHeader>
              <IonLabel>Every place ({places.length})</IonLabel>
            </IonListHeader>
            <IonSearchbar
              value={query}
              debounce={150}
              placeholder="Name, region, country code or authority"
              data-testid="debug-places-search"
              onIonInput={(event) => setQuery(String(event.detail.value ?? ""))}
            />
            {query.trim() !== "" && results.length === 0 && (
              <IonItem lines="none">
                <IonLabel>
                  <p>No place matches.</p>
                </IonLabel>
              </IonItem>
            )}
            {results.map((place) => (
              <IonItem
                key={place.id}
                button
                detail={false}
                data-testid={`debug-place-${place.id}`}
                onClick={() => void choosePlace(place)}
              >
                {settings?.location === place.id && <IonIcon icon={checkmark} slot="start" />}
                <IonLabel className="ion-text-wrap">
                  <h3>
                    {place.name}
                    {place.region && place.region !== place.name ? `, ${place.region}` : ""} ·{" "}
                    {place.country}
                  </h3>
                  <p>
                    {authorityName(place.authority)} · {place.timeZone} · {place.latitude.toFixed(2)},{" "}
                    {place.longitude.toFixed(2)}
                  </p>
                </IonLabel>
              </IonItem>
            ))}
            {results.length === MAX_RESULTS && (
              <IonItem lines="none">
                <IonLabel>
                  <p>First {MAX_RESULTS} shown. Type more to narrow it.</p>
                </IonLabel>
              </IonItem>
            )}
          </IonList>
        </CenteredMaxWidthContainer>
      </IonContent>
    </IonPage>
  );
};

/** The row in the debug menu (DebugSettings) that opens the Places screen. */
export const PlacesDebugMenuRow: React.FC = () => {
  const fake = useFakeLocation();
  return (
    <IonItem routerLink="/settings/debug/places" detail={true} data-testid="debug-places-row">
      <IonIcon icon={locateOutline} slot="start" />
      <IonLabel>
        <h3>Places</h3>
        <p>{fake ? `Pretending to be at ${fake.label}` : "Pretend to be anywhere, or jump to any place"}</p>
      </IonLabel>
    </IonItem>
  );
};

export default PlacesDebugPage;
