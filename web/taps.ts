/**
 * Taps, double taps and holds, with fingers, a mouse or the keyboard.
 *
 * A press belongs to the screen it began on. When another page comes up, or a panel
 * opens or closes, the fingers that are down press nothing any more, and the click
 * the browser sends after them goes nowhere. Panels see to that themselves. For a page
 * the game calls `screenChanged()`.
 *
 * The browser takes a finger that slides 8 px, little more than a millimetre, for a scroll,
 * and the press away with it, even where there is nothing to scroll. There the press is
 * given back, also to a link or a button that only listens for a click. Nothing has to be done
 * for it.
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
   * Give the part under the finger the class `holding` while its hold is under way: from when
   * the finger lands until the hold goes off, or no longer would. The stylesheet makes a light of
   * it. A function if a setting can change it while the control is on the page.
   */
  light?: boolean | (() => boolean);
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
   * For what is typed on in a hurry. The browser is told that nothing scrolls from here, so
   * a finger may slide even in a low window, where the page does scroll. And a tap counts
   * as soon as the other thumb comes down: a digit goes into the cell that was picked when
   * it was typed, not into the next one. Not for anything in a list.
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
/** A hurried finger slides as it lifts. Further than this is a swipe, unless it is still on a quick key. */
const SWIPE_PX = 48;
/** A finger that has moved less lies still to every browser, and the click comes by itself. */
const STILL_PX = 8;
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
  /** And not the mouse. */
  finger: boolean;
  hold: number | undefined;
  /** Puts its light on or out, by whether the hold would still go off. */
  relight?: () => void;
  /** Down for longer than a tap. */
  slow: boolean;
  /** Another finger has come down on the same control since. */
  joined: boolean;
  /** Another finger has been down at the same time, wherever. Then no click comes for either. */
  crowded: boolean;
  /** It lifts. Missing for a button that only listens for a click. */
  lift?: (target: Element, at: number) => void;
  /** Have the tap now. The next finger is about to do something. */
  hurry?: (at: number) => void;
}

/** The fingers that are down on a control, by pointerId. */
const presses = new Map<number, Press>();
/** The one the browser has taken for a scroll where nothing can scroll. It is still down. */
let taken = -1;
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

function begin(e: PointerEvent, control: HTMLElement, index: number): Press {
  const from = { x: e.clientX, y: e.clientY };
  const finger = e.pointerType !== 'mouse';
  const press: Press = { control, index, from, at: from, finger, hold: undefined, slow: false, joined: false, crowded: !e.isPrimary };
  presses.set(e.pointerId, press);
  return press;
}

/** The hold has gone off, or is not to. */
function endHold(press: Press): void {
  window.clearTimeout(press.hold);
  press.hold = undefined;
  press.relight?.();
}

function forget(id: number): void {
  const press = presses.get(id);
  presses.delete(id);
  if (press) endHold(press);
}

const moved = ({ from, at }: Press): number => Math.hypot(at.x - from.x, at.y - from.y);

/** Whether the finger has gone a way in which something can scroll: the page, or a list the control is in. */
function pulls({ control, from, at }: Press): boolean {
  // A page the player has made larger can be moved about in its window.
  if ((window.visualViewport?.scale ?? 1) > 1.01) return true;
  const across = Math.abs(at.x - from.x) > STILL_PX;
  const along = Math.abs(at.y - from.y) > STILL_PX;
  const page = document.documentElement;
  // Not its clientHeight. That leaves out what a phone gains when its address bar goes away.
  if ((across && page.scrollWidth > window.innerWidth + 1) || (along && page.scrollHeight > window.innerHeight + 1)) return true;
  for (let box: HTMLElement | null = control; box !== null && box !== page; box = box.parentElement) {
    const wide = across && box.scrollWidth > box.clientWidth + 1;
    const high = along && box.scrollHeight > box.clientHeight + 1;
    if (!wide && !high) continue;
    const { overflowX, overflowY } = getComputedStyle(box);
    if ((wide && /auto|scroll/.test(overflowX)) || (high && /auto|scroll/.test(overflowY))) return true;
  }
  return false;
}

