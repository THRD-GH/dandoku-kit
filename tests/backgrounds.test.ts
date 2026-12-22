import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { BACKGROUNDS, backgroundsWith } from '../web/backgrounds.ts';

const store = new Map<string, string>();
let room = true;
const localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem(key: string, value: string) {
    if (!room) throw new Error('QuotaExceededError');
    store.set(key, value);
  },
  removeItem: (key: string) => store.delete(key),
};

const classes = new Set<string>();
const style = new Map<string, string>();
const canvas = {
  width: 0,
  height: 0,
  getContext: () => ({ drawImage() {} }),
  toDataURL: (type: string) => `data:${type};${canvas.width}x${canvas.height}`,
};
Object.assign(globalThis, {
  localStorage,
  document: {
    createElement: () => canvas,
    body: {
      classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) },
      style: { setProperty: (name: string, value: string) => style.set(name, value), removeProperty: (name: string) => style.delete(name) },
    },
  },
  createImageBitmap: async ({ width, height }: { width: number; height: number }) => ({ width, height, close() {} }),
});
const photo = (width: number, height: number) => ({ width, height }) as unknown as File;

test.beforeEach(() => {
  store.clear();
  room = true;
});

test('the six patterns are the ones players have chosen from', () => {
  assert.deepEqual(BACKGROUNDS.map(({ id }) => id), ['seigaiha', 'shippo', 'tatami', 'washi', 'sumi', 'belts']);
  const drawn = JSON.stringify(BACKGROUNDS.map(({ id, name, image }) => [id, name, image]));
  assert.equal(createHash('sha256').update(drawn).digest('hex').slice(0, 16), '02f13b9518d5ce04');
});

test('a photo is made smaller and kept under the key of its own game', async () => {
  const [killer, kakuro] = [backgroundsWith('ks:v1:background'), backgroundsWith('kk:v1:background')];
  assert.equal(await killer.keepPhoto(photo(4000, 3000)), true);
  assert.equal(killer.customPhoto(), 'data:image/jpeg;1600x1200');
  assert.equal(kakuro.customPhoto(), null);
  assert.equal(await kakuro.keepPhoto(photo(800, 600)), true);
  assert.equal(kakuro.customPhoto(), 'data:image/jpeg;800x600', 'a small one stays as it is');
  killer.forgetPhoto();
  assert.deepEqual([...store.keys()], ['kk:v1:background']);
});

test('a photo there is no room for is turned down, and the one before it stays', async () => {
  const { customPhoto, keepPhoto } = backgroundsWith('ks:v1:background');
  await keepPhoto(photo(800, 600));
  room = false;
  assert.equal(await keepPhoto(photo(1000, 600)), false);
  assert.equal(customPhoto(), 'data:image/jpeg;800x600');
});

test('the chosen background goes behind the page, and comes away again', async () => {
  const { applyBackground, keepPhoto } = backgroundsWith('ks:v1:background');
  applyBackground({ background: 'sumi', backgroundDim: 0.4 });
  assert.ok(classes.has('has-bg'));
  assert.match(style.get('--bg-image') ?? '', /^url\("data:image\/svg\+xml/);
  assert.equal(style.get('--bg-dim'), '0.4');

  applyBackground({ background: 'custom', backgroundDim: 0.4 });
  assert.equal(classes.size + style.size, 0, 'a photo that is not there is no background');
  await keepPhoto(photo(800, 600));
  applyBackground({ background: 'custom', backgroundDim: 1 });
  assert.equal(style.get('--bg-image'), 'url("data:image/jpeg;800x600")');

  for (const background of ['none', 'a pattern from a later version']) {
    applyBackground({ background: 'washi', backgroundDim: 1 });
    applyBackground({ background, backgroundDim: 1 });
    assert.equal(classes.size + style.size, 0);
  }
});
