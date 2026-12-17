import React, { useState } from "react";
import { createPortal } from "react-dom";
import { AsrMethod } from "../lib/PrayerTimes";
import "./PlacesUI.css";
import "./MovePrompt.css";
import "./AsrSwitch.css";

/** What the two Asrs are, for the (i) beside the switch. */
const AsrInfo: React.FC<{ onClose: () => void }> = ({ onClose }) => (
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
        <b>Earlier:</b> a shadow as long as its object. Most scholars.
      </div>
      <div className="MovePrompt__text">
        <b>Later:</b> a shadow twice its object's length. Some scholars of the Hanafi madhab.
      </div>
      <div className="MovePrompt__method">Not sure? Keep the default.</div>
      <div className="MovePrompt__buttons">
        <button type="button" onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  </div>
);

/**
 * The Asr switch (MEL-429): one row, "Asr" and an (i) that says what the two
 * mean, then a small pill of Earlier and Later.
 */
const AsrSwitch: React.FC<{
  asrMethod: AsrMethod;
  onChange: (asr: AsrMethod) => void;
}> = ({ asrMethod, onChange }) => {
  const [info, setInfo] = useState(false);
  return (
    <div className="AsrSwitch places-ui">
      <div className="AsrSwitch__label">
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
      {/* On the page itself: inside a list row, the rows after it would sit on top. */}
      {info && createPortal(<AsrInfo onClose={() => setInfo(false)} />, document.body)}
    </div>
  );
};

export default AsrSwitch;
