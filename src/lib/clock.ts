/**
 * The clock the screens and the widget payload read.
 *
 * Debug mode can pin it to a chosen moment (debugDayPreview.ts). Until
 * something installs a pin, this is the real clock. The pin is not a
 * separate build: it is only installed while debug mode is on.
 */

type ReadPin = () => number | null;

let readPin: ReadPin | null = null;
const listeners = new Set<() => void>();

/** Now, or the pinned moment while the debug day preview is engaged. */
export function now(): Date {
  if (readPin != null) {
    const at = readPin();
    if (at != null) return new Date(at);
  }
  return new Date();
}

/** The pinned instant, epoch milliseconds, or null when the clock is real. */
export function pinnedAt(): number | null {
  if (readPin == null) return null;
  return readPin();
}

/** Installs or clears the pin. Notifies every listener. */
export function installPinnedClock(read: ReadPin | null): void {
  readPin = read;
  for (const listener of [...listeners]) listener();
}

export function onClockChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
