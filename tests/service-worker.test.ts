import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, mock, test } from 'node:test';
import { writeServiceWorker, type WorkerOptions } from '../build/service-worker.ts';
import { Address, type Host } from './pretend-browser.ts';

const root = mkdtempSync(join(tmpdir(), 'dandoku-kit-test-'));
after(() => rmSync(root, { recursive: true, force: true }));
mock.method(console, 'log', () => {});

let count = 0;
/** A small build: a page, a script it needs, and whatever else is given. */
function build(name: string, options: WorkerOptions, extra: Record<string, string> = {}) {
  const dist = join(root, `${++count}`);
  const files = { 'index.html': `${name} page`, 'assets/index-1.js': `${name} script`, ...extra };
  for (const [file, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, file)), { recursive: true });
    writeFileSync(join(dist, file), body);
  }
  return { dist, version: writeServiceWorker({ waitMs: 60, dist, ...options }) };
}

const GAMES = { killer: 'ks', sudoku: 'sv', solduku: 'sd', kakuro: 'kk', calcudoku: 'kc' };
const PACKS = /^packs\/level-\d+\.json$/;

test('every game still opens offline, whichever was opened last', async () => {
  const address = new Address();
  const workers = [];
  for (const [slug, prefix] of Object.entries(GAMES)) {
    address.builds.set(slug, build(slug, { prefix }).dist);
    workers.push([slug, await address.visit(slug)] as const);
  }
  address.host = 'off';
  for (const [slug, worker] of workers) {
    assert.equal((await worker.open())?.body, `${slug} page`);
    assert.equal((await worker.file('assets/index-1.js'))?.body, `${slug} script`);
  }
});

test('an update clears this game\'s old copy and nobody else\'s', async () => {
  const address = new Address();
  for (const [slug, prefix] of Object.entries(GAMES)) {
    address.builds.set(slug, build(slug, { prefix }).dist);
    await address.visit(slug);
  }
  const before = address.names();
  const next = build('killer, newer,', { prefix: 'ks' });
  address.builds.set('killer', next.dist);
  const worker = await address.visit('killer');

  const others = before.filter((name) => !name.startsWith('ks-'));
  assert.equal(others.length, Object.keys(GAMES).length - 1);
  assert.deepEqual(address.names(), [...others, `ks-shell-${next.version}`].sort());
  address.host = 'off';
  assert.equal((await worker.open())?.body, 'killer, newer, page');
});

test('Solduku clears the copy it left under Killer\'s name, and Killer does not', async () => {
  const address = new Address();
  address.leave('ks-shell-aaaaaaaaaaaa', { '/killer/': 'old killer', '/killer/index.html': 'old killer' });
  address.leave('ks-shell-bbbbbbbbbbbb', { '/solduku/': 'old solduku', '/solduku/index.html': 'old solduku' });
  address.leave('ks-data-v1', { '/killer/packs/level-1.json': 'a pack' });
  address.leave('something-else', { '/killer/': 'not a shell' });

  const killer = build('killer', { prefix: 'ks', onDemand: PACKS });
  address.builds.set('killer', killer.dist);
  await address.visit('killer');
  assert.deepEqual(address.names(), ['ks-data-v1', 'ks-shell-bbbbbbbbbbbb', `ks-shell-${killer.version}`, 'something-else'].sort());

  const solduku = build('solduku', { prefix: 'sd' });
  address.builds.set('solduku', solduku.dist);
  await address.visit('solduku');
  assert.deepEqual(address.names(), ['ks-data-v1', `ks-shell-${killer.version}`, `sd-shell-${solduku.version}`, 'something-else'].sort());
});

test('a copy that is still being stored is left alone', async () => {
  const address = new Address();
  address.leave('ks-shell-cccccccccccc', {});
  address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
  await address.visit('killer');
  assert.ok(address.names().includes('ks-shell-cccccccccccc'));
});

for (const [host, what] of [['off', 'there is no connection'], ['silent', 'the host never answers'], ['failing', 'the host sends an error page']] as [Host, string][]) {
  test(`the game opens from the device when ${what}`, async () => {
    const address = new Address();
    address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
    const worker = await address.visit('killer');
    address.host = host;
    for (const page of ['', '?p=1-3', 'index.html']) assert.equal((await worker.open(page))?.body, 'killer page');
  });
}