/** The click that no browser sends for a finger that has slid or was not the only one. */
function click(press: Press): void {
  // A thumb that only rests on a button does nothing.
  if ((press.crowded && press.slow) || moved(press) > SWIPE_PX || !press.control.isConnected) return;
  press.control.click();
  // In case this browser does send one.
  clickFor = 'nobody';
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
      // A second finger, or one that was never heard of again.
      forget(taken);
      taken = -1;
      for (const press of [...presses.values()]) {
        press.crowded = true;
        // What the other thumb is still on was pressed before this, and comes before it.
        press.hurry?.(at);
      }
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
  // Once the control it is on has had its turn. What is left is one that listens for a click.
  window.addEventListener('pointerdown', (e) => {
    const button = (e.target as Element).closest<HTMLElement>('button, a[href], [role="switch"]');
    if (button === null || e.pointerType === 'mouse' || (presses.get(e.pointerId)?.index ?? -1) >= 0) return;
    const press = begin(e, button, 0);
    press.hold = window.setTimeout(() => (press.slow = true), LONG_MS);
  });
  window.addEventListener('pointerup', (e) => {
    const press = presses.get(e.pointerId);
    forget(e.pointerId);
    if (press?.finger && !press.lift) {
      press.at = { x: e.clientX, y: e.clientY };
      if (press.crowded || moved(press) > STILL_PX) click(press);
    }
    lifted = performance.now();
  });
  // A finger reports to the control it began on, wherever it has gone.
  window.addEventListener(
    'pointermove',
    (e) => {
      const press = presses.get(e.pointerId);
      if (!press) return;
      press.at = { x: e.clientX, y: e.clientY };
      press.relight?.();
    },
    true,
  );

  /*
   * Once the browser has taken a finger for a scroll, none of these events tells of it any
   * more. Those for touches do, until it lifts.
   */
  window.addEventListener('pointercancel', (e) => {
    const press = presses.get(e.pointerId);
    if (press && e.pointerType === 'touch' && !press.crowded && !pulls(press)) taken = e.pointerId;
    else forget(e.pointerId);
  });
  const follow = (e: TouchEvent): void => {
    const press = presses.get(taken);
    if (!press) return;
    press.at = { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
    press.relight?.();
    // It may turn on the way, and pull the page along after all.
    if (pulls(press)) forget(taken);
  };
  window.addEventListener('touchmove', follow, { capture: true, passive: true });
  window.addEventListener(
    'touchend',
    (e) => {
      follow(e);
      const press = presses.get(taken);
      forget(taken);
      if (!press) return;
      lastPointer = when(e);
      if (press.lift) press.lift(e.target as Element, lastPointer);
      else click(press);
      lifted = performance.now();
    },
    { capture: true, passive: true },
  );
  // The phone wants the finger for itself, for its own swipe back or because of a call.
  window.addEventListener('touchcancel', () => forget(taken));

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
  const partUnder = (press: Press): number => {
    if (moved(press) <= SLID_PX) return press.index;
    const under = document.elementFromPoint(press.at.x, press.at.y);
    return under !== null && control.contains(under) ? indexOf(under) : -1;
  };

  /** All of the part that a node is in. */
  const whole = (node: Element, index: number): Element => {
    const around = node.parentElement;
    return node !== control && around !== null && indexOf(around) === index ? whole(around, index) : node;
  };

  /** Gone too far for a tap. */
  const swiped = (press: Press): boolean =>
    !opts.forgiveDrift && moved(press) > SWIPE_PX && (opts.quick ? partUnder(press) !== press.index : press.finger);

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

  const lift = (press: Press, target: Element, at: number): void => {
    if (press.slow && (press.joined || opts.onLong !== undefined)) {
      taps.length = 0;
      return;
    }

    // Where it lifted, or where it began if it lifted on a gap between two keys. Held and then
    // moved, it means the place it has come to, or nothing if that is outside. And a hurried
    // finger means what it came down on, even if that has been drawn anew since.
    const part = opts.quick && press.finger ? press.index : indexOf(target);
    const index = press.slow ? partUnder(press) : part >= 0 ? part : press.index;
    if (index < 0 || (index !== press.index && !opts.forgiveDrift) || swiped(press)) return;

    if (opts.tapOnDown) {
      // It has had its tap. The cursor follows a finger that slid, but not away from
      // the cell another finger has picked since.
      if (index !== press.index && !press.joined) opts.onTap?.(index);
      return;
    }

    tap(index, at);
  };

  if (opts.quick) control.style.touchAction = 'none';

  control.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Even if the control is gone when the finger lifts, as a pause screen is after a hold.
    clickFor = control;
    const index = indexOf(e.target as Element);
    // Two thumbs may type at once, so every finger has a press of its own. But the second
    // ends the hold of the first, and a thumb that only rests there does nothing.
    if (index >= 0) {
      for (const other of presses.values()) {
        if (other.control !== control) continue;
        other.joined = true;
        other.relight?.();
      }
    }
    const press = begin(e, control, index);
    press.lift = (target, at) => lift(press, target, at);
    if (index < 0) return;
    // Not if it has slid off to something else.
    const stays = (): boolean => !press.joined && partUnder(press) === index;
    press.hold = window.setTimeout(() => {
      endHold(press);
      press.slow = true;
      if (stays()) opts.onLong?.(index);
    }, opts.longMs ?? LONG_MS);
    const { light = false } = opts;
    if (typeof light === 'function' ? light() : light) {
      const part = whole(e.target as Element, index);
      press.relight = () => void part.classList.toggle('holding', press.hold !== undefined && stays());
      press.relight();
    }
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
    press.at = { x: e.clientX, y: e.clientY };
    lift(press, e.target as Element, when(e));
  });

  control.addEventListener('pointerleave', (e) => {
    const press = presses.get(e.pointerId);
    // The browser says so as well when it takes a finger that is still there.
    if (press?.control === control && e.pointerId !== taken) endHold(press);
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
