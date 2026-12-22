import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { buildStamp } from '../build/stamp.ts';

const start = process.cwd();
const root = mkdtempSync(join(tmpdir(), 'dandoku-kit-test-'));
process.chdir(root);
after(() => {
  process.chdir(start);
  rmSync(root, { recursive: true, force: true });
});

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: '2026-12-22T11:00:00+01:00' } }).trim();
const stamp = () => {
  const { __BUILD_COMMIT__: commit, __BUILD_TIME__: time } = buildStamp();
  return { commit: JSON.parse(commit), time: JSON.parse(time) };
};

test('outside a repository the build is called dev', () => {
  assert.equal(stamp().commit, 'dev');
  assert.ok(Date.parse(stamp().time) > 0);
});

test('the commit and its own time are used, whenever the build is made', () => {
  git('init', '--quiet');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  writeFileSync('game.ts', 'one\n');
  assert.equal(stamp().commit, 'dev', 'a repository with no commits yet');
  git('add', '.');
  git('commit', '--quiet', '-m', 'One');

  const head = git('rev-parse', 'HEAD').slice(0, 7);
  assert.deepEqual(stamp(), { commit: head, time: '2026-12-22T10:00:00.000Z' });

  writeFileSync('game.ts', 'two\n');
  assert.equal(stamp().commit, `${head}+`);
});
