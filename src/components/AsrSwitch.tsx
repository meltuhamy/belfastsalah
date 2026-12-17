import React, { useState } from "react";
import { createPortal } from "react-dom";
import { AsrMethod, PrayerLocation, printedAsr } from "../lib/PrayerTimes";
import { MethodId } from "../lib/calculationMethods";
import { placeName } from "../lib/placeLabels";
import "./PlacesUI.css";
import "./MovePrompt.css";
import "./AsrSwitch.css";

/** What the two Asrs are, for the (i) beside the switch. */
const AsrInfo: React.FC<{ onClose: () => void; note: string | null }> = ({ onClose, note }) => (
  <div className="MovePrompt places-ui" onClick={onClose}>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="asr-info-title"
      className="MovePrompt__box"
      data-testid="asr-info"
      onClick={(event) => event.stopPropagation()}
    >
      <div id="asr-info-title" className="MovePrompt__title">
        Earlier or later Asr
      </div>
      <div className="MovePrompt__text">
        Asr begins when shadows have grown past their length at midday. Scholars differ on how far.
      </div>
      <div className="MovePrompt__text">
        <b>Earlier:</b> when a shadow is as long as its object. Most schools, and many Hanafis: Turkey's Diyanet uses
        it.
      </div>
      <div className="MovePrompt__text">
        <b>Later:</b> when a shadow is twice as long as its object. Abu Hanifa's own view, common in South Asia and
        the UK.
      </div>
      {note && <div className="MovePrompt__method">{note}</div>}
      <div className="MovePrompt__buttons">
        <button type="button" onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  </div>
);

/** Which Asr the place's official times print, and so which one is worked out. */
export function asrNote(location: PrayerLocation, method: MethodId | undefined): string | null {
  if ((method ?? "official") !== "official") return null;
  const printed = printedAsr(location);
  const name = placeName(location);
  if (printed === "both") return `${name}'s official times print both.`;
  const other = printed === AsrMethod.Earlier ? "later" : "earlier";
  return `${name}'s official times print the ${printed}. The ${other} is worked out from it.`;
}

/**
 * The Asr switch (MEL-429): Earlier or Later, a pill of two buttons, with an
 * (i) that says what they mean and which one the place's times print.
 */
const AsrSwitch: React.FC<{
  location: PrayerLocation;
  method: MethodId | undefined;
  asrMethod: AsrMethod;
  onChange: (asr: AsrMethod) => void;
}> = ({ location, method, asrMethod, onChange }) => {
  const [info, setInfo] = useState(false);
  const note = asrNote(location, method);
  return (
    <div className="AsrSwitch places-ui">
      <div className="pl-header AsrSwitch__header">
        Asr
        <button
          type="button"
          className="AsrSwitch__info"
          aria-label="What earlier and later Asr mean"
          data-testid="asr-info-button"
          onClick={() => setInfo(true)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v6M12 7.5v.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div role="radiogroup" aria-label="Asr" className="AsrSwitch__pill" data-testid="asr-switch" data-value={asrMethod}>
        {[AsrMethod.Earlier, AsrMethod.Later].map((asr) => (
          <button
            key={asr}
            type="button"
            role="radio"
            aria-checked={asrMethod === asr}
            className={asrMethod === asr ? "AsrSwitch--on" : undefined}
            data-testid={`asr-${asr}`}
            onClick={() => onChange(asr)}
          >
            {asr === AsrMethod.Earlier ? "Earlier" : "Later"}
          </button>
        ))}
      </div>
      {note && (
        <p className="AsrSwitch__note" data-testid="asr-note">
          {note}
        </p>
      )}
      {/* On the page itself: inside a list row, the rows after it would sit on top. */}
      {info && createPortal(<AsrInfo note={note} onClose={() => setInfo(false)} />, document.body)}
    </div>
  );
};

export default AsrSwitch;
