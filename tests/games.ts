/**
 * Tries this copy of the kit in the real games.
 *
 *   node tests/games.ts [list.json]
 *
 * Every game on dandoku.com that uses the kit is cloned and built as it is,
 * then given this kit and built twice more. It gets every file for the browser,
 * used or not, so that the game's type check goes over all of them. The two
 * builds must be the same, byte for byte, and the game's own tests must pass.
 *
 * The games are then opened in a real browser, all on one address, with this kit
 * arriving as an update. Games with the kit's notice of a new version are built
 * once more with a small change, to see that it comes up when it should and not
 * otherwise.
 *
 * The list has the form of the site's own games.json. In a list of your own,
 * "repo" can be a folder on this machine, to try a change before it is pushed.
 */
import { exec } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { take } from '../build/kit.ts';
import { tryInBrowser } from './browser.ts';

const KIT = fileURLToPath(new URL('..', import.meta.url));
const WORK = join(KIT, '.work');
const FOR_THE_BROWSER = readdirSync(join(KIT, 'web')).map((file) => `web/${file}`);
const LIST = 'https://raw.githubusercontent.com/THRD-GH/DanDoku/main/games.json';

interface Game {
  slug: string;
  repo: string;
  ref: string;
}

const run = async (command: string, cwd: string): Promise<string> => {
  try {
    return (await promisify(exec)(command, { cwd, maxBuffer: 1 << 26 })).stdout;
  } catch (error) {
    const { stdout = '', stderr = '' } = error as { stdout?: string; stderr?: string };
    throw new Error(`"${command}" failed:\n${`${stdout}\n${stderr}`.trim().split('\n').slice(-30).join('\n')}`);
  }
};

/** The first file that differs between two folders, or null. */
function difference(a: string, b: string): string | null {
  const list = (folder: string): string[] =>
    (readdirSync(folder, { recursive: true }) as string[]).filter((file) => statSync(join(folder, file)).isFile()).sort();
  const [left, right] = [list(a), list(b)];
  if (left.join() !== right.join()) return 'the list of files';
  return left.find((file) => !readFileSync(join(a, file)).equals(readFileSync(join(b, file)))) ?? null;
}

/** Null if the game is not on the kit, otherwise a line saying how it went. */
async function tryIn({ slug, repo, ref }: Game): Promise<string | null> {
  const game = join(WORK, 'games', slug);
  const from = existsSync(repo) ? repo : `https://github.com/${repo}.git`;
  await run(`git clone --quiet --depth 1 --no-local --branch ${ref} "${from}" "${game}"`, WORK);
  if (!existsSync(join(game, 'kit.lock.json'))) return null;
  const { version, files } = JSON.parse(readFileSync(join(game, 'kit.lock.json'), 'utf8')) as { version: string; files: object };

  const buildTo = async (name: string): Promise<string> => {
    await run('npm run build', game);
    const to = join(WORK, name, slug);
    cpSync(join(game, 'dist'), to, { recursive: true });
    return to;
  };
  await run('npm ci --no-audit --no-fund', game);
  await buildTo('before');
  const changed = take(KIT, game, 'untagged', '', FOR_THE_BROWSER);
  const [first, second] = [await buildTo('after'), await buildTo('again')];
  const differs = difference(first, second);
  if (differs) throw new Error(`building it twice gives two different builds: ${differs}`);
  // Two games have scripts of their own, which do not count. If one fails, it stops here.
  const { scripts } = JSON.parse(readFileSync(join(game, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  const tests = scripts.test ? `${/^(?:ℹ|#) pass (\d+)/m.exec(await run('npm test', game))?.[1] ?? 'its own'} tests pass` : 'it has no tests';
  if ('web/updates.ts' in files) {
    appendFileSync(join(game, 'src/main.ts'), "\ndocument.documentElement.dataset.later = 'yes';\n");
    await buildTo('later');
  }
  return `has ${version}, given ${changed.length} changed files: builds, twice the same, ${tests}`;
}

const list = process.argv[2];
const games = (list ? JSON.parse(readFileSync(list, 'utf8')) : await (await fetch(LIST)).json()) as Game[];
rmSync(WORK, { recursive: true, force: true, maxRetries: 5 });
mkdirSync(join(WORK, 'games'), { recursive: true });

console.log('Building the games');
let failed = 0;
let tried = 0;
await Promise.all(games.map(async (game) => {
  try {
    const line = await tryIn(game);
    if (line) tried += 1;
    console.log(`  ${line ? 'ok  ' : '-   '} ${game.slug.padEnd(8)} ${line ?? 'not on the kit, so left out'}`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL ${game.slug.padEnd(8)} ${(error as Error).message}`);
  }
}));
if (failed === 0 && tried > 0) {
  console.log('Opening them in a browser');
  const later = join(WORK, 'later');
  failed = (await tryInBrowser(join(WORK, 'after'), join(WORK, 'before'), existsSync(later) ? later : undefined)).length;
}
console.log(failed > 0 ? `${failed} wrong` : tried === 0 ? 'No game uses the kit yet.' : 'all fine');
process.exitCode = failed > 0 ? 1 : 0;
