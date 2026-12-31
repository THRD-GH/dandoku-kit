/**
 * Day, night and high contrast, and the button on the bar that goes from light to dark and
 * back. The three share one button. From day it goes to the dark theme that was last in use,
 * so that a player on high contrast is not moved to night by a tap that said nothing about
 * it. The button shows what a tap will bring: a moon by day, a sun in the dark.
 *
 * It looks like the other buttons on the bar, with the class `.icon-button`.
 */
import { el } from './dom.ts';
import { moonIcon, sunIcon } from './icons.ts';

export type Theme = 'day' | 'night' | 'contrast';

/** The two settings a game keeps for this. */
export interface ThemeSettings {
  theme: Theme;
  /** The dark theme that was last in use. */
  darkTheme: 'night' | 'contrast';
}

/** The three as they are called in Settings. */
export const THEMES: { value: Theme; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'night', label: 'Night' },
  { value: 'contrast', label: 'High contrast' },
];

/** The theme a tap on the button brings. */
export const nextTheme = ({ theme, darkTheme }: ThemeSettings): Theme => (theme === 'day' ? darkTheme : 'day');

function paint(button: HTMLElement, settings: ThemeSettings): void {
  const next = nextTheme(settings);
  const words = `Switch to ${next === 'contrast' ? 'high contrast' : next}`;
  button.replaceChildren(next === 'day' ? sunIcon() : moonIcon());
  button.setAttribute('aria-label', words);
  button.title = words;
}

/** The button. `choose` gets the theme that was asked for, and keeps and shows it. */
export function themeToggle(settings: () => ThemeSettings, choose: (theme: Theme) => void): HTMLButtonElement {
  const button = el('button', { class: 'icon-button theme-toggle', type: 'button' });
  paint(button, settings());
  button.addEventListener('click', () => choose(nextTheme(settings())));
  return button;
}

/** Every such button on the page, once the theme has changed. Settings lies over the bar, and can change it too. */
export function paintThemeToggles(settings: ThemeSettings): void {
  for (const button of document.querySelectorAll<HTMLElement>('.theme-toggle')) paint(button, settings);
}
