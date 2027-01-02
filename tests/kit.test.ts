import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { byHand, check, notSet, take } from '../build/kit.ts';

const KIT = fileURLToPath(new URL('..', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'dandoku-kit-test-'));
after(() => rmSync(root, { recursive: true, force: true }));

let count = 0;
const folder = (): string => {
  const path = join(root, `${++count}`);
  mkdirSync(path);
  return path;
};
/** A game that has just taken the stamp from this kit. */
function game(): string {
  const path = folder();
  take(KIT, path, 'v1', 'abc', ['build/stamp.ts']);
  return path;
}
/** This kit with one file changed, as the next version. */
function nextKit(): string {
  const path = folder();
  cpSync(join(KIT, 'build'), join(path, 'build'), { recursive: true });
  writeFileSync(join(path, 'build/stamp.ts'), '// newer\n');
  return path;
}
const lockOf = (path: string) => JSON.parse(readFileSync(join(path, 'kit.lock.json'), 'utf8'));
const run = (path: string, ...args: string[]) =>
  spawnSync(process.execPath, ['tools/kit/kit.ts', ...args], { cwd: path, encoding: 'utf8' });

test('taking a version copies the files named, and the tool itself', () => {
  const path = game();
  assert.deepEqual(check(path), []);
  assert.deepEqual(Object.keys(lockOf(path).files), ['build/kit.ts', 'build/stamp.ts']);
  assert.equal(lockOf(path).version, 'v1');
  assert.ok(existsSync(join(path, 'tools/kit/stamp.ts')));
  assert.ok(!existsSync(join(path, 'tools/kit/service-worker.ts')));
});

test('the next version replaces what is here and says what changed', () => {
  const path = game();
  assert.deepEqual(take(nextKit(), path, 'v2', 'def'), ['tools/kit/stamp.ts']);
  assert.equal(readFileSync(join(path, 'tools/kit/stamp.ts'), 'utf8'), '// newer\n');
  assert.equal(lockOf(path).version, 'v2');
  assert.deepEqual(check(path), []);
});

