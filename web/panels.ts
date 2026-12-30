/**
 * Panels over the page, and short messages at the foot of it.
 *
 * An open panel has the keyboard to itself, and a screen reader is told its name. The
 * tap that opened it presses nothing in it, and a tap that closes it nothing behind it.
 * The game only has to keep its own keys to itself while `overlaysOpen()` is above 0.
 *
 * What it looks like is up to the game's stylesheet: `.overlay` is the shade over the
 * page, `.toast` the message. The panel is whatever the game builds.
 */
import { el } from './dom.ts';
import { dropPresses, screenChanged } from './taps.ts';

export interface PanelOptions {
  /** Whether a tap beside it and Escape close it, as they do unless this is false. Back always does. */
  dismissable?: boolean;
  /**
   * For a panel nobody has asked for, such as the one after a win: it is not closed
   * unread. For its first 400 ms on the screen a tap beside it and Escape do nothing.
   * Its buttons answer at once. With 'all' they wait too: for a panel that comes up in
   * the middle of play, when the next tap is already on its way to the board.
   */
  readFirst?: boolean | 'all';
  /** More classes for the shade. */
  overlayClass?: string;
  /** Called once it has gone, however it went. */
  onClosed?: () => void;
}

const FIRST_MS = 400;

/** The open panels, the one on top last. */
const stack: { close: () => void }[] = [];
const opened: (() => void)[] = [];
const closed: (() => void)[] = [];
let names = 0;

/** Called whenever a panel has opened. */
export const onOverlayOpen = (fn: () => void): void => void opened.push(fn);
/** Called whenever a panel has closed. Another may be about to open in its place. */
export const onOverlayClose = (fn: () => void): void => void closed.push(fn);

export const overlaysOpen = (): number => stack.length;

/** Close the panel on top. False if there was none. */
export function closeTopOverlay(): boolean {
  const top = stack.at(-1);
  top?.close();
  return top !== undefined;
}

/** What Tab stops at inside a panel, in order. */
const stops = (panel: HTMLElement): HTMLElement[] =>
  [...panel.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')].filter(
    (node) => node.tabIndex >= 0 && !node.matches(':disabled') && node.getClientRects().length > 0,
  );

/** Open the panel that `build` returns. It gets a function that closes it, for its buttons, and so does the caller. */
export function openOverlay(build: (close: () => void) => HTMLElement, opts: PanelOptions = {}): () => void {
  const dismissable = opts.dismissable ?? true;
  let unread = Boolean(opts.readFirst);
  /** Where the keyboard was, to go back there afterwards. */
  const before = document.activeElement;

  const entry = {
    close(): void {
      const at = stack.indexOf(entry);
      if (at < 0) return;
      stack.splice(at, 1);
      shade.remove();
      document.removeEventListener('keydown', onKey, true);
      dropPresses();
      // Not if another panel lies on top. That one has the keyboard.
      if (at === stack.length && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
      opts.onClosed?.();
      for (const fn of closed) fn();
    },
  };

  const panel = build(entry.close);
  const shade = el('div', { class: `overlay ${opts.overlayClass ?? ''}`.trim() }, panel);
  // Announced by its heading, or by its question if it has none.
  const heading = panel.querySelector('h2') ?? panel.querySelector('p');
  if (heading !== null) {
    heading.id ||= `panel-name-${++names}`;
    panel.setAttribute('aria-labelledby', heading.id);
  }
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  // The keyboard goes to the panel and not to its first button, or a second Enter would
  // press something nobody had read yet.
  panel.tabIndex = -1;

  const onKey = (e: KeyboardEvent): void => {
    // One press closes one panel, so only the one on top answers.
    if (stack.at(-1) !== entry) return;
    if (e.key === 'Escape' && dismissable) {
      e.stopImmediatePropagation();
      if (!unread) entry.close();
      return;
    }
    if (e.key !== 'Tab') return;
    // Round and round inside the panel, never out to what is behind it.
    const all = stops(panel);
    const here = document.activeElement;
    const [from, to] = e.shiftKey ? [all.at(0), all.at(-1)] : [all.at(-1), all.at(0)];
    if (here !== panel && panel.contains(here) && here !== from) return;
    e.preventDefault();
    to?.focus();
  };

  shade.addEventListener(
    'pointerdown',
    (e) => {
      const beside = e.target === shade;
      if (beside && dismissable && !unread) {
        entry.close();
      } else if (beside || (unread && opts.readFirst === 'all')) {
        // The finger is still down, and must not take the keyboard away from the panel either.
        dropPresses();
        e.stopPropagation();
      }
    },
    true,
  );
  // One of its own buttons has closed it, as the finger lifted or with the click after that.
  // A second tap of that finger would press what was behind it.
  for (const type of ['pointerup', 'touchend', 'click'] as const) {
    panel.addEventListener(type, () => {
      if (!panel.isConnected) screenChanged();
    });
  }

  stack.push(entry);
  document.addEventListener('keydown', onKey, true);
  document.body.append(shade);
  panel.focus({ preventScroll: true });
  // If the panel comes later than that after the last press, nothing of it is still on its way.
  screenChanged(FIRST_MS);
  if (unread) {
    // Counted from the first frame that shows it, which may take a slow phone a while. The
    // callback runs just before that frame is drawn, and a timer set in it just after.
    requestAnimationFrame(() => setTimeout(() => setTimeout(() => (unread = false), FIRST_MS)));
  }
  for (const fn of opened) fn();
  return entry.close;
}

/** A question with a Cancel button. For everything that cannot be taken back. */
export function confirmDialog(question: string, onYes: () => void, yesLabel = 'Yes'): void {
  openOverlay((close) => {
    const cancel = el('button', { class: 'btn' }, 'Cancel');
    const yes = el('button', { class: 'btn primary' }, yesLabel);
    cancel.addEventListener('click', close);
    yes.addEventListener('click', () => {
      close();
      onYes();
    });
    return el(
      'div',
      { class: 'panel' },
      el('p', {}, question),
      el('div', { class: 'actions', style: 'grid-template-columns: 1fr 1fr; margin-top: 12px' }, cancel, yes),
    );
  });
}

// --------------------------------------------------------------- short messages

/** Where the messages are put. A screen reader reads out what changes in it, so it is there before the first one. */
const place = typeof document === 'undefined' ? undefined : el('div', { role: 'status', 'aria-live': 'polite' });
if (place) document.body.append(place);
let timer: ReturnType<typeof setTimeout> | undefined;

/** Take the message away before its time, for example because a panel says the same. */
export function clearToast(): void {
  clearTimeout(timer);
  place?.replaceChildren();
}

/** Say something in a line at the foot of the page. A new message takes the place of the last. */
export function toast(message: string, ms = 2200, extraClass = ''): void {
  clearToast();
  place?.append(el('div', { class: `toast ${extraClass}`.trim() }, message));
  timer = setTimeout(clearToast, ms);
}
