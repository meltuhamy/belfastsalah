import React from "react";
import { AsrMethod } from "../lib/PrayerTimes";
import "./PlacesUI.css";
import "./AsrSwitch.css";

const CHOICES = [
  { asr: AsrMethod.Earlier, title: "Earlier Asr", detail: "A shadow as long as its object. Most scholars use this method." },
  { asr: AsrMethod.Later, title: "Later Asr", detail: "A shadow twice its object's length. Some Hanafi scholars use this method." },
];

/**
 * Asr calculation (MEL-429): a short note on what the two mean, then a radio
 * for each, like the methods above it. The place's own is marked Default.
 */
const AsrSwitch: React.FC<{
  asrMethod: AsrMethod;
  defaultAsr?: AsrMethod;
  onChange: (asr: AsrMethod) => void;
}> = ({ asrMethod, defaultAsr, onChange }) => (
  <div className="AsrSwitch places-ui">
    <div className="pl-header" id="asr-heading">
      Asr calculation
    </div>
    <p className="AsrSwitch__intro pl-sub">
      Asr begins when shadows have grown past their length at midday. Scholars differ on how far.
    </p>
    <div role="radiogroup" aria-labelledby="asr-heading" data-testid="asr-switch" data-value={asrMethod}>
      {CHOICES.map(({ asr, title, detail }) => (
        <button
          key={asr}
          type="button"
          role="radio"
          aria-checked={asrMethod === asr}
          className="AsrSwitch__choice"
          data-testid={`asr-${asr}`}
          onClick={() => onChange(asr)}
        >
          <span className={`pl-radio${asrMethod === asr ? " pl-radio--on" : ""}`} aria-hidden="true" />
          <span className="AsrSwitch__text">
            <span className="pl-title">{title}</span>
            <span className="pl-sub">{detail}</span>
          </span>
          {asr === defaultAsr && <span className="pl-badge pl-badge--plain">Default</span>}
        </button>
      ))}
    </div>
  </div>
);

export default AsrSwitch;
