import React from "react";
import { IonSelect, IonSelectOption, useIonAlert, useIonLoading } from "@ionic/react";
import {
  PrayerLocation,
  TIMETABLE_LOCATIONS,
  authorityPlace,
  locationName
} from "../lib/PrayerTimeData";
import supportsHanafiAsr, { AsrMethod } from "../lib/PrayerTimes";
import { useLargeText } from "../lib/textScale";
import { locateNearestPlace, NEARBY_KM } from "../lib/nearbyPlace";

type Props = {
  location: PrayerLocation | null;
  asrMethod: AsrMethod;
  onChange: (newLocation: PrayerLocation, newAsrMethod: AsrMethod) => void;
};

// Not a location: the option that finds one.
const NEARBY = "nearby";

/** A place's name and region, as the picker lists it: "Jeddah, Makkah". */
export function placeLabel(location: PrayerLocation): string {
  const place = authorityPlace(location);
  if (!place) return locationName(location);
  return place.region && place.region !== place.name ? `${place.name}, ${place.region}` : place.name;
}

/**
 * The one location picker, shared by the setup and settings screens.
 *
 * These screens used to implement the same choice two different ways - radio
 * buttons during setup, this select in settings - and the setup copy broke
 * twice while this one never did. Having a single control means there is only
 * one thing to get right.
 *
 * IonSelect opens the platform dialog on tap and its hit area covers the whole
 * row, so there is no separate label to keep associated.
 *
 * Besides the three timetables, "Nearest to me" finds the nearest place that
 * has its own authority's times (prayer-places), from the phone's rough
 * location; while one is chosen it is listed too.
 */
const LocationSelector: React.FC<Props> = ({
  location,
  asrMethod,
  onChange,
}) => {
  // Above the value at a large text size, where beside it there is no room.
  const labelPlacement = useLargeText() ? "stacked" : "start";
  const [presentAlert] = useIonAlert();
  const [presentLoading, dismissLoading] = useIonLoading();
  const place = authorityPlace(location);

  const choose = (newLocation: PrayerLocation) =>
    onChange(
      newLocation,
      // Only London's timetable has a second asr column, so hanafi asr has
      // to fall back elsewhere or the data parser throws.
      supportsHanafiAsr(newLocation) ? asrMethod : AsrMethod.Shafi
    );

  const findNearby = async () => {
    await presentLoading({ message: "Finding the nearest place…" });
    const result = await locateNearestPlace().finally(() => dismissLoading());
    switch (result.kind) {
      case "found":
        choose(result.place.id as PrayerLocation);
        return;
      case "none":
        await presentAlert({
          header: "No supported place nearby",
          message: result.nearest
            ? `The nearest place with its own prayer times is ${result.nearest.name}, ${Math.round(result.distanceKm!)} km away. Places within ${NEARBY_KM} km are supported.`
            : "There is no place with its own prayer times near you yet.",
          buttons: ["OK"],
        });
        return;
      case "denied":
        await presentAlert({
          header: "Location is off",
          message: "Allow this app to use your location to find the nearest place, or choose one from the list.",
          buttons: ["OK"],
        });
        return;
      case "unavailable":
        await presentAlert({
          header: "Couldn't find your location",
          message: "Try again in a moment, or choose a place from the list.",
          buttons: ["OK"],
        });
        return;
    }
  };

  return (
    <IonSelect
      label="Location"
      labelPlacement={labelPlacement}
      data-testid="location-select"
      value={location}
      interface="alert"
      okText="Choose"
      cancelText="Cancel"
      onIonChange={(event) => {
        const value = event.detail.value as string;
        if (value === NEARBY) {
          // Back to what is chosen until a place is found: the select keeps
          // its own value, which the unchanged prop would not reset.
          (event.target as HTMLIonSelectElement).value = location;
          void findNearby();
          return;
        }
        choose(value as PrayerLocation);
      }}
    >
      {TIMETABLE_LOCATIONS.map((l) => (
        <IonSelectOption key={l} value={l}>
          {locationName(l)}
        </IonSelectOption>
      ))}
      {place && location && (
        <IonSelectOption value={location}>{placeLabel(location)}</IonSelectOption>
      )}
      <IonSelectOption value={NEARBY}>Nearest to me…</IonSelectOption>
    </IonSelect>
  );
};

export default LocationSelector;