test('a new page is used as soon as the host has one', async () => {
  const address = new Address();
  address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
  const worker = await address.visit('killer');
  address.builds.set('killer', build('killer, newer,', { prefix: 'ks' }).dist);
  assert.equal((await worker.open())?.body, 'killer, newer, page');
});

test('a redirect is passed on, so a game that moves takes its players along', async () => {
  const address = new Address();
  address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
  const worker = await address.visit('killer');
  address.host = 'moved';
  assert.equal((await worker.open())?.type, 'opaqueredirect');
});

test('a wrong address in the game\'s folder is left to the site', async () => {
  const address = new Address();
  address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
  const worker = await address.visit('killer');
  assert.equal(await worker.open('no-such-page'), null);
});

test('packs are kept the first time they are used, and last through an update', async () => {
  const address = new Address();
  const packs = { 'packs/index.json': 'index', 'packs/level-1.json': 'pack 1', 'packs/level-2.json': 'pack 2' };
  address.builds.set('killer', build('killer', { prefix: 'ks', onDemand: PACKS }, packs).dist);
  const first = await address.visit('killer');
  assert.ok(!address.asked.some(({ url }) => url.includes('/packs/level-')), 'packs are not taken up front');

  address.host = 'failing';
  assert.equal((await first.file('packs/level-1.json'))?.ok, false);
  address.host = 'up';
  assert.equal((await first.file('packs/level-1.json'))?.body, 'pack 1', 'an error page was kept as a pack');

  address.builds.set('killer', build('killer, newer,', { prefix: 'ks', onDemand: PACKS }, packs).dist);
  const second = await address.visit('killer');
  address.host = 'off';
  assert.equal((await second.file('packs/level-1.json'))?.body, 'pack 1');
  assert.equal((await second.file('packs/index.json'))?.body, 'index');
  await assert.rejects(second.file('packs/level-2.json'));
});

test('every file is checked with the host before it is stored', async () => {
  const address = new Address();
  address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
  await address.visit('killer');
  assert.equal(address.asked.length, 3);
  assert.ok(address.asked.every(({ cache }) => cache === 'no-cache'));
});

test('an update with a file missing changes nothing', async () => {
  const address = new Address();
  address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
  const worker = await address.visit('killer');
  const next = build('killer, newer,', { prefix: 'ks' });
  rmSync(join(next.dist, 'assets/index-1.js'));
  address.builds.set('killer', next.dist);
  await assert.rejects(address.visit('killer'));
  address.host = 'off';
  assert.equal((await worker.open())?.body, 'killer page');
  assert.equal((await worker.file('assets/index-1.js'))?.body, 'killer script');
});

test('a copy that something has deleted is stored again the next time the game is opened', async () => {
  const address = new Address();
  address.builds.set('killer', build('killer', { prefix: 'ks' }).dist);
  const worker = await address.visit('killer');
  const [name] = address.names();

  address.stores.clear();
  address.host = 'off';
  await assert.rejects(worker.open(), 'there is nothing to open it from');
  address.host = 'up';
  assert.equal((await worker.open())?.body, 'killer page');
  assert.deepEqual(address.names(), [name]);
  address.host = 'off';
  assert.equal((await worker.open())?.body, 'killer page');
  assert.equal((await worker.file('assets/index-1.js'))?.body, 'killer script');
});

test('the version changes when the build does, and only then', () => {
  const plain = build('killer', { prefix: 'ks' }).version;
  assert.equal(build('killer', { prefix: 'ks' }).version, plain);
  // Same names and sizes, other contents.
  assert.notEqual(build('killre', { prefix: 'ks' }).version, plain);
  assert.notEqual(build('killer', { prefix: 'ks' }, { 'icon.svg': 'new' }).version, plain);
  assert.notEqual(build('killer', { prefix: 'ks', waitMs: 61 }).version, plain);
});

test('dotfiles are not asked for, since hosts leave them out', async () => {
  const address = new Address();
  const { dist } = build('killer', { prefix: 'ks' }, { '.nojekyll': '', 'icons/.DS_Store': '' });
  address.builds.set('killer', dist);
  await address.visit('killer');
  assert.deepEqual(address.asked.map(({ url }) => new URL(url).pathname).filter((path) => path.includes('/.')), []);
});

test('a wrong prefix or an empty build is refused', () => {
  assert.throws(() => build('killer', { prefix: 'ks-' }), /cache prefix/);
  const dist = join(root, 'empty');
  mkdirSync(dist);
  assert.throws(() => writeServiceWorker({ prefix: 'ks', dist }), /no index\.html/);
});
