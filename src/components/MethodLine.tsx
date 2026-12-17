import React from "react";
import { AsrMethod, PrayerLocation } from "../lib/PrayerTimes";
import { MethodId } from "../lib/calculationMethods";
import { asrLabel, methodLabel } from "../lib/placeLabels";
import "./PlacesUI.css";

/**
 * A place's method, and under it the Official badge and its Asr:
 *
 *   Umm al-Qura calendar (Saudi Arabia)
 *   [Official] Standard Asr
 */
const MethodLine: React.FC<{
  location: PrayerLocation;
  method: MethodId | undefined;
  asrMethod: AsrMethod;
  className?: string;
}> = ({ location, method, asrMethod, className = "pl-sub" }) => {
  const { name, official } = methodLabel(location, method);
  return (
    <span className={`MethodLine ${className}`}>
      <span className="MethodLine__name">{name}</span>
      <span className="MethodLine__asr">
        {official && <span className="pl-badge">Official</span>}
        <span>{asrLabel(asrMethod)}</span>
      </span>
    </span>
  );
};

export default MethodLine;
