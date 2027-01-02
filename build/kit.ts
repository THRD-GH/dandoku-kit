/**
 * A game's copy of the kit: take a version of it, or check the copy that is here.
 *
 *   node tools/kit/kit.ts check                  every build starts with this
 *   node tools/kit/kit.ts take v2                move to another version
 *   node tools/kit/kit.ts take v2 web/dom.ts     the same, and start using another file
 *   node tools/kit/kit.ts take ../dandoku-kit    the newest one in a folder on this
 *                                                machine, before it is on GitHub
 *
 * Run it in the game's own folder. kit.lock.json names the version and lists
 * every kit file the game holds, each with a hash. The check compares them and
 * needs no network, so a kit file edited inside a game stops that game's build.
 * So does a sentence that makes its own grammar where web/words.ts is in use, and a
 * colour or a font that a stylesheet of the kit needs and the game does not set.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';

const REPO = 'https://github.com/THRD-GH/dandoku-kit';
const LOCK = 'kit.lock.json';

/** Where each folder of the kit goes in a game. */
const HOME: Record<string, string> = { build: 'tools/kit', web: 'src/kit' };

interface Lock {
  kit: string;
  version: string;
  commit: string;
  files: Record<string, string>;
}

/** Line endings are not a change: a checkout on Windows turns LF into CRLF. */
const text = (path: string): string => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
const hash = (body: string): string => createHash('sha256').update(body).digest('hex');
const readLock = (game: string): Lock => JSON.parse(readFileSync(join(game, LOCK), 'utf8')) as Lock;

/** `build/stamp.ts` in the kit is `tools/kit/stamp.ts` in a game. */
function placeOf(name: string): string {
  const [part, ...rest] = name.split('/');
  return [HOME[part], ...rest].join('/');
}

/** What is wrong with the copy in this game: an empty list if nothing is. */
export function check(game: string): string[] {
  if (!existsSync(join(game, LOCK))) return [`${LOCK} is missing`];
  const { files } = readLock(game);
  const wrong: string[] = [];
  for (const [name, want] of Object.entries(files)) {
    const place = placeOf(name);
    if (!existsSync(join(game, place))) wrong.push(`${place} is missing`);
    else if (hash(text(join(game, place))) !== want) wrong.push(`${place} has been changed`);
  }
  // Any other file in there would look like the kit's and never be checked.
  const known = new Set(Object.keys(files).map(placeOf));
  for (const home of Object.values(HOME)) {
    if (!existsSync(join(game, home))) continue;
    for (const entry of readdirSync(join(game, home), { recursive: true }) as string[]) {
      const place = `${home}/${entry.split(sep).join('/')}`;
      if (statSync(join(game, place)).isFile() && !known.has(place)) wrong.push(`${place} is not in ${LOCK}`);
    }
  }
  return wrong;
}

/** What a sentence in one of the games can count. */
const THINGS =
  'games|puzzles|deals|grids|cells|hints|checks|mistakes|digits|numbers|entries|marks|cards|jokers|slots|points|wins|' +
  'flushes|cages|boxes|rows|columns|runs|steps|moves|times|days|hours|minutes|seconds';
