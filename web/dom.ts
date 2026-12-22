/** Small helpers for building pages by hand. The games use no framework. */

/** Put in by vite.config.ts, from build/stamp.ts. */
declare const __BUILD_COMMIT__: string;
declare const __BUILD_TIME__: string;

type Attributes = Record<string, string | number | boolean | undefined>;
type Child = Node | string | null | undefined | false;

/**
 * An element with its attributes and what goes inside it. "class" and "text"
 * mean what they say, true gives an attribute without a value, and anything
 * undefined, null or false is left out.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    if (name === 'class') node.className = String(value);
    else if (name === 'text') node.textContent = String(value);
    else node.setAttribute(name, value === true ? '' : String(value));
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

export function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/** Give the browser's own bars, and the phone's, the colour of the current theme. */
export function setThemeColour(colour: string): void {
  let tag = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!tag) {
    tag = document.createElement('meta');
    tag.name = 'theme-color';
    document.head.append(tag);
  }
  tag.content = colour;
}

// ------------------------------------------------------------- numbers and times

/** "1 puzzle", "3 puzzles". */
export function many(count: number, one: string, more = `${one}s`): string {
  return `${count} ${count === 1 ? one : more}`;
}

const two = (n: number): string => String(n).padStart(2, '0');

/** A clock: 04:09, or 1:04:09 after an hour. */
export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const seconds = two(total % 60);
  const minutes = two(Math.floor(total / 60) % 60);
  const hours = Math.floor(total / 3600);
  return hours > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
}

/** The gap between two times, short enough to read at a glance: 20s, or 1:05. */
export function shortTime(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}:${two(seconds % 60)}`;
}

/** 2026-12-22, in the player's own time zone. */
export function formatDate(epochMs: number): string {
  const day = new Date(epochMs);
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
}

/**
 * How long ago, for a list of unfinished games. Hours and days are enough to
 * tell which one a player was in the middle of, so minutes are left out.
 */
export function timeAgo(epochMs: number, now = Date.now()): string {
  const minutes = Math.max(0, (now - epochMs) / 60_000);
  if (minutes < 45) return 'just now';

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${many(hours, 'hour')} ago`;

  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;

  const weeks = Math.round(days / 7);
  if (weeks < 5) return `${many(weeks, 'week')} ago`;

  const months = Math.round(days / 30);
  return months < 12 ? `${many(months, 'month')} ago` : formatDate(epochMs);
}

/**
 * Which build this is, with its time in the player's own time zone. An installed
 * game can be a version behind until its worker has fetched the new one, and
 * this is how to tell.
 */
export function buildStamp(): string {
  const when = new Date(__BUILD_TIME__);
  const stamp = Number.isNaN(when.valueOf())
    ? __BUILD_TIME__
    : when.toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
  return `build ${__BUILD_COMMIT__} · ${stamp}`;
}
