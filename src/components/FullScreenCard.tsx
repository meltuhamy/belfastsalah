import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  setStatusBarHidden,
  usePublishFullScreen,
} from "../lib/fullScreenCard";
import {
  onFullscreenLeft,
  releaseRotation,
  rotateToLandscape,
  useCanRotate,
} from "../lib/screenRotation";
import "./FullScreenCard.css";

/** How long full screen takes to fade out, in ms; FullScreenCard.css. */
const LEAVE_MS = 220;
/** How long the rotate button says what it does before it folds to its icon. */
export const ROTATE_SAY_MS = 5000;

const Icon: React.FC<{ size: number; children: React.ReactNode }> = ({
  size,
  children,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

/** On the today card: opens it full screen. */
export const ExpandButton: React.FC<{
  onClick: () => void;
  buttonRef: React.Ref<HTMLButtonElement>;
}> = ({ onClick, buttonRef }) => (
  <button
    ref={buttonRef}
    type="button"
    className="CardGlass CardGlass--expand"
    aria-label="Full screen"
    data-testid="full-screen-open"
    onClick={onClick}
  >
    <Icon size={20}>
      <path d="M14.5 4H20v5.5" />
      <path d="M20 4l-6.5 6.5" />
      <path d="M9.5 20H4v-5.5" />
      <path d="M4 20l6.5-6.5" />
    </Icon>
  </button>
);

export const CloseButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    className="CardGlass CardGlass--close"
    aria-label="Exit full screen"
    data-testid="full-screen-close"
    onClick={onClick}
  >
    <Icon size={20}>
      <path d="M19.5 10H14V4.5" />
      <path d="M14 10l6.5-6.5" />
      <path d="M4.5 14H10v5.5" />
      <path d="M10 14l-6.5 6.5" />
    </Icon>
  </button>
);

/**
 * "Rotate to landscape", in portrait only (hidden in CSS on its side), and
 * only where the screen can be turned. After five seconds it folds to its
 * icon, which stays.
 */
export const RotateButton: React.FC = () => {
  const can = useCanRotate();
  const [folded, setFolded] = useState(false);
  const [refused, setRefused] = useState(false);
  const turning = useRef(false);
  useEffect(() => {
    if (!can) return;
    const timer = window.setTimeout(() => setFolded(true), ROTATE_SAY_MS);
    return () => window.clearTimeout(timer);
  }, [can]);
  if (!can || refused) return null;
  return (
    <button
      type="button"
      className={`CardGlass CardGlass--rotate${
        folded ? " CardGlass--folded" : ""
      }`}
      aria-label="Rotate to landscape"
      data-testid="full-screen-rotate"
      data-folded={folded ? "true" : "false"}
      onClick={() => {
        // A second tap's lock would cancel the first's, and so both.
        if (turning.current) return;
        turning.current = true;
        void rotateToLandscape().then((turned) => {
          turning.current = false;
          setRefused(!turned);
        });
      }}
    >
      <Icon size={22}>
        <rect
          x="7.9"
          y="4.6"
          width="8.2"
          height="14.8"
          rx="2"
          transform="rotate(-45 12 12)"
        />
        <path d="M14.6 2.6c3.8.9 6.4 3.6 7 7.2" />
        <path d="M23.2 7.7l-1.6 2.3-2.3-1.5" />
        <path d="M9.4 21.4c-3.8-.9-6.4-3.6-7-7.2" />
        <path d="M.8 16.3l1.6-2.3 2.3 1.5" />
      </Icon>
      <span className="CardGlass__words">
        <span>Rotate to landscape</span>
      </span>
    </button>
  );
};

/**
 * The today card over the whole screen (MEL-444). `children` draws the card,
 * given what closes it. Mounted while it is open, and through its fade out.
 *
 * Over the app's pages rather than one of them, so it opens where it is asked
 * for - home, or debug mode's preview - and leaves that screen as it was. The
 * pages behind are inert meanwhile. `from` is the card it opens out of.
 */
export const FullScreenCard: React.FC<{
  from: DOMRect | null;
  onClosing: () => void;
  onGone: () => void;
  children: (close: () => void) => React.ReactNode;
}> = ({ from, onClosing, onGone, children }) => {
  const [closing, setClosing] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onClosing, onGone });
  callbacks.current = { onClosing, onGone };
  const close = useCallback(() => {
    setClosing(true);
    void releaseRotation();
    void setStatusBarHidden(false);
  }, []);
  usePublishFullScreen(closing, close);

  useEffect(() => {
    if (!closing) return;
    callbacks.current.onClosing();
    const timer = window.setTimeout(() => callbacks.current.onGone(), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [closing]);

  useEffect(() => {
    const pages = document.querySelector("ion-router-outlet");
    pages?.setAttribute("inert", "");
    dialog.current?.focus({ preventScroll: true });
    void setStatusBarHidden(true);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    // Android's back button, as Ionic hands it out, ahead of its own handlers
    // for going back a page (0) and for closing an overlay (100).
    const onBack = (event: Event) => {
      (
        event as CustomEvent<{
          register: (priority: number, handler: () => void) => void;
        }>
      ).detail.register(200, close);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("ionBackButton", onBack);
    const stopListening = onFullscreenLeft(close);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("ionBackButton", onBack);
      stopListening();
      pages?.removeAttribute("inert");
      // However it went, nothing of it is left behind.
      void releaseRotation();
      void setStatusBarHidden(false);
    };
  }, [close]);

  const opening =
    from == null
      ? undefined
      : ({
          "--from-top": `${from.top}px`,
          "--from-left": `${from.left}px`,
          "--from-right": `${window.innerWidth - from.right}px`,
          "--from-bottom": `${window.innerHeight - from.bottom}px`,
        } as React.CSSProperties);

  return createPortal(
    <div
      ref={dialog}
      className={`FullScreenCard${from != null ? " FullScreenCard--opening" : ""}${
        closing ? " FullScreenCard--closing" : ""
      }`}
      style={opening}
      role="dialog"
      aria-modal="true"
      aria-label="Today, full screen"
      tabIndex={-1}
      data-testid="full-screen"
    >
      {children(close)}
    </div>,
    document.querySelector("ion-app") ?? document.body
  );
};
