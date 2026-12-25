/**
 * The days on which a puzzle was solved, and the streak they make.
 *
 * They are a list of their own because a history has one date for each puzzle, that
 * of its best time. Counted from there, a better time moves the date and leaves a
 * hole in the streak, and a slower one is not a day at all.
 *
 * It needs stored.ts beside it.
 */
import { read, write } from './stored.ts';

/** The day a time falls on, in the player's own time zone. Two days in a row are one apart. */
export function dayNumber(time: number): number {
  const day = new Date(time);
  return Math.floor(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000);
}

/** A backup is a file anyone can edit, so only what can be a day is taken from it. */
const daysFrom = (sent: unknown): number[] =>
  Array.isArray(sent) ? sent.filter((day): day is number => Number.isInteger(day)) : [];

export interface Days {
  /** Every day so far, oldest first. This is what goes into a backup. */
  loadDays(): number[];
  /** A puzzle was solved. Call it before the finish goes into the history, which may move an earlier date. */
  rememberDay(now?: number): void;
  /** Days in a row up to today. Without a puzzle today it is up to yesterday: an evening habit is not broken all morning. */
  streak(now?: number): number;
  /** Take the days of a backup instead of these. If it has none, they come from the history that came with it. */
  replaceDays(sent: unknown): void;
  /** Take in the days of another device beside these. */
  addDays(sent: unknown): void;
}

/**
 * `key` is where the days are stored. `solvedAt` gives every time the history still
 * knows of, which fills the list the first time, and later adds a day that an older
 * version of the game, still open somewhere, has put into the history.
 */
export function daysWith(key: string, solvedAt: () => number[]): Days {
  const keep = (days: number[]): number[] => {
    const kept = [...new Set(days)].sort((a, b) => a - b);
    write(key, kept);
    return kept;
  };

  const loadDays = (): number[] => {
    const stored = daysFrom(read<unknown>(key, null));
    const known = new Set(stored);
    const missing = daysFrom(solvedAt().map(dayNumber)).filter((day) => !known.has(day));
    return missing.length === 0 ? stored : keep([...stored, ...missing]);
  };

  const addDays = (sent: unknown): void => {
    const here = new Set(loadDays());
    const more = daysFrom(sent).filter((day) => !here.has(day));
    if (more.length > 0) keep([...here, ...more]);
  };

  return {
    loadDays,
    addDays,
    rememberDay: (now = Date.now()) => addDays([dayNumber(now)]),

    streak(now = Date.now()) {
      const days = new Set(loadDays());
      const today = dayNumber(now);
      const last = days.has(today) ? today : today - 1;
      let first = last;
      while (days.has(first)) first -= 1;
      return last - first;
    },

    replaceDays(sent) {
      if (Array.isArray(sent)) keep(daysFrom(sent));
      else localStorage.removeItem(key);
    },
  };
}
