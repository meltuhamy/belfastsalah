import React from "react";
import { AsrMethod, PrayerLocation } from "../lib/PrayerTimes";
import { MethodId } from "../lib/calculationMethods";
import { asrShown, methodLabel, officialBadge } from "../lib/placeLabels";
import "./PlacesUI.css";

/**
 * A place's method, and under it the Official (or Calculated) badge and its Asr:
 *
 *   Umm al-Qura calendar (Saudi Arabia)
 *   [Official] Later Asr, adjusted
 *
 * The Asr only when it is not the one the official times start with.
 */
const MethodLine: React.FC<{
  location: PrayerLocation;
  method: MethodId | undefined;
  asrMethod: AsrMethod;
  className?: string;
}> = ({ location, method, asrMethod, className = "pl-sub" }) => {
  const { name, official } = methodLabel(location, method);
  const asr = asrShown(location, method, asrMethod);
  return (
    <span className={`MethodLine ${className}`}>
      <span className="MethodLine__name">{name}</span>
      {(official || asr) && (
        <span className="MethodLine__asr">
          {official && <span className="pl-badge">{officialBadge(location)}</span>}
          {asr && <span>{asr}</span>}
        </span>
      )}
    </span>
  );
};

export default MethodLine;
