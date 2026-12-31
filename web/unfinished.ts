/**
 * The games that were left before they were solved: a tap picks one up again, and the bin
 * beside it throws it away. It goes in a panel, or on a page such as Stats. With it comes all
 * that is said of them elsewhere: on the button that leads here, on the one that throws all of
 * them away, and when the oldest has to make room.
 *
 * The look is up to the game's stylesheet: `.summary` for the line above the list, which is
 * `.unfinished-picker`, and `.unfinished-row` for a row. In a row are the game, `.statrow.open`,
 * and the bin, `.rowx`. The game has its name and then three times `.when`: `.what` it is, how
 * long ago it was left in `.since`, and the time. All four go beside each other where there is
 * room. On a phone `.what` belongs underneath: `grid-area: 2 / 1 / auto / -1`.
 */
import { el, formatDate, formatTime, timeAgo } from './dom.ts';
import { binIcon } from './icons.ts';
import { confirmDialog, toast } from './panels.ts';
import { list as listed, many, word } from './words.ts';

export interface UnfinishedGame {
  /** What the player knows it by, such as "K2-104". */
  name: string;
  /** Its belt, and its size or its kind. */
  what: string;
  /** When it was put down. Older saves may not say. */
  savedAt?: number;
  /** How long it has been played. It can be left out, for a list such as that on Stats which shows something else. */
  elapsedMs?: number;
  /** How far it is, if the game counts that: "45%", or a score. It is shown before the time. */
  done?: string;
  /** Go on with it. */
  resume: () => void;
  /** What is asked before it goes: what is lost with it, and what is kept. */
  question: string;
  /** Throw it away. */
  discard: () => void;
}

/**
 * The list with a line above it. `games` is asked again whenever one has gone, and after that
 * `gone` is told how many are left: for the page underneath, and to close a panel with none.
 * `ask` is for a game that draws its questions its own way.
 */
export function unfinishedGames(games: () => UnfinishedGame[], gone: (left: number) => void = () => {}, ask = confirmDialog): HTMLElement {
  const summary = el('p', { class: 'summary' });
  const list = el('div', { class: 'unfinished-picker' });

  const row = ({ name, what, savedAt, elapsedMs, done, resume, question, discard }: UnfinishedGame): HTMLElement => {
    // The time is in brackets, or it would read as another date beside the first.
    const time = elapsedMs === undefined ? undefined : `(${formatTime(elapsedMs)})`;
    const game = el(
      'button',
      { class: 'statrow open', type: 'button', 'aria-label': `Resume ${name}` },
      el('span', {}, name),
      el('span', { class: 'when what' }, what),
      el('span', { class: 'when since', title: savedAt && formatDate(savedAt) }, savedAt ? timeAgo(savedAt) : ''),
      el('span', { class: 'when' }, [done, time].filter(Boolean).join(' · ')),
    );
    game.addEventListener('click', resume);

    const bin = el('button', { class: 'rowx', type: 'button', 'aria-label': `Throw away ${name}`, title: 'Throw this game away' }, binIcon());
    bin.addEventListener('click', () => {
      const go = (): void => {
        discard();
        const left = draw();
        toast(`${name} thrown away`);
        gone(left);
      };
      ask(question, go, 'Throw away');
    });
    return el('div', { class: 'unfinished-row' }, game, bin);
  };

  const draw = (): number => {
    const all = games();
    summary.textContent =
      all.length === 0
        ? 'No unfinished games.'
        : `${many(all.length, 'unfinished game')}. Tap ${word(all.length, 'it', 'one')} to pick it up again, or the bin to throw it away.`;
    list.replaceChildren(...all.map(row));
    return all.length;
  };

  draw();
  return el('div', {}, summary, list);
}

/** What the button that leads to them says: "Resume K2-104", or "3 unfinished games". */
export const resumeWords = (names: string[]): string => (names.length === 1 ? `Resume ${names[0]}` : many(names.length, 'unfinished game'));

/**
 * The button that throws all of them away after one question, for below the list on Stats.
 * `gone` is told when that is done, to draw the list and what counts them again.
 */
export function throwAllAway(games: () => UnfinishedGame[], gone: () => void, ask = confirmDialog): HTMLButtonElement {
  const button = el('button', { class: 'btn wide', type: 'button' }, 'Throw all away');
  button.addEventListener('click', () => {
    const count = games().length;
    if (count === 0) return toast('No unfinished games.');
    ask(
      `Throw away ${word(count, 'the unfinished game', `all ${count} unfinished games`)}? ${word(count, 'Its', 'Their')} progress goes. ` +
        'Best times stay, and puzzles you have not solved go back into the pool.',
      () => {
        for (const { discard } of [...games()]) discard();
        toast(`${many(count, 'game')} thrown away`);
        gone();
      },
      'Throw away',
    );
  });
  return button;
}

/** Says which games had to make room for the one being played, if any had to. No more than `kept` are stored. */
export function sayRemoved(names: string[], kept: number): void {
  if (names.length === 0) return;
  const which = names.length > 3 ? ` ${names.length}` : `, ${listed(names)},`;
  // There is no other notice of it, so it stays long enough to be read.
  toast(`Only ${kept} unfinished games are kept. The oldest${which} ${word(names.length, 'was', 'were')} removed.`, 6000);
}
