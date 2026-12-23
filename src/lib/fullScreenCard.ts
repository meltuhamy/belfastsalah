import { useEffect, useSyncExternalStore } from "react";
import { Capacitor, SystemBarType, SystemBars } from "@capacitor/core";
import { pageUnderSystemBars } from "./statusBar";

/**
 * Whether the today card is full screen (MEL-444), for the parts of the app
 * outside it: App keeps the screen awake while it is `open`, and HomePage
 * leaves Android's back button to it until it has `gone`.
 *
 * Two answers, because closing takes a moment. It stops being `open` at once,
 * but is only `gone` when it has faded out: Android's back button reaches
 * the page as two events in no promised order (Capacitor's and Ionic's), and
 * the one that would exit the app must not find full screen already gone.
 */
type State = "open" | "closing" | "gone";

let state: State = "gone";
const listeners = new Set<() => void>();

function set(next: State): void {
  if (next === state) return;
  state = next;
  for (const listener of [...listeners]) listener();
}

/** Still on screen, if only fading out. */
export const fullScreenShowing = (): boolean => state !== "gone";

export function useFullScreenOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state === "open"
  );
}

let closeCard: (() => void) | null = null;

/** Closes it, if it is open: for a link to something on the page behind. */
export function closeFullScreen(): void {
  closeCard?.();
}

/** Says so for as long as the full screen card is mounted. */
export function usePublishFullScreen(closing: boolean, close: () => void): void {
  useEffect(() => {
    closeCard = close;
    return () => {
      closeCard = null;
    };
  }, [close]);
  useEffect(() => {
    set(closing ? "closing" : "open");
  }, [closing]);
  useEffect(() => () => set("gone"), []);
}

let linkUsed = false;

/** A card has been drawn as the link asked: the next one is not opened by it. */
export function fullScreenLinkUsed(): void {
  linkUsed = true;
}

/** `?fullscreen=true` on a link opens the card full screen, for a web preview. */
export function fullScreenFromLink(search: string): boolean {
  return !linkUsed && new URLSearchParams(search).get("fullscreen") === "true";
}

/**
 * Hides the phone's status bar while the card is full screen, so nothing but
 * the sky is at its top. Only where the page is drawn behind the bars: where
 * it is padded below them, hiding one would leave an empty band. The
 * navigation bar stays, or Android's back would take two swipes.
 */
export async function setStatusBarHidden(hidden: boolean): Promise<void> {
  if (
    !Capacitor.isNativePlatform() ||
    !pageUnderSystemBars(Capacitor.getPlatform(), navigator.userAgent)
  ) {
    return;
  }
  try {
    const bar = { bar: SystemBarType.StatusBar };
    await (hidden ? SystemBars.hide(bar) : SystemBars.show(bar));
  } catch (error) {
    console.warn("Could not hide or show the status bar", error);
  }
}
