/**
 * Finds the place for a panel that talks about something on the board, so that
 * it does not lie on the very cells it names.
 *
 * `placeClear` is only arithmetic. `keepClear` measures the page, applies the
 * answer, and does so again whenever the window or the board changes while the
 * panel is open.
 */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Place {
  top: number;
  /** No taller than this. The text scrolls inside if it needs more. */
  height: number;
}

/** Between the panel and a cell it names. The panel's shadow is 8px of it. */
const GAP = 12;

/** A heading, some lines of text and the buttons. Below this it is no panel. */
const LEAST = 170;

const meets = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Where a panel goes when the buttons are under the board.
 *
 * It stands over the buttons, and at the top of the window if it would lie on a
 * cell it names down there and not up there. Where neither has the height for
 * it, it gets lower, down to LEAST. If the cells are too spread out for that
 * too, it goes where it lies on the fewest of them.
 */
export function placeClear(
  /** The cells it names. */
  spots: Box[],
  /** The panel: its two sides, and the height it has with all its text. */
  panel: { left: number; right: number; height: number },
  /** The part of the window it may use. */
  area: Box,
  /** The buttons under the board. */
  buttons: Box,
): Place {
  const full = Math.min(panel.height, area.bottom - area.top);
  const least = Math.min(LEAST, full);
  const heights = [
    full,
    least,
    ...spots.flatMap((s) => [area.bottom - s.bottom - GAP, s.top - GAP - area.top]),
  ]
    .map((h) => Math.floor(Math.min(h, full)))
    .filter((h) => h >= Math.floor(least));

  let best: (Place & { on: number }) | null = null;
  for (const height of heights) {
    // Level with the end of the buttons, or from where they begin if it is
    // taller than they are, but never past the foot of the window.
    const foot = Math.min(area.bottom - height, Math.max(buttons.bottom - height, buttons.top));
    for (const top of [foot, area.top]) {
      const lies = { left: panel.left, right: panel.right, top, bottom: top + height };
      const on = spots.filter((s) => meets(lies, s)).length;
      if (best === null || on < best.on || (on === best.on && height > best.height)) {
        best = { top, height, on };
      }
    }
  }
  return best ?? { top: area.top, height: full };
}

/**
 * Keeps an open panel off the cells it names. The backdrop fills the window and
 * its padding is the edge to keep free. Returns the function that ends it.
 */
export function keepClear(
  backdrop: HTMLElement,
  panel: HTMLElement,
  page: { board: HTMLElement; buttons: HTMLElement; spots: HTMLElement[]; widest: number },
): () => void {
  const place = (): void => {
    const board = page.board.getBoundingClientRect();
    const buttons = page.buttons.getBoundingClientRect();
    const all = backdrop.getBoundingClientRect();
    const edge = getComputedStyle(backdrop);
    const area: Box = {
      left: all.left + parseFloat(edge.paddingLeft),
      top: all.top + parseFloat(edge.paddingTop),
      right: all.right - parseFloat(edge.paddingRight),
      bottom: all.bottom - parseFloat(edge.paddingBottom),
    };

    const beside = buttons.left >= board.right || buttons.right <= board.left;
    const width = beside ? buttons.width : Math.min(page.widest, area.right - area.left);
    const left = beside ? buttons.left : (area.left + area.right - width) / 2;

    // Its height with all its text, at the width it is going to have.
    const read = panel.scrollTop;
    panel.style.width = `${width}px`;
    panel.style.maxHeight = 'none';
    const natural = Math.ceil(panel.getBoundingClientRect().height);

    let at: Place;
    if (beside) {
      // The column is not on the board, so only the height counts: in the
      // middle of the two, and no higher or lower than they are. They can be
      // taller than the window, and then it is the part of them in sight.
      const top = Math.max(board.top, area.top);
      const foot = Math.min(Math.max(board.bottom, buttons.bottom), area.bottom);
      const height = Math.min(natural, foot - top);
      at = { top: top + (foot - top - height) / 2, height };
    } else {
      const spots = page.spots.map((node) => node.getBoundingClientRect());
      at = placeClear(spots, { left, right: left + width, height: natural }, area, buttons);
    }

    panel.style.left = `${left - all.left}px`;
    panel.style.top = `${at.top - all.top}px`;
    panel.style.maxHeight = `${at.height}px`;
    panel.scrollTop = read;
  };

  place();
  // Turning the phone changes the board after the window: both are watched.
  const watch = new ResizeObserver(place);
  for (const node of [backdrop, page.board, page.buttons]) watch.observe(node);
  window.addEventListener('scroll', place, { passive: true });
  return () => {
    watch.disconnect();
    window.removeEventListener('scroll', place);
  };
}