test('a version can come from a folder, before it is on GitHub', () => {
  const path = game();
  const kit = nextKit();
  const save = (changes: string): void => {
    writeFileSync(join(kit, 'CHANGES.md'), changes);
    const me = { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
    for (const args of [['init', '--quiet'], ['add', '--all'], ['commit', '--quiet', '--message', 'Test']]) {
      execFileSync('git', args, { cwd: kit, env: { ...process.env, ...me }, stdio: 'ignore' });
    }
  };
  save('# Changes\n\n## v8\n\n## v7\n');
  assert.match(run(path, 'take', kit).stdout, /^kit v8: tools\/kit\/stamp\.ts$/m);
  const lock = lockOf(path);
  assert.equal(lock.version, 'v8');
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.deepEqual(check(path), []);

  writeFileSync(join(kit, 'build/stamp.ts'), '// in the middle of something\n');
  assert.match(run(path, 'take', kit).stderr, /not committed/);
  save('# Changes\n\n## Next\n\n## v8\n');
  assert.match(run(path, 'take', kit).stderr, /"Next" and not a version/);
  assert.equal(readFileSync(join(path, 'tools/kit/stamp.ts'), 'utf8'), '// newer\n');
});

test('a changed, missing or extra file is noticed, and line endings are not', () => {
  const path = game();
  const stamp = join(path, 'tools/kit/stamp.ts');
  const body = readFileSync(stamp, 'utf8');

  writeFileSync(stamp, body.replaceAll('\n', '\r\n'));
  assert.deepEqual(check(path), []);
  writeFileSync(stamp, `${body}// mine\n`);
  assert.deepEqual(check(path), ['tools/kit/stamp.ts has been changed']);
  rmSync(stamp);
  assert.deepEqual(check(path), ['tools/kit/stamp.ts is missing']);
  writeFileSync(stamp, body);
  mkdirSync(join(path, 'src/kit'), { recursive: true });
  writeFileSync(join(path, 'src/kit/own.ts'), '');
  assert.deepEqual(check(path), ['src/kit/own.ts is not in kit.lock.json']);
});

test('nothing is taken over a change made in the game, or if a name is wrong', () => {
  const path = game();
  const lock = lockOf(path);
  assert.throws(() => take(nextKit(), path, 'v2', 'def', ['build/stapm.ts']), /no build\/stapm\.ts in v2/);
  assert.throws(() => take(nextKit(), path, 'v2', 'def', ['tests/kit.test.ts']), /no tests/);
  assert.deepEqual(check(path), []);

  writeFileSync(join(path, 'tools/kit/stamp.ts'), '// mine\n');
  assert.throws(() => take(nextKit(), path, 'v2', 'def'), /overwrite changes/);
  assert.equal(readFileSync(join(path, 'tools/kit/stamp.ts'), 'utf8'), '// mine\n');
  assert.deepEqual(lockOf(path), lock);
});

test('a sentence that makes its own grammar is found, in a game that uses the words of the kit', () => {
  const path = game();
  const found = [
    "toast(`${n} cell${n === 1 ? '' : 's'}`);",
    "const what = n === 1 ? 'entry' : 'entries';",
    "const end = n > 1 ? 's' : '';",
    'toast(`Reset all ${saves.length} unfinished games?`);',
    "toast(`The oldest, ${names.join(' and ')}, went.`);",
    "const all = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;",
    'say(`R1C1 needs a ${digit}`);',
    'say(`${n} first-time wins`);',
    'say(`${n} in-progress games`);',
  ];
  const fine = [
    'toast(`${left} of ${size} puzzles`);',
    "toast(`${many(hints, 'hint')} and ${many(checks, 'check')}`);",
    "const kind = n === 2 ? 'pair' : 'triple';",
    "const ace = digit === 1 ? ' ace' : '';",
    '// `${n} games` in a comment',
  ];
  mkdirSync(join(path, 'src/ui'), { recursive: true });
  writeFileSync(join(path, 'src/ui/play.ts'), [...found, ...fine].join('\n'));
  writeFileSync(join(path, 'src/main.ts'), "import { el } from './kit/dom.ts';\n");
  assert.deepEqual(byHand(path), [], 'a game that has not begun with them');
  assert.equal(run(path, 'check').status, 0);

  writeFileSync(join(path, 'src/main.ts'), "import { many } from './kit/words.ts';\n");
  assert.deepEqual(byHand(path).map((line) => line.split('  ')[0]), found.map((_, i) => `src/ui/play.ts:${i + 1}`));
  const stopped = run(path, 'check');
  assert.equal(stopped.status, 1);
  assert.match(stopped.stderr, /src\/ui\/play\.ts:4 {2}\$\{saves\.length\} unfinished games$/m);
});

test('a colour that a stylesheet of the kit needs, and that the game does not set, is found', () => {
  const path = game();
  assert.deepEqual(notSet(path), [], 'a game with no stylesheet of the kit');
  take(KIT, path, 'v1', 'abc', ['web/parts.css']);
  assert.deepEqual(notSet(path), [], 'one that holds it and does not use it');
  writeFileSync(join(path, 'src/main.ts'), "import './kit/parts.css';\npicture.accept = 'image/*';\nroot.style.setProperty('--text', ink);\n/* The end. */\n");
  writeFileSync(join(path, 'src/style.css'), ':root { --panel-2: #fff; /* --line: #999; */ }\n.page { background: var(--bg, red); color: var(--dim); }\n');
  const missing = notSet(path);
  for (const name of ['--bg', '--dim', '--line', '--panel', '--font-mono']) assert.ok(missing.includes(name), name);
  for (const name of ['--panel-2', '--text', '--radius']) assert.ok(!missing.includes(name), `${name} is set, or not needed`);
  const stopped = run(path, 'check');
  assert.equal(stopped.status, 1);
  assert.match(stopped.stderr, /^ {2}--font-mono$/m);

  writeFileSync(join(path, 'src/style.css'), `:root {\n${['--panel-2', ...missing].map((name) => `  ${name}: red;`).join('\n')}\n}\n`);
  assert.deepEqual(notSet(path), []);
  assert.equal(run(path, 'check').status, 0);
});

test('run by itself, the check passes or stops the build', () => {
  const path = game();
  assert.equal(run(path, 'check').status, 0);
  writeFileSync(join(path, 'tools/kit/stamp.ts'), '// mine\n');
  const stopped = run(path, 'check');
  assert.equal(stopped.status, 1);
  assert.match(stopped.stderr, /tools\/kit\/stamp\.ts has been changed/);
  rmSync(join(path, 'kit.lock.json'));
  assert.equal(run(path, 'check').status, 1);
  // A slip in a build script must not look like a pass.
  for (const args of [[], ['chekc'], ['check', 'v1'], ['take'], ['take', 'main']]) assert.equal(run(path, ...args).status, 1);
});
