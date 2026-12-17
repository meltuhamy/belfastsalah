import { useEffect, useRef } from "react";
import { useIonAlert } from "@ionic/react";
import { App as CapacitorApp } from "@capacitor/app";
import { useSettings } from "../lib/useSettings";
import { locateNearestPlace } from "../lib/nearbyPlace";
import { PrayerLocation } from "../lib/PrayerTimes";
import { foundAt, homeOf, placeName, placeSettings, shouldOfferMove } from "../lib/places";
import { asrLabel, methodLabel } from "../lib/placeLabels";
import { AppSettings } from "../lib/settings";

/**
 * On launch, and on coming back to the app, while home is Current location
 * (MEL-429): when the phone is in a different place from home, ask before
 * moving reminders and widgets there.
 *
 * "Keep" is remembered for that place, so it is not asked again until the
 * phone is somewhere else. Nothing is asked when the location cannot be read:
 * a launch is no time for a permission prompt or an error.
 */
const MovePrompt: React.FC = () => {
  const [settings, setSettings] = useSettings();
  const [presentAlert] = useIonAlert();
  const latest = useRef<AppSettings | null>(settings);
  latest.current = settings;
  const asking = useRef(false);
  const following = settings != null && homeOf(settings) === "current";

  useEffect(() => {
    if (!following) return;

    const check = async () => {
      if (asking.current) return;
      asking.current = true;
      try {
        const result = await locateNearestPlace();
        const current = latest.current;
        if (result.kind !== "found" || current == null) return;
        const found = result.place.id as PrayerLocation;
        if (!shouldOfferMove(current, found)) {
          // Already there: remember it, so a later move is measured from here.
          if (current.currentPlace !== found && current.location === found) {
            await setSettings(foundAt(current, found), { quiet: true });
          }
          return;
        }
        const place = placeSettings(current, found);
        const { name } = methodLabel(found, place.method);
        const city = placeName(found);
        const old = current.location ? placeName(current.location) : "";
        await new Promise<void>((resolve) =>
          void presentAlert({
            header: `You're in ${city}`,
            message: `Home follows your location. Use ${city}'s times for reminders and widgets? ${name}, ${asrLabel(place.asrMethod)}.`,
            cssClass: "MovePrompt",
            backdropDismiss: false,
            buttons: [
              {
                text: `Keep ${old}`,
                role: "cancel",
                handler: () => {
                  const now = latest.current;
                  if (now) void setSettings({ ...now, keptOver: found }, { quiet: true });
                },
              },
              {
                text: `Use ${city}`,
                handler: () => {
                  const now = latest.current;
                  if (now) void setSettings(foundAt(now, found));
                },
              },
            ],
            onDidDismiss: () => resolve(),
          })
        );
      } finally {
        asking.current = false;
      }
    };

    void check();
    const handle = CapacitorApp.addListener("appStateChange", (state) => {
      if (state.isActive) void check();
    });
    return () => {
      void handle.then((h) => h.remove());
    };
    // Once per launch while home follows the phone, and on each return.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following]);

  return null;
};

export default MovePrompt;
