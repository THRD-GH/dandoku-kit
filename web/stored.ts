/**
 * What a game keeps on the device: reading and writing it, asking the browser to
 * leave it there, and a backup file out and back in. What is in it, and whether it
 * makes sense, is the game's own business.
 */

/** What is stored under a key, or `otherwise` if nothing is, or nothing that can be read. */
export function read<T>(key: string, otherwise: T): T {
  try {
    const found = localStorage.getItem(key);
    return found === null ? otherwise : (JSON.parse(found) as T);
  } catch {
    return otherwise;
  }
}

/** How long before a player is told again. */
const AGAIN = 10 * 60_000;
let tell: ((words: string) => void) | null = null;
let told = -Infinity;

/** What to do when something cannot be stored, such as showing the words in the game's own way. */
export function whenNotStored(show: (words: string) => void): void {
  tell = show;
}

/** Store something. False if the browser would not have it. The game goes on, and the player is told. */
export function write(key: string, value: unknown): boolean {
  let stored = true;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    stored = false;
  }
  // Where the browser refuses to store anything, build/page.ts has put something in its
  // place. That holds everything, but only for as long as the page is open.
  const lost = !stored || (localStorage as { onlyForNow?: boolean }).onlyForNow;
  if (lost && tell && Date.now() - told > AGAIN) {
    told = Date.now();
    tell("This is not being saved. The browser's storage is full or switched off.");
  }
  return stored;
}

/**
 * Ask the browser not to clear what is stored when the device runs short of space.
 * Once at every start is right: it decides by itself, by how much the game is used,
 * and may say yes next month.
 *
 * Firefox does not decide. It asks the player, who has come to do a puzzle and not to
 * answer questions about storage, and it only clears anything when the disk is full.
 */
export function askToKeep(): void {
  if (/\bFirefox\//.test(navigator.userAgent)) return;
  navigator.storage?.persist?.().catch(() => {});
}

/** Hand the player a file, such as `killer-sudoku-backup.json`. */
export function saveFile(name: string, data: unknown): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  link.download = name;
  link.click();
  // A phone may still be asking where to put it.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/**
 * Take in the backup file a player has chosen. `app` is what the game's own backups
 * say they are from, and `name` what the player calls it. `restore` gets the contents,
 * makes its own checks and puts everything in its place.
 *
 * Whatever goes wrong, the error has a sentence for the player. A game's own are
 * plain errors, `new Error('That backup is damaged.')`, and come through as they are.
 * A TypeError and its like are the browser's words for a file with something missing.
 */
export async function openBackup<T>(file: Blob, app: string, name: string, restore: (data: unknown) => T): Promise<T> {
  const text = await file.text().catch(() => {
    throw new Error('That file could not be read.');
  });
  let data: { app?: unknown } | null = null;
  try {
    data = JSON.parse(text) as { app?: unknown } | null;
  } catch {
    // Not a backup of any kind, which is said below.
  }
  if (data?.app !== app) {
    throw new Error(typeof data?.app === 'string' ? `That backup is from another game, not ${name}.` : `That is not a ${name} backup.`);
  }
  try {
    return restore(data);
  } catch (error) {
    if (error instanceof Error && error.constructor === Error) throw error;
    throw new Error('That backup is damaged.');
  }
}
