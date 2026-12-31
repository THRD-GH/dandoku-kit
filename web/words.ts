/**
 * The grammar of a sentence with a number or a list in it, once for all games. One that is put
 * together by hand sooner or later says "1 games" or "a 8", so the check that every build
 * starts with looks for those. Nothing here needs a page: a game's rules can use it as well.
 */

/** The word alone: "hint" for 1 and "hints" for any other number. What takes no s is named: word(n, 'is', 'are'). */
export const word = (count: number, one: string, more = `${one}s`): string => (count === 1 ? one : more);

/** With its number: "1 puzzle", "3 puzzles". There can be more to it: many(n, 'entry is', 'entries are'). */
export const many = (count: number, one: string, more?: string): string => `${count} ${word(count, one, more)}`;

/** "1", "1 and 4", "1, 4 and 7", or with "or" before the last. */
export const list = (parts: readonly (string | number)[], last: 'and' | 'or' = 'and'): string =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${last} ${parts[parts.length - 1]}`;

/** A number with its article: "a 5", "an 8", "an 11". */
export const aNumber = (n: number): string => `${/^(8|11$|18$)/.test(String(n)) ? 'an' : 'a'} ${n}`;
