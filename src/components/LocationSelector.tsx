import React from "react";
import { IonSelect, IonSelectOption } from "@ionic/react";
import {
  PrayerLocation,
  TIMETABLE_LOCATIONS,
  authorityPlace,
  locationName
} from "../lib/PrayerTimeData";
import supportsHanafiAsr, { AsrMethod } from "../lib/PrayerTimes";
import { useLargeText } from "../lib/textScale";
import { useFindNearby } from "../lib/useFindNearby";

type Props = {
  location: PrayerLocation | null;
  asrMethod: AsrMethod;
  /** `nearby` when found by "Nearest to me": home then follows the phone. */
  onChange: (newLocation: PrayerLocation, newAsrMethod: AsrMethod, nearby: boolean) => void;
};

// Not a location: the option that finds one.
const NEARBY = "nearby";

export { placeLabel } from "../lib/placeLabels";
import { placeLabel } from "../lib/placeLabels";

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
  const find = useFindNearby();
  const place = authorityPlace(location);

  const choose = (newLocation: PrayerLocation, nearby = false) =>
    onChange(
      newLocation,
      // Only London's timetable has a second asr column, so hanafi asr has
      // to fall back elsewhere or the data parser throws.
      supportsHanafiAsr(newLocation) ? asrMethod : AsrMethod.Shafi,
      nearby
    );

  const findNearby = async () => {
    const found = await find();
    if (found) choose(found, true);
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
