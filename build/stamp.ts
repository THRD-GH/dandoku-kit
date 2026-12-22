/**
 * The build stamp a game shows, in the form Vite's `define` takes.
 *
 * The time is the commit's, not the clock's. dandoku.com builds every game again
 * whenever one of them changes, and a clock in the bundle would make each of
 * those a new version: a download and a "new version" notice for every player,
 * with nothing new in the game.
 */
import { execFileSync } from 'node:child_process';

function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** `define: buildStamp()` in vite.config.ts. A `+` after the commit means uncommitted changes. */
export function buildStamp(): Record<string, string> {
  let commit = 'dev';
  let time = new Date().toISOString();
  try {
    const head = git('rev-parse', '--short=7', 'HEAD');
    const changed = git('status', '--porcelain') !== '';
    time = new Date(git('log', '-1', '--format=%cI')).toISOString();
    commit = changed ? `${head}+` : head;
  } catch {
    // Not a git checkout. The game still builds, as 'dev'.
  }
  return { __BUILD_COMMIT__: JSON.stringify(commit), __BUILD_TIME__: JSON.stringify(time) };
}
