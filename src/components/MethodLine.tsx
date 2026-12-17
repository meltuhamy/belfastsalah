import React from "react";
import { AsrMethod, PrayerLocation } from "../lib/PrayerTimes";
import { MethodId } from "../lib/calculationMethods";
import { asrLabel, methodLabel } from "../lib/placeLabels";
import "./MethodLine.css";

/** "Umm al-Qura calendar (Saudi Arabia) [Official] · Standard Asr" */
const MethodLine: React.FC<{
  location: PrayerLocation;
  method: MethodId | undefined;
  asrMethod: AsrMethod;
}> = ({ location, method, asrMethod }) => {
  const { name, official } = methodLabel(location, method);
  return (
    <span className="MethodLine">
      <span className="MethodLine__name">{name}</span>
      {official && <span className="OfficialBadge">Official</span>}
      <span className="MethodLine__asr"> · {asrLabel(asrMethod)}</span>
    </span>
  );
};

export default MethodLine;
