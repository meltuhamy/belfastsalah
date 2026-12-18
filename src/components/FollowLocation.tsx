import React, { useEffect, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { IonToast } from "@ionic/react";
import { useSettings } from "../lib/useSettings";
import { locateNearestPlace } from "../lib/nearbyPlace";
import { PrayerLocation } from "../lib/PrayerTimes";
import { followedName, foundAt, homeOf } from "../lib/places";
import { markFollowMove } from "../lib/followMove";
import { AppSettings } from "../lib/settings";

/**
 * While home is Current location (MEL-429): on launch, and on coming back to
 * the app, home moves to wherever the phone is, without asking. When the
 * name the today card shows changes - Istanbul to Ankara, not one Istanbul
 * district to another - a toast says so, as reminders and widgets move too.
 *
 * Nothing happens when the location cannot be read: a launch is no time for
 * a permission prompt or an error.
 */
const FollowLocation: React.FC = () => {
  const [settings, setSettings] = useSettings();
  const [moved, setMoved] = useState<string | null>(null);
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
        if (result.kind !== "found" || current == null || homeOf(current) !== "current") return;
        const place = result.place.id as PrayerLocation;
        if (current.currentPlace === place && current.location === place) return;
        const before = current.location != null ? followedName(current.location) : null;
        if (current.location !== place) markFollowMove();
        await setSettings(foundAt(current, place), { quiet: true });
        const after = followedName(place);
        if (before != null && before !== after) setMoved(after);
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

  return (
    <IonToast
      isOpen={moved != null}
      onDidDismiss={() => setMoved(null)}
      message={moved != null ? `Now using ${moved}'s times` : ""}
      duration={3000}
      data-testid="follow-toast"
    />
  );
};

export default FollowLocation;
