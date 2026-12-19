/**
 * Home moved because the phone did (MEL-429), not because the reader chose:
 * the reminders it reschedules do so silently, with no "Notifications
 * updated" toast or permission prompt. Following the phone already said yes.
 *
 * Marked only when home's place really changes, so the reschedule that
 * change sets off is the one that takes it.
 */
let pending = false;

export function markFollowMove(): void {
  pending = true;
}

/** Whether the reschedule now running is for a move: true once, then false. */
export function takeFollowMove(): boolean {
  const was = pending;
  pending = false;
  return was;
}
