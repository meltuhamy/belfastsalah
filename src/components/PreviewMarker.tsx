import React, { useEffect } from "react";
import { useSettings } from "../lib/useSettings";
import { timetableZoneFor } from "../lib/PrayerTimeData";
import { previewMarkerLabel, usePinnedAt } from "../lib/debugDayPreview";
import "./PreviewMarker.css";

/**
 * The line that stays up while the debug day preview is on, so the times on
 * screen are not mistaken for the real clock.
 */
export const PreviewMarker: React.FC = () => {
  const at = usePinnedAt();
  const [settings] = useSettings();

  useEffect(() => {
    document.documentElement.classList.toggle("previewing-day", at != null);
    return () => {
      document.documentElement.classList.remove("previewing-day");
    };
  }, [at]);

  if (at == null) return null;
  return (
    <div className="PreviewMarker" data-testid="preview-marker" role="status">
      {previewMarkerLabel(at, timetableZoneFor(settings?.location ?? null))}
    </div>
  );
};
