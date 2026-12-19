import { useIonAlert, useIonLoading } from "@ionic/react";
import { PrayerLocation } from "./PrayerTimeData";
import { locateNearestPlace, NEARBY_KM } from "./nearbyPlace";

/**
 * Finds the nearest place with its own times from the phone's rough
 * location, saying why when it cannot. Resolves to the place, or null.
 */
export function useFindNearby(): () => Promise<PrayerLocation | null> {
  const [presentAlert] = useIonAlert();
  const [presentLoading, dismissLoading] = useIonLoading();

  return async () => {
    await presentLoading({ message: "Finding the nearest place…" });
    const result = await locateNearestPlace().finally(() => dismissLoading());
    switch (result.kind) {
      case "found":
        return result.place.id as PrayerLocation;
      case "none":
        await presentAlert({
          header: "No supported place nearby",
          message: result.nearest
            ? `The nearest place with its own prayer times is ${result.nearest.name}, ${Math.round(result.distanceKm!)} km away. Places within ${NEARBY_KM} km are supported.`
            : "There is no place with its own prayer times near you yet.",
          buttons: ["OK"],
        });
        return null;
      case "denied":
        await presentAlert({
          header: "Location is off",
          message: "Allow this app to use your location to find the nearest place, or choose one from the list.",
          buttons: ["OK"],
        });
        return null;
      case "unavailable":
        await presentAlert({
          header: "Couldn't find your location",
          message: "Try again in a moment, or choose a place from the list.",
          buttons: ["OK"],
        });
        return null;
    }
  };
}
