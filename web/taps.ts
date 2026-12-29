/**
 * Taps, double taps and holds, with fingers, a mouse or the keyboard.
 *
 * A press belongs to the screen it began on. When another page comes up, or a panel
 * opens or closes, the fingers that are down press nothing any more, and the click
 * the browser sends after them goes nowhere. Panels see to that themselves. For a page
 * the game calls `screenChanged()`.
 *
 * Import this before the first page is drawn, or its first press is not known here.
 */

export interface TapOptions {
  /**
   * Called as the finger lifts, without waiting to see whether a second tap follows,
   * which would make every entry slow. Also for Enter, Space and a screen reader.
   */
  onTap?: (index: number) => void;
  /** Held for a moment. Without it a slow tap is a tap like any other. */
  onLong?: (index: number) => void;
  /**
   * Two quick taps on the same thing. `onTap` has had both by then, and the game takes
   * them back before it does more. If there is none, `onLong` is called instead.
   */
  onDouble?: (index: number) => void;
  /**
   * False for a tool that asks for a hold, so that nothing quick sets it off. A
   * function if a setting can change it while the tool is on the page.
   */
  doubleTap?: boolean | (() => boolean);
  /** How long a hold takes. */
  longMs?: number;
  /**
   * Take a tap although the finger slid to another part before it lifted. Right for a
   * grid, where a hurried tap ends in the next cell. Wrong for keys, where sliding off
   * is how a press is taken back.
   */
  forgiveDrift?: boolean;
  /**
   * Call `onTap` as the finger lands. For a grid where a tap only moves the cursor:
   * the browser can take a press away before the finger lifts, because it looks like a
   * scroll, and the next digit would go into the cell before.
   */
  tapOnDown?: boolean;
  /**
   * For what is typed on in a hurry. The browser takes a finger that slides 8 px for a
   * scroll, and the press away with it, so it is told that nothing scrolls from here. And
   * a tap counts as soon as the other thumb comes down: a digit goes into the cell that
   * was picked when it was typed, not into the next one. Not for anything in a list.
   */
  quick?: boolean;
}

const LONG_MS = 450;
/** Two taps this close together are a double tap. The browser's own count is put out by one stray tap. */
const DOUBLE_TAP_MS = 400;
/** If the browser calls it a double click, they may be this far apart. */
const DOUBLE_CLICK_MS = 900;
/** A finger rolls a little as it lifts. Further than this, and it was moved on purpose. */
const SLID_PX = 10;
/** A hurried finger slides as it lifts. Further than this, and off the key, is a swipe. */
const SWIPE_PX = 48;
/** The browser's click comes straight after the finger. A later one is from a key or a screen reader. */
const CLICK_MS = 1000;
/** Nobody presses a key this soon after a finger has lifted. */
const NO_KEY_MS = 50;
/** A second tap this soon after the screen has changed, and this near, belongs to the first. */
const SECOND_TAP_MS = 400;
const SECOND_TAP_PX = 48;
/** The page hears of a press late if the phone is slow, but not later than this. */
const LATE_MS = 2000;

interface Press {
  control: HTMLElement;
  /** What it began on, and where. */
  index: number;
  from: { x: number; y: number };
  /** Where it is now. */
  at: { x: number; y: number };
  hold: number | undefined;
  /** Down for longer than a tap. */
  slow: boolean;
  /** Another finger has come down on the same control since. */
  joined: boolean;
  /** Have the tap now. The next finger is about to do something. */
  hurry?: (at: number) => void;
}

/** The fingers that are down on a control, by pointerId. */
const presses = new Map<number, Press>();
/** When a finger or a mouse last came down or lifted, and where it last came down. */
let lastPointer = -Infinity;
/** When the page was done with the last finger that lifted. Some browsers date the click from then. */
let lifted = -Infinity;
let lastDown: { x: number; y: number } | null = null;
/** Who alone may have the click of the last press. Null if anything may. */
let clickFor: HTMLElement | 'nobody' | null = null;
/** When the screen last changed, and the press that did it for as long as a second tap may follow. */
let changedAt = -Infinity;
let spent: { x: number; y: number; until: number } | null = null;

