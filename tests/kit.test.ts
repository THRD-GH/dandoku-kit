import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { check, take } from '../build/kit.ts';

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
