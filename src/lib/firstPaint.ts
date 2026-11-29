/**
 * Whether the home screen's day card has drawn what it will show, so the
 * phones' splash screen can stay up until it has (HomePage). Sea's card is
 * ready once its sky is drawn and its words' colours judged; every other
 * card at once. Never waited on longer than `CARD_WAIT_MS`.
 */

/** The longest the splash waits for the card. */
export const CARD_WAIT_MS = 1500;

let markReady: () => void = () => {};
const ready = new Promise<void>((resolve) => {
  markReady = resolve;
});

/** Called by the day card when it is ready to be seen. Only the first call counts. */
export function cardReady(): void {
  markReady();
}

/** Resolves when the card is ready, or after `wait` ms, whichever is first. */
export function whenCardReady(wait = CARD_WAIT_MS): Promise<void> {
  return Promise.race([ready, new Promise<void>((r) => window.setTimeout(r, wait))]);
}
