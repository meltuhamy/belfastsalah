import React, { useContext, useEffect, useRef } from "react";
import { moveHomeTo } from "../lib/places";
import { AppContext } from "../State";
import { useSettings } from "../lib/useSettings";
import { getDefaultSettings, AppSettings } from "../lib/settings";
import { PrayerLocation } from "../lib/PrayerTimes";
import { now as clockNow } from "../lib/clock";
import { setPreviewEngaged, startDebugDayPreview } from "../lib/debugDayPreview";
import { useDebugMode } from "../lib/debugMode";
import { refreshWidgets } from "../lib/widgets";
import { PreviewMarker } from "./PreviewMarker";

/**
 * Keeps the debug day preview alive: the link, the remembered pin, and the
 * marker. The controls themselves are the debug menu's Preview a day screen.
 * A pin only shows while debug mode is on.
 */
export const DebugDayPreviewHost: React.FC = () => {
  const [settings, setSettings, hydrated] = useSettings();
  const debug = useDebugMode();
  const { dispatch } = useContext(AppContext);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const setRef = useRef(setSettings);
  setRef.current = setSettings;

  useEffect(() => {
    if (!hydrated) return;
    const api = {
      current: {
        getSettings: (): AppSettings | null => settingsRef.current,
        setLocation: async (location: PrayerLocation) => {
          const current = settingsRef.current;
          if (current == null) {
            await setRef.current(
              {
                ...getDefaultSettings(),
                location,
                timeZoneNoticeSeen: true,
              },
              { quiet: true }
            );
          } else if (current.location !== location) {
            await setRef.current(
              { ...moveHomeTo(current, location), timeZoneNoticeSeen: true },
              { quiet: true }
            );
          }
        },
        onChange: () => {
          dispatch({ type: "setTick", payload: null });
          void refreshWidgets(settingsRef.current, clockNow());
        },
      },
    };
    return startDebugDayPreview(api);
  }, [hydrated, dispatch]);

  useEffect(() => {
    setPreviewEngaged(debug);
  }, [debug]);

  return <PreviewMarker />;
};
