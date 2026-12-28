/** Which digit a key stands for. */

export interface DigitKey {
  /** From 1 to 9. */
  digit: number;
  /** Whether Shift is held with it. */
  shift: boolean;
}

/**
 * The digit a key stands for, or null for any other key.
 *
 * It goes by the key's place on the keyboard. With Shift held, `key` is a sign, and
 * which one depends on the country: Shift and 2 is " on a Swiss keyboard and @ on an
 * American one.
 *
 * Use `shift` from here and not the event's own. On the number pad Windows hides it: while
 * Num Lock is on, Shift and 4 arrives as the left arrow, with Shift up. No other press gives
 * an arrow from that key while Num Lock is on, so that is what it was. With Num Lock off
 * the arrow is an arrow.
 */
export function digitKey(event: KeyboardEvent): DigitKey | null {
  const typed = /^[1-9]$/.test(event.key);
  const [, part, place] = /^(Digit|Numpad)([1-9])$/.exec(event.code) ?? [];
  if (part === 'Numpad' && !typed) return event.getModifierState('NumLock') ? { digit: Number(place), shift: true } : null;
  if (!part && !typed) return null;
  return { digit: Number(place ?? event.key), shift: event.shiftKey };
}