/**
 * When it happened, and not when the page got to hear of it. After a sleep the
 * browser's clock for this may be off, and then the page's own has to do.
 */
function when(e: Event): number {
  const now = performance.now();
  const late = now - e.timeStamp;
  return late >= 0 && late < LATE_MS ? e.timeStamp : now;
}

/**
 * From a finger or a mouse. A key and a screen reader say 0 for `detail`, or come on their
 * own. But VoiceOver on an iPhone sends all that a finger does, and then a click with 0.
 * What the game presses itself, such as a field for a file, is not trusted and never held up.
 */
const fromPointer = (e: MouseEvent): boolean =>
  e.isTrusted && when(e) - Math.max(lastPointer, lifted) < (e.detail === 0 ? NO_KEY_MS : CLICK_MS);

function forget(id: number): void {
  window.clearTimeout(presses.get(id)?.hold);
  presses.delete(id);
}

/** The fingers that are down have done their work. Neither they nor their click press anything more. */
export function dropPresses(): void {
  for (const id of [...presses.keys()]) forget(id);
  clickFor = 'nobody';
}

/**
 * Call it when a page has taken the place of another, and not when the same page was
 * only drawn again.
 *
 * A finger that taps twice by habit has changed the page with the first tap, and the
 * second would press whatever has come up in that place. For 400 ms it does nothing
 * there. Everything else answers at once. If a key changed the page, or the last press
 * was more than `within` ago, there is no second tap to wait for.
 */
