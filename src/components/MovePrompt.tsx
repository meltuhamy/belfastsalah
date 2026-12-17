import React, { useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { useSettings } from "../lib/useSettings";
import { locateNearestPlace } from "../lib/nearbyPlace";
import { PrayerLocation } from "../lib/PrayerTimes";
import { foundAt, homeOf, placeName, placeSettings, savedPlaces, shouldOfferMove } from "../lib/places";
import { asrShown, methodLabel } from "../lib/placeLabels";
import { AppSettings } from "../lib/settings";
import "./PlacesUI.css";
import "./MovePrompt.css";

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
  const [found, setFound] = useState<PrayerLocation | null>(null);
  const latest = useRef<AppSettings | null>(settings);
  latest.current = settings;
  const checking = useRef(false);
  const following = settings != null && homeOf(settings) === "current";

  useEffect(() => {
    if (!following) return;

    const check = async () => {
      if (checking.current) return;
      checking.current = true;
      try {
        const result = await locateNearestPlace();
        const current = latest.current;
        if (result.kind !== "found" || current == null) return;
        const place = result.place.id as PrayerLocation;
        if (shouldOfferMove(current, place)) {
          setFound(place);
        } else if (current.currentPlace !== place && current.location === place) {
          // Already there: remember it, so a later move is measured from here.
          await setSettings(foundAt(current, place), { quiet: true });
        }
      } finally {
        checking.current = false;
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

  if (found == null || settings == null) return null;

  const city = placeName(found);
  const old = settings.location ? placeName(settings.location) : "";
  const place = placeSettings(settings, found);
  const { name, official } = methodLabel(found, place.method);
  const saved = savedPlaces(settings).some((p) => p.location === found);
  const asr = asrShown(found, place.method, place.asrMethod);
  const methodLine = `${name}${official ? " (official)" : ""}${asr ? `, ${asr}` : ""}${saved ? ", from your places." : "."}`;

  const keep = () => {
    const now = latest.current;
    if (now) void setSettings({ ...now, keptOver: found }, { quiet: true });
    setFound(null);
  };
  const use = () => {
    const now = latest.current;
    if (now) void setSettings(foundAt(now, found));
    setFound(null);
  };

  return (
    <div className="MovePrompt places-ui">
      <div role="dialog" aria-modal="true" aria-labelledby="move-prompt-title" className="MovePrompt__box">
        <div id="move-prompt-title" className="MovePrompt__title">
          You're in {city}
        </div>
        <div className="MovePrompt__text">
          Home follows your location. Use {city}'s times for reminders and widgets?
        </div>
        <div className="MovePrompt__method">{methodLine}</div>
        <div className="MovePrompt__buttons">
          <button type="button" onClick={keep}>
            Keep {old}
          </button>
          <button type="button" onClick={use}>
            Use {city}
          </button>
        </div>
      </div>
    </div>
  );
};

export default MovePrompt;
