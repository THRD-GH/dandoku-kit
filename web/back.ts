/**
 * The Back button of the browser and the phone. It closes the panel on top, then
 * leaves the page, and only from the first page does it leave the game.
 *
 * Every page and every panel gets an entry of its own in the browser's history, added
 * by the tap that opened it. One entry for all of them is not enough: it has to be
 * added again after each Back, and browsers pass over an entry that came without a
 * touch. The second Back in a row then left the game in the middle of a puzzle.
 */
import { closeTopOverlay, onOverlayClose, onOverlayOpen, overlaysOpen } from './panels.ts';

export interface Pages {
  /** How many pages the player is away from the first one: 0 on it, 1 in a puzzle opened from it. */
  pages: () => number;
  /** Leave the page that is up, for the one before it. */
  leave: () => void;
}

/** The browser has long gone back by then, or it never will. */
const LOST_MS = 1000;

/** Steers Back from now on. Call the function it returns whenever another page has come up. */
export function backWith({ pages, leave }: Pages): () => void {
  /** How far the player has come from the first page: the pages and the open panels. */
  const depth = (): number => pages() + overlaysOpen();
  /** The depth written on the history entry the browser stands on. */
  const written = (): number | undefined => (history.state as { depth?: number } | null)?.depth;
  const write = (at: number): void => history.replaceState({ depth: at }, '');

  /** Set while we go back ourselves, to give up the entries of what was closed. */
  let going: ReturnType<typeof setTimeout> | undefined;
  let queued = false;

  /*
   * Bring the history into line with the screen. A little later, once everything has been
   * done: when a panel closes and a page opens in its place, there is nothing to change.
   */
  const settle = (): void => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      // It takes a moment, and an entry added meanwhile would be lost. Again when we are there.
      if (going !== undefined) return;
      if (written() === undefined) write(0);
      const from = written() ?? 0;
      const to = depth();
      for (let at = from + 1; at <= to; at++) history.pushState({ depth: at }, '');
      if (to >= from) return;
      going = setTimeout(() => {
        going = undefined;
        write(depth());
      }, LOST_MS);
      history.go(to - from);
    });
  };

  window.addEventListener('popstate', () => {
    const at = written();
    if (going !== undefined) {
      clearTimeout(going);
      going = undefined;
    } else if (at !== undefined) {
      // Somebody has pressed Back. An entry of another kind has nothing written on it.
      for (let before = depth(); before > at; before = depth()) {
        if (!closeTopOverlay()) leave();
        if (depth() >= before) break;
      }
    }
    settle();
  });

  onOverlayOpen(settle);
  onOverlayClose(settle);
  settle();
  return settle;
}
