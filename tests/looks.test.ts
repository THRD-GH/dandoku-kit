/** How the parts look that the kit draws: web/parts.css, on a page that has nothing else. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { smallPage } from './small-page.ts';

declare const kit: typeof import('../web/dom.ts') &
  typeof import('../web/panels.ts') &
  typeof import('../web/theme.ts') &
  typeof import('../web/settings.ts') &
  typeof import('../web/unfinished.ts') &
  typeof import('../web/number-picker.ts') &
  typeof import('../web/footer.ts');

const WEB = new URL('../web/', import.meta.url);
/** A file without its comments. They begin a line, and 'image/*' does not. */
const read = (name: string): string => readFileSync(new URL(name, WEB), 'utf8').replace(/^\s*\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
const sheet = read('parts.css');

/** The least that a game has to say: its colours and its letters, which are as wide here as on any device. */
const GAME = `
  :root {
    --bg: #f3eee6; --panel: #fffdfa; --panel-2: #ece8df; --line: #c9c4b8; --line-strong: #17273d;
    --text: #17273d; --dim: #56616c; --accent: #3979a8; --accent-dim: #dbe8ee; --shadow: rgb(23 39 61 / 0.2);
    --sel: #f3cf72; --error: #b8332c; --coral: #c45a3c; --primary-bg: #17273d; --primary-text: #ffffff;
    --font-ui: Verdana, 'DejaVu Sans', sans-serif; --font-mono: 'Courier New', 'DejaVu Sans Mono', monospace;
  }
  body { margin: 0; color: var(--text); background: var(--bg); font: 16px/1.4 var(--font-ui); }
  #app { padding: 12px; }`;

const page = await smallPage(`${sheet}${GAME}`);
test.after(() => page.stop());

const resize = (width: number, height: number) => page.tab().raw('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
const style = (selector: string, ...names: string[]): Promise<string[]> =>
  page.run((selector, names) => names.map((name) => getComputedStyle(document.querySelector(selector)!).getPropertyValue(name)), selector, names);

test('everything that the kit draws has a look', () => {
  const drawn = new Set<string>();
  for (const name of readdirSync(WEB).filter((it) => it.endsWith('.ts'))) {
    for (const [, , classes] of read(name).matchAll(/\bclass: (['"`])(.*?)\1/g)) for (const one of classes.replace(/\$\{.*/, '').split(' ')) drawn.add(one);
    for (const [, one] of read(name).matchAll(/classList\.(?:add|toggle)\('([\w-]+)'/g)) drawn.add(one);
  }
  drawn.delete('');
  assert.ok(drawn.size > 30, `found only ${[...drawn].join(', ')}`);
  const styles = sheet + read('updates.css');
  const without = [...drawn].filter((one) => !new RegExp(String.raw`\.${one}(?![\w-])`).test(styles));
  // The picture behind the page is drawn by each game, and the script finds the theme button by the other.
  assert.deepEqual(without.sort(), ['has-bg', 'theme-toggle']);
});

/** One of every part, with names as long as they come, and a question on top of them if asked for. */
function everything(question: boolean): void {
  const { el, buttons, choice, sections, settingRow, switchRow } = kit;
  const settings = { theme: 'day', darkTheme: 'night' } as import('../web/theme.ts').ThemeSettings;
  const games = [
    ['K5-N1204', 'Brown belt · Reordered · 16×16', '(12:34:56)'],
    ['K1-7', 'White belt', '(01:05)'],
  ].map(([name, what, done], i) => ({ name, what, done, savedAt: Date.now() - (i + 1) * 23 * 86_400_000, question: '', resume: () => {}, discard: () => {} }));
  const free = Array.from({ length: 5000 }, (_, i) => i + 1).filter((n) => n % 7 > 0);
  const from = { BACKGROUNDS: [{ id: 'waves', name: 'Seigaiha', image: 'data:image/svg+xml,<svg/>' }], customPhoto: () => 'data:image/svg+xml,<svg/>', forgetPhoto: () => {}, keepPhoto: async () => true };
  document.querySelector('#app')!.append(
    kit.themeToggle(() => settings, () => {}),
    sections({
      Game: [
        switchRow('Flag mistakes', 'Marks a wrong entry at once.', () => true, () => {}),
        settingRow('Needs a hold', 'So a stray tap does nothing.', buttons(['Undo', 'Redo', 'Check', 'Hint', 'Clear'].map((label, i) => ({ label, on: () => i % 2 > 0, press: () => {} })))),
        settingRow('Theme', null, choice(kit.THEMES, () => 'contrast', () => {})),
        kit.backgroundRow({ background: 'custom', backgroundDim: 0.5 }, from, () => {}),
        kit.dataRow({ app: 'some-game', name: 'Some Game', make: () => ({}), restore: () => ({ history: 0, saves: 0, damaged: 0 }), restored: () => {} }),
        kit.updateRow(),
      ],
      Display: [],
    }),
    kit.unfinishedGames(() => games, () => {}),
    kit.throwAllAway(() => games, () => {}),
    kit.numberPicker({ size: 5000, free, name: (n) => `KAM2-${n}`, play: () => {} }),
    kit.footer(),
  );
  if (question) kit.confirmDialog('Throw away all 12 unfinished games? Their progress goes. Best times stay, and puzzles you have not solved go back into the pool.', () => {}, 'Throw away');
  kit.toast('Only 40 unfinished games are kept. The oldest, KAM2-4999 and KAM2-5000, were removed.');
}

/** What lies outside the window, and what is higher or wider than the button it is on. */
const faults = (): Promise<string[]> =>
  page.run(() => {
    const wrong: string[] = [];
    const called = (node: Element): string => `${node.tagName.toLowerCase()}.${node.getAttribute('class')} "${node.textContent!.slice(0, 20)}"`;
    for (const node of document.querySelectorAll('#app *, .overlay *, .toast')) {
      const { left, right, width, height } = node.getBoundingClientRect();
      if (width > 0 && (left < -0.5 || right > innerWidth + 0.5)) wrong.push(`${called(node)} is outside the window`);
      if (node.tagName === 'BUTTON' && width > 0 && (width < 26 || height < 26)) wrong.push(`${called(node)} is only ${Math.round(width)} by ${Math.round(height)}`);
      if (node.tagName === 'BUTTON' && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)) wrong.push(`${called(node)} is too small for what is on it`);
    }
    return wrong;
  });

test('it all has room, from a folded phone to a PC', async () => {
  for (const question of [false, true]) {
    await page.open(everything, question);
    for (const [width, height] of [[280, 653], [320, 568], [390, 844], [844, 390], [1366, 650]]) {
      await resize(width, height);
      assert.deepEqual(await faults(), [], `in a window of ${width} by ${height}`);
    }
  }
  // A panel is no wider than is good to read, and a message is as wide as it likes.
  const [panel, message]: number[] = await page.run(() => ['.panel', '.toast'].map((it) => document.querySelector(it)!.getBoundingClientRect().width));
  assert.equal(panel, 480);
  assert.ok(message > 500, `a long message on one line, and not ${message} wide`);
});

test('an unfinished game has two lines, and no part of them is broken', async () => {
  await page.open(everything, false);
  for (const width of [320, 390, 768]) {
    await resize(width, 700);
    const rows: { name: number; since: number; done: number; what: number; high: number }[] = await page.run(() =>
      [...document.querySelectorAll('.statrow.open')].map((row) => {
        const [name, what, since, done] = [...row.children].map((it) => it.getBoundingClientRect());
        const middle = (box: DOMRect): number => Math.round(box.top + box.height / 2);
        return { name: middle(name), since: middle(since), done: middle(done), what: middle(what), high: Math.max(name.height, what.height, since.height, done.height) };
      }),
    );
    assert.equal(rows.length, 2);
    for (const { name, since, done, what, high } of rows) {
      assert.deepEqual([since, done], [name, name], `name, how long ago and time beside each other at ${width}`);
      assert.ok(what > name + 10, `the belt below them at ${width}`);
      assert.ok(high < 24, `each on one line at ${width}, and not ${high} high`);
    }
  }
});

test('the way to the other games can be hit, and a tap beside it does nothing', async () => {
  await page.open(everything, false);
  for (const width of [280, 390, 1366]) {
    await resize(width, 700);
    const [link, build]: { left: number; top: number; width: number; height: number }[] = await page.run(() =>
      [...document.querySelector('.main-footer')!.children].map((it) => {
        const { left, top, width, height } = it.getBoundingClientRect();
        return { left, top, width, height };
      }),
    );
    assert.equal(link.height, 40, `on one line at ${width}`);
    assert.ok(link.width < 260, `as wide as its words, and not ${link.width}`);
    assert.ok(Math.abs(link.left + link.width / 2 - width / 2) < 1, `in the middle at ${width}`);
    assert.ok(build.top >= link.top + link.height && build.height < 24, `the build line below it, on one line at ${width}`);
  }
});

test('a game changes a part by naming it, and not with a rule for every button', async () => {
  await page.open(everything, true);
  await page.run(() => {
    document.head.append(kit.el('style', {}, `
      @layer base {
        button, input { padding: 0; border: 0; font: inherit; }
        p, h2 { margin: 0; color: red; }
        [tabindex]:focus { outline: 3px solid red; }
      }
      @layer kit { .btn { padding: 9px; border-radius: 5px; } }
      .panel { border-radius: 14px; }
      .tabs { display: grid; }
      .key { color: rgb(0 0 255); background: rgb(0 0 200); opacity: 0.4; }
      .screen .key.aid { color: rgb(0 0 255); background: rgb(0 0 200); }`));
    document.querySelector('#app')!.append(
      kit.el('button', { id: 'plain' }, 'Of the game'),
      kit.el('div', { class: 'tabs', id: 'away', hidden: true }, 'Not now'),
      kit.el('div', { class: 'screen' }, kit.el('button', { class: 'key aid holding' }, 'Hint')),
    );
  });
  assert.deepEqual(await style('#plain', 'border-top-width', 'padding-top'), ['0px', '0px']);
  assert.deepEqual(await style('.panel .btn', 'border-top-width', 'font-weight'), ['1px', '600']);
  // In the kit's layer it is for the plain button. One in tabs has the size that the kit gives it there.
  assert.deepEqual(await style('.panel .btn', 'padding-top', 'border-top-left-radius'), ['9px', '5px']);
  assert.deepEqual(await style('.setting .tabs .btn', 'padding-top', 'border-top-left-radius'), ['7px', '5px']);
  assert.deepEqual(await style('.panel p', 'color'), ['rgb(23, 39, 61)']);
  assert.deepEqual(await style('.panel', 'border-top-left-radius', 'border-top-width'), ['14px', '2px']);
  // The panel has the keyboard, so that the next Tab goes to its first button. A ring is for the buttons.
  assert.equal(await page.run(() => document.activeElement!.className), 'panel');
  assert.deepEqual(await style('.panel', 'outline-style'), ['none']);
  assert.deepEqual(await style('#away', 'display'), ['none']);
  // A hold under way is seen on a key of any colour, also on a faded one.
  assert.deepEqual(await style('.holding', 'color', 'opacity', 'background-image'), ['rgb(23, 39, 61)', '1', 'linear-gradient(rgb(243, 207, 114), rgb(243, 207, 114))']);
});
