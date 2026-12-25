/**
 * Keeps the screen on while a puzzle is open. To a phone, a player who is only
 * looking at a grid is not there, and it dims and locks.
 *
 * But not for ever: a phone left on the table with a puzzle open would be flat by
 * the morning. After ten minutes without a touch the screen may go dark, and the
 * next touch or key keeps it on again.
 *
 * The browser drops the lock whenever the page is hidden and does not give it
 * back. So what the game wants is remembered here, and the lock is asked for
 * again when the player returns.
 */
const REST = 10 * 60_000;

let wanted = false;
/** Nobody has touched it for that long. */
let resting = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let held: WakeLockSentinel | null = null;
/** A request is on its way. A second one would get a lock of its own, which nobody would let go. */
let asking = false;
/** Something changed while it was. */
let again = false;
let watching = false;

async function take(): Promise<void> {
  if (!wanted || resting || held || document.hidden || !('wakeLock' in navigator)) return;
  if (asking) {
    again = true;
    return;
  }
  asking = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    // It can be gone already, if the page was hidden just as it arrived.
    if (!lock.released) {
      held = lock;
      lock.addEventListener('release', () => {
        if (held === lock) held = null;
      });
    }
  } catch {
    // Refused: not a secure address, or a phone low on battery. The game plays on.
  }
  asking = false;

  // The player may have left the puzzle, or gone and come back, in the meantime.
  if (!wanted || resting || document.hidden) letGo();
  else if (again) void take();
  again = false;
}

function letGo(): void {
  const lock = held;
  held = null;
  lock?.release().catch(() => {});
}

/** Somebody is there. */
function stir(): void {
  clearTimeout(timer);
  if (!wanted) return;
  timer = setTimeout(() => {
    resting = true;
    letGo();
  }, REST);
  if (!resting) return;
  resting = false;
  void take();
}

/** Keep the screen on, or stop. Calling it again with the same answer does nothing. */
export function keepScreenAwake(on: boolean): void {
  const changed = on !== wanted;
  wanted = on;
  if (!watching) {
    watching = true;
    for (const sign of ['pointerdown', 'keydown']) document.addEventListener(sign, stir, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return letGo();
      stir();
      void take();
    });
  }
  if (changed) stir();
  if (on) void take();
  else letGo();
}
