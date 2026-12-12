/**
 * The clock the screens and the widget payload read.
 *
 * A debug build can pin it to a chosen moment (debugDayPreview.ts), and every
 * screen then shows that moment. Release builds never install a pin: the
 * branch is compiled out, and this is the real clock.
 */

type ReadPin = () => number | null;

let readPin: ReadPin | null = null;
const listeners = new Set<() => void>();

/** Now, or the pinned moment while the debug day preview is on. */
export function now(): Date {
  if (__DEBUG_DAY_PREVIEW__ && readPin != null) {
    const at = readPin();
    if (at != null) return new Date(at);
  }
  return new Date();
}

/** The pinned instant, epoch milliseconds, or null when the clock is real. */
export function pinnedAt(): number | null {
  if (!__DEBUG_DAY_PREVIEW__ || readPin == null) return null;
  return readPin();
}

/** Debug builds install a reader. Release builds never call this. */
export function installPinnedClock(read: ReadPin | null): void {
  if (!__DEBUG_DAY_PREVIEW__) return;
  readPin = read;
  for (const listener of [...listeners]) listener();
}

export function onClockChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
