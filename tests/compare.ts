/**
 * Presses every button of a game in two builds of it, and says where they differ. For a
 * change that nobody should notice, such as another way of taking a tap.
 *
 *   node tests/compare.ts <dist before> <dist after>
 *
 * How it goes from page to page is in walk.ts. What has to be the same after every press: the
 * page and the panels, what can be pressed on them, the board, messages, colours, windows for a
 * file and downloads, and how all of it looks. Where it does not look the same, both pictures go
 * into the folder PICTURES, if there is one. The browser now and then leaves a block of 8 by 4
 * coloured points in a picture, never twice in the same place. Such a block is named on a line of
 * its own and is no difference.
 *
 * SIZE=1366x650 for another window, ONLY='main page > Settings' for one branch. Each build
 * gets three browsers, or as many as BROWSERS says. It takes about three minutes. For a change
 * to the styles there is also styles.ts, which looks closer, in more windows and every theme.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startBrowser } from './browser.ts';
import { dist, game, height, width } from './player.ts';
import { played, walk } from './walk.ts';

const after = resolve(process.argv[3] ?? '');
if (!process.argv[3] || !existsSync(join(after, 'sw.js'))) throw new Error('Usage: compare.ts <dist before> <dist after>');
const { PICTURES = '' } = process.env;

/** Takes off the page which build it is, as "build 219b95b · 26 Dec 2026, 18:44", and how long the player has played. */
const TIMELESS = `(() => {
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) texts.currentNode.data = texts.currentNode.data.replace(/[0-9a-f]{7}[+]? · [0-9]+ [A-Za-z]+ [0-9]{4}, [0-9]{2}:[0-9]{2}/, 'this one').replace(/[0-9]+:[0-9]{2}|[(][0-9]+s[)]/g, (time) => time.replace(/[0-9]/g, '0'));
})()`;

/** Where two pictures differ, or nothing. A shadow is not drawn the same to the last shade every time. */
const unlike = (tab: { read(code: string): Promise<string> }, one: string, other: string): Promise<string> => tab.read(`(async () => {
  const [p, q] = await Promise.all(${JSON.stringify([one, other])}.map(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const on = new OffscreenCanvas(image.width, image.height).getContext('2d');
    on.drawImage(image, 0, 0);
    return on.getImageData(0, 0, image.width, image.height);
  }));
  const across = [], down = [];
  for (let i = 0; i < p.data.length; i += 4) {
    if ([0, 1, 2].reduce((sum, n) => sum + Math.abs(p.data[i + n] - q.data[i + n]), 0) < 9) continue;
    across.push((i / 4) % p.width);
    down.push(Math.floor(i / 4 / p.width));
  }
  const [left, right] = [Math.min, Math.max].map((most) => across.reduce((x, y) => most(x, y), across[0]));
  return across.length ? across.length + ' points from ' + left + ',' + down[0] + ' to ' + right + ',' + down.at(-1) : '';
})()`);

// -------------------------------------------------------------- the two builds

const since = Date.now();
const kept = played();
const [was, is] = await Promise.all([dist, after].map(async (build) => {
  const pictures = new Map<string, string>();
  const walked = await walk(build, kept, async (name, tab) => {
    await tab.read(TIMELESS);
    pictures.set(name, (await tab.raw('Page.captureScreenshot', { format: 'png' })).data);
  });
  return { ...walked, pictures };
}));

/** The same difference in many places is one line. */
const differences = new Map<string, string[]>();
const differs = (what: string, name: string): void => void differences.set(what, [...(differences.get(what) ?? []), name]);
const short = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) ?? 'nothing').slice(0, 260);
const presses = new Set([...was.found.keys(), ...is.found.keys()]);
const looksOther: { name: string; where: string }[] = [];
/** One small block, and in no other picture at the same place: left there by the browser. */
const stray = ({ where }: { where: string }): boolean => {
  const [points, left, top, right, bottom] = (where.match(/\d+/g) ?? []).map(Number);
  return points <= 32 && right - left < 8 && bottom - top < 4 && looksOther.filter((other) => other.where === where).length === 1;
};
let same = 0;
const eyes = await startBrowser();
const beside = await eyes.tab();
for (const name of presses) {
  const [x, y] = [was.found.get(name) ?? 'not found', is.found.get(name) ?? 'not found'];
  // A press that came to nothing in both builds has compared nothing.
  if (x === y && x.startsWith('{')) {
    const [one, other] = [was.pictures.get(name) ?? '', is.pictures.get(name) ?? ''];
    const where = one === other ? '' : await unlike(beside, one, other);
    if (where) looksOther.push({ name, where });
    else same++;
    continue;
  }
  if (!x.startsWith('{') || !y.startsWith('{')) {
    differs(`before: ${short(x)}\n    now:    ${short(y)}`, name);
    continue;
  }
  const [p, q] = [JSON.parse(x), JSON.parse(y)] as Record<string, unknown>[];
  for (const part of Object.keys(p)) {
    if (JSON.stringify(p[part]) !== JSON.stringify(q[part])) differs(`${part}\n    before: ${short(p[part])}\n    now:    ${short(q[part])}`, name);
  }
}
await eyes.stop();
const [left, other] = [looksOther.filter(stray), looksOther.filter((one) => !stray(one))];
same += left.length;
if (PICTURES) {
  mkdirSync(PICTURES, { recursive: true });
  other.forEach(({ name }, i) => {
    for (const [when, { pictures }] of [['before', was], ['now', is]] as const) writeFileSync(join(PICTURES, `${i + 1} ${when}.png`), Buffer.from(pictures.get(name) ?? '', 'base64'));
  });
}
for (const [what, names] of differences) console.log(`  ${what}\n    after:  ${names.slice(0, 3).join('\n            ')}${names.length > 3 ? `\n            and ${names.length - 3} more` : ''}`);
if (other.length > 0) console.log(`  how it looks\n${other.map(({ name, where }, i) => `    ${String(i + 1).padStart(3)}  ${where}, after ${name}`).join('\n')}`);
for (const { name, where } of left) console.log(`  left by the browser, not counted: ${where}, after ${name}`);
for (const [when, { errors }] of [['before', was], ['now', is]] as const) if (errors.length > 0) console.log(`  errors on the page ${when}: ${[...new Set(errors)].join(' | ')}`);
const pages = [...was.found.keys()].filter((name) => [...was.found.keys()].some((other) => other.startsWith(`${name} > `))).length + 1;
console.log(`${game.slug} at ${width}x${height}: ${presses.size} presses on ${pages} pages and panels, ${same} the same, ${presses.size - same} not, ${Math.round((Date.now() - since) / 1000)} s`);
process.exitCode = same === presses.size && is.errors.length <= was.errors.length ? 0 : 1;
