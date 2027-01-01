import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { page, pageWith } from '../build/page.ts';
import { showTheme, start } from '../web/page.ts';

const HTML = `<!doctype html>
<html lang="en" data-theme="day">
  <head>
    <meta charset="UTF-8" />
    <title>Killer Sudoku</title>
    <meta name="description" content="Killer sudoku with pencil marks &amp; undo." />
    <meta name="theme-color" content="#f4efe5" />
    <script type="module" crossorigin src="./assets/index-1.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-1.css">
  </head>
  <body>
    <div id="app"></div>
  </body>
</html>
`;
const KILLER = { slug: 'killer', prefix: 'ks', app: 'killer-sudoku' };

/** Enough of a page to run the script in the head of it. With `refuses`, the browser has been told to store nothing. */
function open(stored: Record<string, unknown> = {}, options = KILLER, { old = false, refuses = false } = {}) {
  const script = /<script>([\s\S]+?)<\/script>/.exec(pageWith(HTML, options))?.[1] ?? '';
  const attributes: Record<string, string> = { 'data-theme': 'day', colour: '#f4efe5' };
  // Like a browser, it keeps what it had if it does not know a word.
  let scheme = '';
  const style = { set colorScheme(value: string) { if (!old || !value.includes('only')) scheme = value; } };
  const node = (tag: string): Record<string, unknown> => ({ tag, style: {}, children: [], setAttribute() {}, appendChild(child: unknown) { (this.children as unknown[]).push(child); }, click() { files.push(this.href as Blob); } });
  const box: Record<string, unknown>[] = [];
  const files: Blob[] = [];
  const timers: { run: (why?: string) => void; after: number; why?: string }[] = [];
  let reloads = 0;
  const listeners: Record<string, (event: object) => void> = {};
  const localStorage: Record<string, string> = {};
  for (const [key, value] of Object.entries(stored)) localStorage[key] = typeof value === 'string' ? value : JSON.stringify(value);
  Object.defineProperties(localStorage, {
    getItem: { value: (key: string) => localStorage[key] ?? null },
    setItem: { value: (key: string, value: string) => (localStorage[key] = value) },
    removeItem: { value: (key: string) => delete localStorage[key] },
  });
  const app = { firstChild: null as unknown };
  const window: Record<string, unknown> = {
    localStorage,
    document: {
      documentElement: { style, getAttribute: (name: string) => attributes[name], setAttribute: (name: string, value: string) => (attributes[name] = value) },
      querySelector: (what: string) => (what === '.rescue' ? (box.length ? { remove: () => (box.length = 0) } : null) : { setAttribute: (_: string, value: string) => (attributes.colour = value) }),
      getElementById: () => app,
      createElement: node,
      body: { appendChild: (child: Record<string, unknown>) => box.push(child) },
    },
    location: { origin: 'https://dandoku.com', reload: () => (reloads += 1) },
    confirm: () => true,
    addEventListener: (type: string, listener: (event: object) => void) => (listeners[type] = listener),
    setTimeout: (run: () => void, after: number, why?: string) => timers.push({ run, after, why }),
    URL: { createObjectURL: (blob: Blob) => blob },
    Blob,
  };
  window.window = window;
  if (refuses) Object.defineProperty(window, 'localStorage', { configurable: true, enumerable: true, get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); } });
  vm.createContext(window);
  if (old) vm.runInContext('delete Object.hasOwn', window);
  vm.runInContext(script, window);
  const parts = (): Record<string, unknown>[] => (box[0]?.children ?? []) as Record<string, unknown>[];
  return {
    attributes,
    scheme: () => scheme,
    localStorage,
    files,
    app,
    head: window.dandoku as { look: (theme: string, colour: string) => void; started: () => void; rescue: (why: string) => void },
    fails: (event: object) => listeners.error(event),
    /** The same for a promise. */
    rejects: (reason: unknown) => listeners.unhandledrejection({ reason }),
    /** The window as the script sees it, which is not the same object out here. */
    window: vm.runInContext('window', window),
    /** Run something in the page, as the game would. */
    does: (code: string): unknown => vm.runInContext(code, window),
    /** Let the time pass that the page gives a game. */
    wait: (limit: number) => timers.splice(0).filter(({ after }) => after <= limit).forEach(({ run, why }) => run(why)),
    says: () => parts().map((part) => part.textContent as string),
    press: (words: string) => (parts().find((part) => part.textContent === words)?.onclick as () => void)(),
    reloads: () => reloads,
  };
}

