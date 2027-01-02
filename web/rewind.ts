/**
 * "Rewind to before a mistake": the question before it, and what is said afterwards. Check offers
 * it when it has found something wrong, and the menu of a puzzle has it too.
 */
import { el } from './dom.ts';
import { keepClear } from './keep-clear.ts';
import { openOverlay, toast } from './panels.ts';
import { many } from './words.ts';

/**
 * `steps` is how many lead back to before the mistake: `sinceWrong` in `steps.ts` counts them.
 * `rewind` takes them back, draws the board and stores it. `page` is what `keepClear` takes. With
 * it the question stays off the cells that Check has just marked, as a hint does.
 */
export function offerRewind(title: string, steps: number, rewind: () => void, page?: Parameters<typeof keepClear>[2]): void {
  if (steps === 0) {
    toast(`${title}: no history to wind back`);
    return;
  }
  const stay = el('button', { class: 'btn' }, 'Leave it');
  const go = el('button', { class: 'btn primary' }, 'Rewind');
  const panel = el(
    'div',
    { class: page ? 'panel hint' : 'panel' },
    el('h2', {}, title),
    el(
      'p',
      {},
      `Rewind takes the board back ${many(steps, 'move')}, to the last position where everything was still right. ` +
        'Redo puts it all back if you change your mind.',
    ),
    el('div', { class: 'panel-footer two' }, stay, go),
  );
  const close = openOverlay(() => panel, { overlayClass: page && 'hint-sheet', onClosed: () => letGo?.() });
  const letGo = page && keepClear(panel.parentElement!, panel, page);
  stay.addEventListener('click', close);
  go.addEventListener('click', () => {
    close();
    rewind();
    toast(`Wound back ${many(steps, 'move')}`);
  });
}
