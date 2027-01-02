/**
 * The foot of a game's main page: the way to the home page with the other games, and below it
 * which build this is. Somebody who comes by a shared link, or from the home screen of a phone,
 * where there is no address bar, would not know of the other games without it.
 */
import { buildStamp, el } from './dom.ts';

export const footer = (): HTMLElement =>
  el(
    'footer',
    { class: 'main-footer' },
    // Every game lies one folder below the home page.
    el('a', { class: 'more-games', href: '../' }, 'More games on DanDoku', el('span', { 'aria-hidden': 'true' }, ' ›')),
    el('p', { class: 'build-stamp' }, buildStamp()),
  );
