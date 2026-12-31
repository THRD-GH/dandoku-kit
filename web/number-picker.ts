/**
 * Choosing a puzzle by its number: a box to type one in, and under it the numbers that are
 * still to be played, a hundred at a time.
 *
 * The look is up to the game's stylesheet: `.picker-jump` for the box and its button,
 * `.picker-ranges` for the hundreds, with `.on` for the one that is shown, `.summary` for the
 * line about them, and `.picker` for the numbers. All the buttons are `.btn`.
 */
import { el } from './dom.ts';
import { toast } from './panels.ts';

export interface Numbers {
  /** How many puzzles there are. The first is number 1. */
  size: number;
  /** The numbers that are still to be played. Only these are in the list. */
  free: Iterable<number>;
  /**
   * Whether a puzzle is under way. It is not in the list, but can be typed in and picked up
   * again. A game that lets any of them be played once more says yes to all.
   */
  underWay: (n: number) => boolean;
  /** What a puzzle is called, such as "K2-104". */
  name: (n: number) => string;
  /** This one was chosen: close the panel and open it. */
  play: (n: number) => void;
  /** How many numbers are shown at a time. */
  perTab?: number;
  /** What is said when there is none left in the list, if they cannot be put back in Stats. */
  allPlayed?: string;
}

const PUT_BACK = 'Every puzzle here has been played. Put some back in Stats.';

export function numberPicker({ size, free, underWay, name, play, perTab = 100, allPlayed = PUT_BACK }: Numbers): HTMLElement {
  const open = new Set(free);
  const button = (label: string, press: () => void): HTMLButtonElement => {
    const node = el('button', { class: 'btn', type: 'button' }, label);
    node.addEventListener('click', press);
    return node;
  };

  // ------------------------------------------------------------- the numbers

  const summary = el('p', { class: 'summary' });
  const grid = el('div', { class: 'picker' });
  const ranges = Array.from({ length: Math.ceil(size / perTab) }, (_, i) => {
    const from = i * perTab + 1;
    const to = Math.min(size, from + perTab - 1);
    const numbers = Array.from({ length: to - from + 1 }, (_, k) => from + k).filter((n) => open.has(n));
    const tab = button(`${from}–${to}`, () => show(i));
    tab.disabled = numbers.length === 0;
    return { from, to, numbers, tab };
  });

  const show = (current: number): void => {
    for (const [i, { tab }] of ranges.entries()) {
      tab.classList.toggle('on', i === current);
      tab.setAttribute('aria-pressed', String(i === current));
    }
    const { from, to, numbers } = ranges[current];
    const showing = ranges.length > 1 ? ` · showing ${from} to ${to}` : '';
    summary.textContent = open.size === 0 ? allPlayed : `${open.size} of ${size} available${showing}`;
    grid.replaceChildren(...numbers.map((n) => button(name(n), () => play(n))));
  };

  // -------------------------------------------------------- straight to a number

  const box = el('input', { type: 'number', min: 1, max: size, inputmode: 'numeric', placeholder: 'no.', 'aria-label': 'Go to number' });
  const go = (): void => {
    const n = Number(box.value);
    if (!Number.isInteger(n) || n < 1 || n > size) toast(`Pick a number between 1 and ${size}`);
    else if (open.has(n) || underWay(n)) play(n);
    else toast(`${name(n)} has been played. Put it back in Stats.`);
  };
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') go();
  });

  // It opens on the first hundred that still has something to play.
  show(Math.max(0, ranges.findIndex(({ numbers }) => numbers.length > 0)));
  return el(
    'div',
    {},
    el('div', { class: 'picker-jump' }, el('label', {}, 'Go to'), box, button('Go', go)),
    ranges.length > 1 && el('div', { class: 'picker-ranges' }, ...ranges.map(({ tab }) => tab)),
    summary,
    grid,
  );
}