/** What web/words.ts does, done by hand. */
const BY_HAND = [
  // n === 1 ? 'entry' : 'entries', and the same for a single letter: cell${n === 1 ? '' : 's'}
  /(?:[=!]== 1|> 1|< 2|>= 2)\s*\?\s*(?:(['"`])[\w ]+\1\s*:\s*(['"`])[\w ]+\2|(['"`])\3\s*:\s*(['"`])e?s\4|(['"`])e?s\5\s*:\s*(['"`])\6)/g,
  // ${n} games, which one is not. "3 of ${size} puzzles" is right.
  new RegExp(`(?<!\\bof )\\$\\{[^{}]+\\} (?:(?!(?:and|or|of|in|on|at|to|for|with|from|the|is|are) )[a-z-]+ ){0,2}(?:${THINGS})\\b`, 'g'),
  // names.join(' and '), or a list function of its own
  /\.join\((['"`]) (?:and|or) \1\)|\.slice\(0, -1\)\.join\(/g,
  // a ${digit}, which can be an 8
  /\ba \$\{(?:digit|number|clue|sum|n|d)\b/g,
];

/**
 * The sentences in which a game makes its own grammar, by file and line. Only in a game that
 * uses web/words.ts itself: one that has not begun with it can go on as it is.
 */
export function byHand(game: string): string[] {
  if (!existsSync(join(game, 'src'))) return [];
  const files = (readdirSync(join(game, 'src'), { recursive: true }) as string[])
    .map((entry) => `src/${entry.split(sep).join('/')}`)
    .filter((place) => place.endsWith('.ts') && !place.startsWith(`${HOME.web}/`))
    .sort()
    .map((place) => ({ place, body: text(join(game, place)) }));
  if (!files.some(({ body }) => body.includes('kit/words.ts'))) return [];
  return files.flatMap(({ place, body }) =>
    BY_HAND.flatMap((pattern) => [...body.matchAll(pattern)])
      .map(({ 0: words, index }) => ({ words: words.replace(/\s+/g, ' '), before: body.slice(0, index).split('\n') }))
      .filter(({ before }) => !/^\s*(?:\/\/|\/?\*)/.test(before[before.length - 1]))
      .sort((a, b) => a.before.length - b.before.length)
      .map(({ words, before }) => `${place}:${before.length}  ${words}`),
  );
}

/**
 * The variables that the kit's stylesheets in this game use, and that nothing in the game sets.
 * The browser says nothing about one that is missing: the line has no border, and the button no
 * colour. One with a value to fall back on, var(--radius, 2px), is not needed.
 */
export function notSet(game: string): string[] {
  if (!existsSync(join(game, 'src'))) return [];
  const read = (place: string): string => {
    const all = text(join(game, place));
    // Without its comments, if it is a stylesheet. 'image/*' in a script begins none.
    return place.endsWith('.css') ? all.replace(/\/\*[\s\S]*?\*\//g, '') : all;
  };
  const places = ['index.html', ...(readdirSync(join(game, 'src'), { recursive: true }) as string[]).map((entry) => `src/${entry.split(sep).join('/')}`)]
    .filter((place) => /\.(?:css|ts|html)$/.test(place) && existsSync(join(game, place)));
  const ofKit = (place: string): boolean => place.startsWith(`${HOME.web}/`);
  const own = places.filter((place) => !ofKit(place)).map(read).join('\n');
  // Only those in use: a game can hold one that it does not import yet.
  const sheets = places.filter((place) => ofKit(place) && place.endsWith('.css') && own.includes(place.slice('src/'.length)));
  const needed = new Set(sheets.flatMap((place) => [...read(place).matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name)));
  const all = own + places.filter(ofKit).map(read).join('\n');
  // As --name: in a stylesheet or a style, or '--name', with a value that a script gives it.
  return [...needed].filter((name) => !new RegExp(String.raw`${name}(?:['"]?\s*:|['"]\s*,)`).test(all)).sort();
}

/**
 * Copy the files this game uses, and any others named, from a checkout of the
 * kit. Returns the ones that are new or different.
 */
export function take(kit: string, game: string, version: string, commit: string, others: string[] = []): string[] {
  const first = !existsSync(join(game, LOCK));
  const wrong = first ? [] : check(game);
  if (wrong.length > 0) throw new Error(`nothing taken, because this would overwrite changes:\n  ${wrong.join('\n  ')}`);

  const before = first ? {} : readLock(game).files;
  const names = [...new Set(['build/kit.ts', ...Object.keys(before), ...others])].sort();
  // Read them all before writing any, so a mistyped name changes nothing.
  const bodies = names.map((name) => {
    if (!(name.split('/')[0] in HOME) || !existsSync(join(kit, name))) throw new Error(`there is no ${name} in ${version}`);
    return text(join(kit, name));
  });

  const files: Record<string, string> = {};
  names.forEach((name, i) => {
    const place = join(game, placeOf(name));
    mkdirSync(dirname(place), { recursive: true });
    writeFileSync(place, bodies[i]);
    files[name] = hash(bodies[i]);
  });
  const lock: Lock = { kit: REPO, version, commit, files };
  writeFileSync(join(game, LOCK), `${JSON.stringify(lock, null, 2)}\n`);
  return names.filter((name) => files[name] !== before[name]).map(placeOf);
}

const gitIn = (folder: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd: folder, encoding: 'utf8' }).trim();

/** The newest version in a checkout of the kit. Its tag comes later, from GitHub. */
export function versionIn(kit: string): string {
  if (gitIn(kit, 'status', '--porcelain') !== '') throw new Error(`${kit} has changes that are not committed`);
  const newest = /^## (.+)$/m.exec(text(join(kit, 'CHANGES.md')))?.[1] ?? '';
  if (!/^v\d+$/.test(newest)) throw new Error(`the newest heading in ${kit}/CHANGES.md is "${newest}" and not a version`);
  return newest;
}

function takeFrom(kit: string, version: string, others: string[]): void {
  const changed = take(kit, '.', version, gitIn(kit, 'rev-parse', 'HEAD'), others);
  console.log(`kit ${version}: ${changed.length === 0 ? 'nothing new' : changed.join(', ')}`);
}

function takeRelease(version: string, others: string[]): void {
  const kit = mkdtempSync(join(tmpdir(), 'dandoku-kit-'));
  try {
    const quiet = ['-c', 'advice.detachedHead=false'];
    execFileSync('git', [...quiet, 'clone', '--quiet', '--depth', '1', '--branch', version, REPO, kit], { stdio: 'inherit' });
    takeFrom(kit, version, others);
    console.log(`What changed, and anything to do for it: ${REPO}/blob/main/CHANGES.md`);
  } finally {
    rmSync(kit, { recursive: true, force: true, maxRetries: 5 });
  }
}

function main([command, version = '', ...others]: string[]): void {
  if (command === 'take' && /^v\d+$/.test(version)) {
    takeRelease(version, others);
  } else if (command === 'take' && existsSync(join(version, 'CHANGES.md'))) {
    takeFrom(version, versionIn(version), others);
  } else if (command === 'check' && version === '') {
    const wrong = check('.');
    if (wrong.length > 0) {
      throw new Error(
        `The kit files in this game are not as they were released:\n  ${wrong.join('\n  ')}\n` +
          `Change them in ${REPO} and take the new version,\nor keep a file of your own outside ${Object.values(HOME).join(' and ')}.`,
      );
    }
    const sentences = byHand('.');
    if (sentences.length > 0) {
      throw new Error(
        `These sentences make their own grammar:\n  ${sentences.join('\n  ')}\n` +
          `${HOME.web}/words.ts does it for all games: many(3, 'game'), word(3, 'is', 'are'), list(names), aNumber(8).`,
      );
    }
    const missing = notSet('.');
    if (missing.length > 0) {
      throw new Error(`The stylesheets in ${HOME.web} need these, and the game sets them nowhere:\n  ${missing.join('\n  ')}`);
    }
    console.log(`kit ${readLock('.').version}: as released`);
  } else {
    throw new Error('Usage: kit.ts check\n       kit.ts take <version or folder> [more files]     such as: take v2 web/dom.ts');
  }
}

// Only when run by itself. The tests import the two functions above.
if (basename(process.argv[1] ?? '') === 'kit.ts') {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
