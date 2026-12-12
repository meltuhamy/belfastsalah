import React from "react";
import { IonButton } from "@ionic/react";
import CrescentIcon from "./CrescentIcon";
import { useAnnouncement } from "../lib/useAnnouncement";
import "./AnnouncementCard.css";

/**
 * The Ramadan and Eid card under the day card (MEL-393). A sighting place
 * is asked once; a calculated place is only ever greeted. Nothing is shown
 * when there is nothing to say, which includes an engine without Umm al-Qura.
 */
const AnnouncementCard: React.FC = () => {
  const { card, answer, undo, dismiss } = useAnnouncement();
  if (card == null) return null;

  if (card.kind === "ask") {
    return (
      <section className="AnnouncementCard" data-testid="announcement-card">
        <div className="AnnouncementCard__row">
          <span className="AnnouncementCard__badge">
            <CrescentIcon size={22} />
          </span>
          <h2 className="AnnouncementCard__title" data-testid="announcement-title">
            {card.title}
          </h2>
        </div>
        <div
          className={`AnnouncementCard__actions${
            card.stacked ? " AnnouncementCard__actions--stacked" : ""
          }`}
        >
          <IonButton
            shape="round"
            data-testid="announcement-yes"
            onClick={() => answer(card.monthKey, card.yesDelta)}
          >
            {card.yesLabel}
          </IonButton>
          <IonButton
            shape="round"
            fill="outline"
            data-testid="announcement-no"
            onClick={() => answer(card.monthKey, card.noDelta)}
          >
            {card.noLabel}
          </IonButton>
        </div>
      </section>
    );
  }

  return (
    <section className="AnnouncementCard" data-testid="announcement-card">
      <div className="AnnouncementCard__row">
        <span className="AnnouncementCard__badge">
          <CrescentIcon size={22} />
        </span>
        <h2 className="AnnouncementCard__title" data-testid="announcement-title">
          {card.text}
        </h2>
        {card.action === "undo" && card.monthKey != null ? (
          <button
            type="button"
            className="AnnouncementCard__text-button"
            data-testid="announcement-undo"
            onClick={() => undo(card.monthKey!)}
          >
            Undo
          </button>
        ) : (
          <button
            type="button"
            className="AnnouncementCard__text-button"
            data-testid="announcement-dismiss"
            aria-label="Dismiss"
            onClick={() => {
              if (card.dismissId != null) dismiss(card.dismissId);
            }}
          >
            ×
          </button>
        )}
      </div>
    </section>
  );
};

export default AnnouncementCard;
