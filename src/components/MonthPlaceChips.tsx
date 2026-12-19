import React from "react";
import { IonRouterLink } from "@ionic/react";
import { PlaceChoice, placeName } from "../lib/places";
import { PrayerLocation } from "../lib/PrayerTimeData";
import "./MonthPlaceChips.css";

type Props = {
  choices: Array<PlaceChoice>;
  shown: PrayerLocation | null;
  onChoose: (choice: PlaceChoice) => void;
};

/** The location arrow: the reader's own place. */
const OwnIcon = () => (
  <svg className="MonthPlaceChips__icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M21 3L3 10.5l7.5 2.9L13.4 21z" fill="currentColor" />
  </svg>
);

/** A pin: a place the reader added. */
const PinIcon = () => (
  <svg className="MonthPlaceChips__icon" viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * The month view's places (MEL-429): a small row of chips under the month,
 * the reader's own place first, then the places they added, then + to add
 * one. Choosing a chip shows that place's month and nothing else: reminders,
 * widgets and home stay on the reader's own place, so nothing here looks like
 * a setting. With no places added the row still shows the reader's own place
 * and the +, so there is a way in.
 *
 * Centred while the chips fit, scrolled sideways from the left when they do
 * not. The chips are drawn small, but each one's tap area is the row's full
 * height and at least 44px wide.
 */
const MonthPlaceChips: React.FC<Props> = ({ choices, shown, onChoose }) => (
  <div className="MonthPlaceChips" data-testid="month-places">
    <div className="MonthPlaceChips__row" role="group" aria-label="Place">
      {choices.map((choice) => {
        const current = choice.location === shown;
        return (
          <button
            key={choice.location}
            type="button"
            className={`MonthPlaceChips__chip${current ? " MonthPlaceChips__chip--current" : ""}`}
            aria-pressed={current}
            aria-label={choice.own ? `${placeName(choice.location)}, your place` : placeName(choice.location)}
            data-testid={`month-place-${choice.location}`}
            onClick={() => onChoose(choice)}
          >
            {choice.own ? <OwnIcon /> : <PinIcon />}
            {placeName(choice.location)}
          </button>
        );
      })}
      <IonRouterLink
        routerLink="/settings/places"
        className="MonthPlaceChips__add"
        aria-label="Add or edit places"
        data-testid="month-places-add"
      >
        <span aria-hidden="true">+</span>
      </IonRouterLink>
    </div>
  </div>
);

export default MonthPlaceChips;