test('a shared link has a title, a line and a picture', () => {
  const html = pageWith(HTML, KILLER);
  assert.match(html, /<meta property="og:title" content="Killer Sudoku" \/>/);
  assert.match(html, /<meta property="og:description" content="Killer sudoku with pencil marks &amp; undo." \/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/dandoku\.com\/link-cards\/killer\.jpg" \/>/);
  assert.doesNotMatch(html, /og:url/);
  assert.equal(pageWith(HTML, KILLER), page(KILLER).transformIndexHtml(HTML));
});

test('the script stands after the colour it changes and before the stylesheet', () => {
  const html = pageWith(HTML, KILLER);
  const order = ['name="theme-color"', '<script>', 'rel="stylesheet"'].map((part) => html.indexOf(part));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(html.length - HTML.length < 6000, `${html.length - HTML.length} characters more`);
});

test('a page that lacks something is not built', () => {
  assert.throws(() => pageWith(HTML.replace(' data-theme="day"', ''), KILLER), /index\.html needs data-theme/);
  assert.throws(() => pageWith(HTML.replace('theme-color', 'other'), KILLER), /index\.html needs a theme-color/);
});

test('the page opens in the colours it had last, and in the default ones the first time', () => {
  const first = open();
  assert.deepEqual(first.attributes, { 'data-theme': 'day', colour: '#f4efe5' });
  first.head.look('night', '#111c2b');
  assert.deepEqual(first.attributes, { 'data-theme': 'night', colour: '#111c2b' });
  assert.deepEqual(open(first.localStorage).attributes, { 'data-theme': 'night', colour: '#111c2b' });
  assert.equal(open({ 'ks:v1:look': 'broken' }).attributes['data-theme'], 'day');
});

test('what the browser draws itself is as light or dark as the theme', () => {
  const first = open();
  assert.equal(first.scheme(), 'only light', 'in the theme of a new player, before the game has said anything');
  for (const [theme, scheme] of Object.entries({ night: 'dark', contrast: 'dark', day: 'only light', 'baize-night': 'dark', 'baize-day': 'only light' })) {
    first.head.look(theme, '#123456');
    assert.equal(first.scheme(), scheme, theme);
    assert.equal(open(first.localStorage).scheme(), scheme, `${theme}, the next time the page opens`);
  }
  const old = open({ 'ks:v1:look': ['night', '#111c2b'] }, KILLER, { old: true });
  assert.equal(old.scheme(), 'dark');
  old.head.look('day', '#f4efe5');
  assert.equal(old.scheme(), 'light', 'in a browser that does not know the word "only"');
});

test('a browser that stores nothing: what the game stores is there until the page is closed', () => {
  const it = open({}, KILLER, { refuses: true });
  assert.equal(it.does(`localStorage.getItem('ks:v1:save:1-1')`), null);
  it.does(`localStorage.setItem('ks:v1:save:1-1', '{"id":1}'); localStorage.setItem('ks:v1:days', 7); localStorage.setItem('kk:v1:days', '[]')`);
  assert.equal(it.does(`localStorage.getItem('ks:v1:save:1-1')`), '{"id":1}');
  assert.equal(it.does(`localStorage.getItem('ks:v1:days')`), '7', 'as text, like everything in there');
  // Both ways in which the games go through the keys.
  assert.equal(it.does(`Object.keys(localStorage).join()`), 'ks:v1:save:1-1,ks:v1:days,kk:v1:days');
  assert.equal(it.does(`Array.from({ length: localStorage.length + 1 }, (_, i) => localStorage.key(i)).join()`), 'ks:v1:save:1-1,ks:v1:days,kk:v1:days,');
  assert.equal(it.does('localStorage.onlyForNow'), true, 'by this web/stored.ts knows that the player has to be told');
  it.does(`localStorage.removeItem('ks:v1:days')`);
  assert.equal(it.does(`localStorage.getItem('ks:v1:days')`), null);

  it.head.look('night', '#111c2b');
  assert.equal(it.attributes['data-theme'], 'night');
  it.head.rescue('TypeError: x');
  it.press('Clear unfinished games');
  assert.equal(it.does(`Object.keys(localStorage).join()`), 'kk:v1:days,ks:v1:look', 'the page for a game that does not start works as well');
  it.does('localStorage.clear()');
  assert.equal(it.does('localStorage.length'), 0);

  assert.equal(open().does('localStorage.onlyForNow'), undefined, 'and any other browser keeps its own');
});

test('files that do not arrive: said after a moment, with nothing to clear', () => {
  const it = open({ 'ks:v1:save:4-12': {} });
  it.fails({ target: { tagName: 'SCRIPT' } });
  assert.deepEqual(it.says(), []);
  it.wait(500);
  assert.deepEqual(it.says(), ['Killer Sudoku could not start.', 'Its files did not arrive. Check the connection and try again. Your games are still on this device.', 'Try again']);
  it.press('Try again');
  assert.equal(it.reloads(), 1);
  it.head.started();
  assert.deepEqual(it.says(), [], 'and it goes if the game comes up after all');
});

test('a game that has begun is left alone, whatever happens to a file', () => {
  const it = open();
  it.head.started();
  it.fails({ target: { tagName: 'SCRIPT' } });
  it.wait(10_000);
  assert.deepEqual(it.says(), []);

  const drawn = open();
  drawn.app.firstChild = {};
  drawn.wait(10_000);
  assert.deepEqual(drawn.says(), [], 'also one that does not say so');
});

test('nothing for ten seconds is a failure too, and an error of another program is not', () => {
  const it = open();
  it.fails({ target: it.window, filename: 'chrome-extension://x/y.js', message: 'x' });
  it.wait(500);
  assert.deepEqual(it.says(), []);
  const slow = open();
  slow.wait(10_000);
  assert.equal(slow.says()[0], 'Killer Sudoku could not start.');
});

test('a start that waits for something first can fail as well', () => {
  const it = open({ 'ks:v1:settings': {} });
  it.rejects(new TypeError('no such thing'));
  it.wait(500);
  assert.ok(it.says().includes('TypeError: no such thing'));
  const later = open();
  later.head.started();
  later.rejects(new Error('something in the game'));
  later.wait(500);
  assert.deepEqual(later.says(), []);
});

test('a game that breaks down: a copy first, then without the unfinished games', async () => {
  const save = { id: { level: 4, number: 12 }, puzzle: { solution: [1] }, values: [0] };
  const it = open({
    'ks:v1:settings': { theme: 'night' },
    'ks:v1:history': { '4-12': { finished: false } },
    'ks:v1:days': [20000],
    'ks:v1:save:4-12': save,
    'ks:v1:save:5-1': { id: { level: 5, number: 1 } },
    'ks:v1:save:5-2': '{"id":',
    'ks:v1:cache': { puzzles: {} },
    'ks:v1:first-side': 'left',
    'kk:v1:save': {},
  });
  it.fails({ target: it.window, filename: 'https://dandoku.com/killer/assets/index-1.js', message: 'Uncaught TypeError: no such thing' });
  it.wait(500);
  assert.ok(it.says().includes('Uncaught TypeError: no such thing'));
  it.press('Save a copy of my games');
  const { exportedAt, ...copy } = JSON.parse(await it.files[0].text());
  assert.ok(Date.parse(exportedAt) > 0);
  assert.deepEqual(copy, { app: 'killer-sudoku', version: 1, settings: { theme: 'night' }, history: { '4-12': { finished: false } }, days: [20000], saves: [save] });
  it.press('Clear unfinished games');
  assert.deepEqual(Object.keys(it.localStorage), ['ks:v1:settings', 'ks:v1:history', 'ks:v1:days', 'ks:v1:first-side', 'kk:v1:save']);
  assert.equal(it.reloads(), 1);

  const again = open(it.localStorage);
  again.head.rescue('TypeError: still no such thing');
  again.press('Start from nothing');
  assert.deepEqual(Object.keys(again.localStorage), ['kk:v1:save'], "another game's things stay");

  const blank = open(again.localStorage);
  blank.head.rescue('TypeError: x');
  assert.deepEqual(blank.says().slice(1), ['Something in it went wrong. Try again later.', 'TypeError: x', 'Try again'], 'with nothing stored there is nothing to clear');
});

test('the copy has the form of the other games too', async () => {
  const copyOf = async (stored: Record<string, unknown>, options: typeof KILLER): Promise<Record<string, unknown>> => {
    const it = open(stored, options);
    it.head.rescue('Error: x');
    it.press('Save a copy of my games');
    return JSON.parse(await it.files[0].text());
  };
  const save = { id: { size: 9 }, puzzle: { size: 9 }, values: [], marks: [] };
  const kakuro = await copyOf({ 'kk:v1:save': { '9-1-1': save, '9-1-2': { id: {} } }, 'kk:v1:generator': 3 }, { slug: 'kakuro', prefix: 'kk', app: 'kakuro' });
  assert.deepEqual([kakuro.app, kakuro.saves, kakuro.generator, kakuro.history], ['kakuro', [save], 3, {}]);
  const deal = { id: { level: 1 }, puzzle: { givens: [] }, placed: [] };
  const solduku = await copyOf({ 'sd:v1:save:1-1': deal, 'sd:v1:rewards': { jokers: 2 } }, { slug: 'solduku', prefix: 'sd', app: 'solduku' });
  assert.deepEqual([solduku.saves, solduku.rewards], [[deal], { jokers: 2 }]);
});

test('a browser that is too old is told so', () => {
  const it = open({ 'ks:v1:save:4-12': {} }, KILLER, { old: true });
  it.fails({ target: it.window, filename: 'https://dandoku.com/killer/assets/index-1.js', message: "Uncaught SyntaxError: Unexpected token '{'" });
  it.wait(500);
  assert.deepEqual(it.says().slice(1), ['This browser is too old for it. Update the browser, or the phone, and try again. Your games are still on this device.', 'Try again']);
});

test("the game's own half", () => {
  const calls: unknown[][] = [];
  const dataset: Record<string, string> = {};
  const head = { look: (...all: string[]) => calls.push(['look', ...all]), started: () => calls.push(['started']), rescue: (why: string) => calls.push(['rescue', why]) };
  Object.assign(globalThis, { document: { documentElement: { dataset } }, window: { dandoku: head } });
  showTheme('night', '#111c2b');
  assert.equal(dataset.theme, 'night');
  start(() => {});
  assert.throws(() => start(() => { throw new TypeError('no such thing'); }), /no such thing/);
  assert.deepEqual(calls, [['look', 'night', '#111c2b'], ['started'], ['rescue', 'TypeError: no such thing']]);

  Object.assign(globalThis, { window: {} });
  showTheme('day', '#f4efe5');
  start(() => {});
  assert.equal(dataset.theme, 'day', 'and it does without the head');
});