export function screenChanged(within = CLICK_MS): void {
  dropPresses();
  changedAt = performance.now();
  if (lastDown === null || changedAt - lastPointer >= within) return;
  spent = { ...lastDown, until: changedAt + SECOND_TAP_MS };
}

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      const at = when(e);
      forget(e.pointerId);
      // What the other thumb is still on was pressed before this, and comes before it.
      for (const press of [...presses.values()]) press.hurry?.(at);
      lastPointer = at;
      lastDown = { x: e.clientX, y: e.clientY };
      const again = spent !== null && at <= spent.until && Math.hypot(e.clientX - spent.x, e.clientY - spent.y) <= SECOND_TAP_PX;
      // Or it was meant for the screen before, and a slow phone only brings it now.
      const ignored = again || at < changedAt;
      clickFor = ignored ? 'nobody' : null;
      if (ignored) e.stopImmediatePropagation();
    },
    true,
  );
  window.addEventListener('pointerup', (e) => void (lastPointer = when(e)), true);
  // Once the control it began on has had its turn.
  window.addEventListener('pointerup', () => void (lifted = performance.now()));
  for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, (e) => forget(e.pointerId));
  // A finger reports to the control it began on, wherever it has gone.
  window.addEventListener(
    'pointermove',
    (e) => {
      const press = presses.get(e.pointerId);
      if (press) press.at = { x: e.clientX, y: e.clientY };
    },
    true,
  );

  /*
   * After a tap the browser sends a click to whatever is under the finger by then. If
   * the tap has opened something, that is a button nobody has pressed. A field takes the
   * keyboard from the mousedown just before that click, so both are stopped.
   */
  for (const type of ['mousedown', 'click'] as const) {
    window.addEventListener(
      type,
      (e) => {
        if (clickFor === null || !fromPointer(e)) return;
        if (clickFor !== 'nobody' && clickFor.contains(e.target as Node)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  }
}

/**
 * Taps, double taps and holds on `control`. For one with several parts, such as a
 * keypad or a grid, `indexOf` gives the number of the part an element belongs to, or
 * -1 if it is none.
 */
export function bindTap(control: HTMLElement, opts: TapOptions, indexOf: (node: Element) => number = () => 0): void {
  /** The last two taps. For a double tap both have to hit the same part: two digits typed in a hurry are two digits. */
  const taps: { index: number; at: number }[] = [];

  /** The part a finger is on. The browser goes on naming the one it began on, so if it has moved, look what is there. */
  const partUnder = ({ index, from, at }: Press): number => {
    if (Math.hypot(at.x - from.x, at.y - from.y) <= SLID_PX) return index;
    const under = document.elementFromPoint(at.x, at.y);
    return under !== null && control.contains(under) ? indexOf(under) : -1;
  };

  /** Gone too far for a tap, and to something else. The browser would have made a scroll of it. */
  const swiped = (press: Press): boolean =>
    opts.quick === true && !opts.forgiveDrift && Math.hypot(press.at.x - press.from.x, press.at.y - press.from.y) > SWIPE_PX && partUnder(press) !== press.index;

  const double = (index: number): void => {
    taps.length = 0;
    const { doubleTap = true } = opts;
    if (typeof doubleTap === 'function' ? doubleTap() : doubleTap) (opts.onDouble ?? opts.onLong)?.(index);
  };

  const tap = (index: number, at: number): void => {
    const before = taps.at(-1);
    taps.push({ index, at });
    if (taps.length > 2) taps.shift();
    opts.onTap?.(index);
    if (before?.index === index && at - before.at < DOUBLE_TAP_MS) double(index);
  };

  if (opts.quick) control.style.touchAction = 'none';

  control.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Even if the control is gone when the finger lifts, as a pause screen is after a hold.
    clickFor = control;
    const index = indexOf(e.target as Element);
    const from = { x: e.clientX, y: e.clientY };
    const press: Press = { control, index, from, at: from, hold: undefined, slow: false, joined: false };
    // Two thumbs may type at once, so every finger has a press of its own. But the second
    // ends the hold of the first, and a thumb that only rests there does nothing.
    if (index >= 0) for (const other of presses.values()) if (other.control === control) other.joined = true;
    presses.set(e.pointerId, press);
    if (index < 0) return;
    press.hold = window.setTimeout(() => {
      press.slow = true;
      // Not if it has slid off to something else.
      if (!press.joined && partUnder(press) === index) opts.onLong?.(index);
    }, opts.longMs ?? LONG_MS);
    if (opts.tapOnDown) opts.onTap?.(index);
    else if (opts.quick) {
      press.hurry = (at) => {
        if (press.slow || swiped(press)) return;
        forget(e.pointerId);
        tap(index, at);
      };
    }
  });

  control.addEventListener('pointerup', (e) => {
    const press = presses.get(e.pointerId);
    // It began on something else, or on a screen that is gone.
    if (press?.control !== control) return;
    forget(e.pointerId);
    if (press.slow && (press.joined || opts.onLong !== undefined)) {
      taps.length = 0;
      return;
    }

    // Where it lifted, or where it began if it lifted on a gap between two keys. Held and then
    // moved, it means the place it has come to, or nothing if that is outside.
    press.at = { x: e.clientX, y: e.clientY };
    // A hurried finger means what it came down on, even if that has been drawn anew since.
    const part = opts.quick && e.pointerType !== 'mouse' ? press.index : indexOf(e.target as Element);
    const index = press.slow ? partUnder(press) : part >= 0 ? part : press.index;
    if (index < 0 || (index !== press.index && !opts.forgiveDrift) || swiped(press)) return;

    if (opts.tapOnDown) {
      // It has had its tap. The cursor follows a finger that slid, but not away from
      // the cell another finger has picked since.
      if (index !== press.index && !press.joined) opts.onTap?.(index);
      return;
    }

    tap(index, when(e));
  });

  control.addEventListener('pointerleave', (e) => {
    const press = presses.get(e.pointerId);
    if (press?.control === control) window.clearTimeout(press.hold);
  });

  // A slower pair that is a double click to the browser. One counted above has emptied `taps`.
  control.addEventListener('dblclick', (e) => {
    const index = indexOf(e.target as Element);
    if (index < 0) return;
    e.preventDefault();
    if (taps.length === 2 && taps.every((tap) => tap.index === index) && when(e) - taps[0].at < DOUBLE_CLICK_MS) double(index);
  });

  // Enter, Space and a screen reader's press come as a click with no finger before it.
  control.addEventListener('click', (e) => {
    if (fromPointer(e)) return;
    const index = indexOf(e.target as Element);
    if (index >= 0) opts.onTap?.(index);
  });

  // A hold would bring up the phone's own menu.
  control.addEventListener('contextmenu', (e) => e.preventDefault());
}
