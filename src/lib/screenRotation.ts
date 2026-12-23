import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

/**
 * Turning the screen to landscape from a button, for the full screen today
 * card (MEL-444), even with the phone's rotation lock on.
 *
 * On a phone it is ScreenRotationPlugin (Kotlin and Swift). On the web it is
 * the Screen Orientation API, which only turns a page that is in the
 * browser's own full screen, so that is asked for first: Chrome on Android
 * can, Safari on iPhone and every desktop browser cannot. `canRotate` says
 * which, so the button is never offered where it would do nothing.
 */
type ScreenRotationPlugin = {
  canRotate(): Promise<{ value: boolean }>;
  landscape(): Promise<void>;
  release(): Promise<void>;
};

const ScreenRotation = registerPlugin<ScreenRotationPlugin>("ScreenRotation");

// TypeScript's own ScreenOrientation has no lock: not every browser does.
type Lockable = { lock?: (to: "landscape") => Promise<void>; unlock?: () => void };
const orientation = () => (window.screen.orientation ?? null) as Lockable | null;

export async function canRotate(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      return (await ScreenRotation.canRotate()).value;
    } catch {
      return false;
    }
  }
  return (
    typeof orientation()?.lock === "function" &&
    document.fullscreenEnabled === true &&
    // Desktop Chrome has the method too, and always refuses.
    window.matchMedia("(pointer: coarse)").matches
  );
}

/** Whether to offer the button: false until known. */
export function useCanRotate(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => {
    let live = true;
    void canRotate().then((value) => live && setCan(value));
    return () => {
      live = false;
    };
  }, []);
  return can;
}

// Counts releases, so a turn still being asked for when the card is closed
// is undone rather than left behind.
let released = 0;
let enteredFullscreen = false;

/** Turns the screen to landscape. False if this device would not. */
export async function rotateToLandscape(): Promise<boolean> {
  const turn = released;
  try {
    if (Capacitor.isNativePlatform()) {
      await ScreenRotation.landscape();
    } else {
      if (document.fullscreenElement == null) {
        await document.documentElement.requestFullscreen();
        enteredFullscreen = true;
      }
      await orientation()!.lock!("landscape");
    }
  } catch (error) {
    console.warn("Could not turn the screen", error);
    await releaseRotation();
    return false;
  }
  if (turn !== released) await releaseRotation();
  return true;
}

/** Gives the orientation back to the phone. Safe to call when it was never taken. */
export async function releaseRotation(): Promise<void> {
  released++;
  try {
    if (Capacitor.isNativePlatform()) {
      await ScreenRotation.release();
      return;
    }
    orientation()?.unlock?.();
    if (enteredFullscreen) {
      enteredFullscreen = false;
      if (document.fullscreenElement != null) await document.exitFullscreen();
    }
  } catch (error) {
    console.warn("Could not give the orientation back", error);
  }
}

/**
 * Calls back when the browser's full screen, entered to turn the page, is
 * left some other way: Android's back button, or a swipe.
 */
export function onFullscreenLeft(callback: () => void): () => void {
  const changed = () => {
    if (enteredFullscreen && document.fullscreenElement == null) callback();
  };
  document.addEventListener("fullscreenchange", changed);
  return () => document.removeEventListener("fullscreenchange", changed);
}
