/**
 * The page around a game: its colours, and what happens if the game does not start.
 *
 * The other half is build/page.ts, which has to be among the plugins in
 * vite.config.ts. It puts a script into the head of the page, and that is what
 * does the work here, because it is there before the game is.
 */
interface Head {
  look(theme: string, colour: string): void;
  started(): void;
  rescue(why: string): void;
}

const head = (): Head | undefined => (window as Window & { dandoku?: Head }).dandoku;

/**
 * Show a theme: `theme` goes on <html data-theme> for the stylesheet, and `colour` to
 * the bars of the browser and the phone. Scrollbars go with it, light if the name ends
 * in `day`. The next time, the page opens in them.
 */
export function showTheme(theme: string, colour: string): void {
  document.documentElement.dataset.theme = theme;
  head()?.look(theme, colour);
}

/** Start the game. If it breaks down on the way, the player is told, and can put it right. */
export function start(game: () => void): void {
  try {
    game();
  } catch (error) {
    head()?.rescue(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    throw error;
  }
  head()?.started();
}
