/**
 * Holds the styles of two builds of a game against each other, element by element. For a change
 * to them that nobody should see, such as taking a part of them from the kit.
 *
 *   node tests/styles.ts <dist before> <dist after>
 *
 * It walks through the build before, as compare.ts does, and keeps every page and panel. Each is
 * then laid out twice, with the styles of either build, in windows of all sizes and in every
 * theme. What the browser makes of them has to be the same for every element that a changed rule
 * is about, and for all that is in it, also while it is pressed, pointed at, reached with the
 * keyboard or switched off, and on a phone with a notch. The pages are those of the build before,
 * so it sees a change to the styles and no other.
 *
 * At the end it names the rules that have changed and were on no page, or in no window that it
 * tried. Those have to be looked at by hand.
 *
 * It looks at one element after the other. What they make together, such as a shadow that falls
 * on the next button, is in the pictures of compare.ts, so such a change needs both.
 *
 * The walk takes two or three minutes and the rest about one. PAGES=<folder> keeps the pages, and
 * takes them from there the next time. For the walk SIZE, ONLY and BROWSERS are as in compare.ts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { sleep, startBrowser, startHost } from './browser.ts';
import { browser, dist, game, host } from './player.ts';
import { played, walk } from './walk.ts';

const after = resolve(process.argv[3] ?? '');
if (!process.argv[3] || !existsSync(join(after, 'sw.js'))) throw new Error('Usage: styles.ts <dist before> <dist after>');
const { PAGES = '', LINES = '60' } = process.env;

/** Folded, small, usual and large phones, upright and sideways, tablets, and low and high windows on a PC. */
const WINDOWS = ['280x653', '320x480', '320x568', '344x882', '360x640', '360x740', '375x667', '390x844', '412x915', '440x956', '500x700', '568x320', '640x360', '667x375', '844x390', '915x412', '600x960', '768x1024', '1024x768', '800x560', '1024x600', '1280x720', '1366x650', '1536x730', '1920x1080'];
/** Where everything is also tried in every theme, and as it is pressed, pointed at and so on. */
const CLOSELY = ['320x568', '390x844', '844x390', '1366x650'];

interface Difference {
  what: string;
  property: string;
  was: string;
  is: string;
  where: string;
}

// ------------------------------------------------------------------ in the page

/**
 * Lays one page out in two frames, with the styles of either build. It runs in the browser, so
 * it can use nothing from outside.
 */
function twoFrames(styles: string[]) {
  /** What a finger or the keyboard does to an element, as classes, so that it can be done to all of them at once. */
  const plain = (css: string): string =>
    css.replace(/:(hover|active|focus-visible|focus-within|focus)(?![\w-])/g, '.state-$1').replace(/env\(safe-area-inset-(\w+)(?:, *0px)?\)/g, 'var(--inset-$1, 0px)');
  const frames = styles.map(() => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position: absolute; left: 0; top: 0; border: 0';
    document.body.append(frame);
    return frame;
  });

  // -------------------------------------------------------------- the two sheets

  interface Rule {
    /** The conditions it stands under, and the layer. */
    media: string[];
    layer: string;
    /** One selector: a rule for several counts as several. */
    selector: string;
    text: string;
  }
  /** At the commas that are not inside brackets. */
  const split = (selector: string): string[] => selector.split(/,(?![^(]*\))/).map((one) => one.trim());
  const others: string[][] = [];
  const sheets = styles.map((css) => {
    const rest: string[] = [];
    others.push(rest);
    const flat = (rules: CSSRuleList, media: string[], layer: string): Rule[] =>
      [...rules].flatMap((rule) => {
        if ('selectorText' in rule) return split((rule as CSSStyleRule).selectorText).map((selector) => ({ media, layer, selector, text: (rule as CSSStyleRule).style.cssText }));
        const kind = rule.constructor.name;
        if (kind === 'CSSMediaRule') return flat((rule as CSSMediaRule).cssRules, [...media, (rule as CSSMediaRule).media.mediaText], layer);
        if (kind === 'CSSLayerBlockRule') return flat((rule as CSSLayerBlockRule).cssRules, media, `${layer}@${(rule as CSSLayerBlockRule).name}`);
        if (kind !== 'CSSLayerStatementRule') rest.push(rule.cssText.replace(/\s+/g, ' '));
        return [];
      });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(plain(css));
    return flat(sheet.cssRules, [], '');
  });
  const names = new Set<string>();
  for (const css of styles) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    const collect = (rules: CSSRuleList): void => {
      for (const rule of rules) {
        if ('style' in rule) for (const name of (rule as CSSStyleRule).style) if (!name.startsWith('--')) names.add(name);
        if ('cssRules' in rule) collect((rule as CSSGroupingRule).cssRules);
      }
    };
    collect(sheet.cssRules);
  }
  // `padding-block: 5px` is the same as a padding at the top and at the bottom.
  const SIDES: [RegExp, string[]][] = [[/block-start/, ['top']], [/block-end/, ['bottom']], [/inline-(start|end)/, ['left', 'right']]];
  const properties = [...new Set([...names].flatMap((name) => {
    const sides = SIDES.find(([side]) => side.test(name));
    return sides ? sides[1].map((side) => name.replace(sides[0], side).replace(/^inset-/, '')) : [name];
  }))].sort();

  /** The rules that are in one of the two only, or stand at another place among the others. */
  const changed = ((): Rule[] => {
    const [p, q] = sheets.map((rules) => rules.map((rule) => JSON.stringify(rule)));
    const long = Array.from({ length: p.length + 1 }, () => new Uint16Array(q.length + 1));
    for (let i = p.length - 1; i >= 0; i--) for (let j = q.length - 1; j >= 0; j--) long[i][j] = p[i] === q[j] ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
    const found: Rule[] = [];
    let [i, j] = [0, 0];
    while (i < p.length || j < q.length) {
      if (p[i] === q[j]) [i, j] = [i + 1, j + 1];
      else if (j >= q.length || (i < p.length && long[i + 1][j] >= long[i][j + 1])) found.push(sheets[0][i++]);
      else found.push(sheets[1][j++]);
    }
    return found;
  })();

  /** What a page can be told at its root: the theme, and on which side the keys are. */
  const ROOT = /(?::root|html)[^ ,]*?\[(data-[\w-]+)(?:[$^*~|]?="([\w-]+)")?\]/g;
  const roots = new Map<string, Set<string>>();
  for (const { selector } of sheets.flat()) {
    for (const [whole, name, value] of selector.matchAll(ROOT)) if (value && whole.includes(`[${name}="`)) roots.set(name, (roots.get(name) ?? new Set()).add(value));
  }

  /** A selector without what is only true for a while, and without the part of an element that it is for. */
  const WHILE = [/:not\((?:\.state-[\w-]+|\[data-[\w-]+[$^*~|]?="[\w-]+"\]|:disabled)\)/, /\.state-[\w-]+|:disabled|\[disabled\]|::?(?:before|after|marker|placeholder|selection|backdrop|first-line|first-letter|-webkit-[\w-]+|-moz-[\w-]+)(?![\w-])/];
  const always = (selector: string): string =>
    WHILE.reduce(
      // Where nothing else is said about an element, any will do.
      (left, { source }) => left.replace(new RegExp(String.raw`(^|[\s>+~(])(?:${source})+(?=$|[\s>+~)])`, 'g'), '$1*').replace(new RegExp(source, 'g'), ''),
      selector.replace(/((?::root|html)[^ ,]*?)\[data-[\w-]+(?:[$^*~|]?="[\w-]+")?\]/g, '$1'),
    ).trim() || '*';
  const turned = new Set(changed.map(({ selector }) => selector));
  const met = new Set<string>();
  const buckets = new Map<string, { selector: string; test: string; pseudo: string }[]>();
  for (const selector of new Set(sheets.flat().map(({ selector }) => selector))) {
    const test = always(selector);
    const last = test.replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '').split(/[\s>+~]+/).at(-1) ?? '';
    const key = /\.([\w-]+)/.exec(last)?.[1] ?? '';
    const pseudo = /::?(before|after)(?![\w-])/.exec(selector)?.[1] ?? '';
    buckets.set(key, [...(buckets.get(key) ?? []), { selector, test, pseudo }]);
  }

  // ---------------------------------------------------------------- one page

  let elements: Element[][] = [];
  let pseudos: Set<string>[] = [];
  const known = new Map<string, number>();
  const load = (html: string): void => {
    elements = frames.map((frame, i) => {
      const inside = frame.contentDocument as Document;
      inside.open();
      inside.write(html);
      inside.close();
      const style = inside.createElement('style');
      // Nothing may be on its way from one look to the other while it is read.
      style.textContent = `${plain(styles[i])}\n*, *::before, *::after { animation: none !important; transition: none !important; }`;
      inside.head.append(style);
      return [...inside.querySelectorAll('*')];
    });
    if (elements[0].length !== elements[1].length) throw new Error('the same page came out as two different ones');
  };
  /**
   * The elements that a changed rule is for, with all that is in them, and of those the ones that
   * are unlike all before them: by the rules for them, and those for all that they are in. If these
   * are as they were, so is everything beside them.
   */
  const fresh = (): number[] => {
    const marks = new Map<Element, number>();
    const near = new Set<Element>();
    const found: number[] = [];
    pseudos = [];
    elements[0].forEach((element, i) => {
      const rules: string[] = [];
      pseudos[i] = new Set();
      for (const key of ['', ...element.classList]) {
        for (const { selector, test, pseudo } of buckets.get(key) ?? []) {
          if (!element.matches(test)) continue;
          rules.push(selector);
          met.add(selector);
          if (pseudo) pseudos[i].add(pseudo);
          if (turned.has(selector)) near.add(element);
        }
      }
      if (near.has(element.parentElement as Element)) near.add(element);
      const own = ['style', 'type', 'disabled', 'hidden'].map((name) => element.getAttribute(name) ?? '-');
      const mark = JSON.stringify([marks.get(element.parentElement as Element), element.tagName, own, rules]);
      if (!known.has(mark)) {
        known.set(mark, known.size);
        if (near.has(element)) found.push(i);
      }
      marks.set(element, known.get(mark) as number);
    });
    return found;
  };

  const path = (element: Element): string => {
    const parts: string[] = [];
    for (let at: Element | null = element; at && parts.length < 4 && !/^(HTML|BODY)$/.test(at.tagName); at = at.parentElement) {
      parts.unshift(at.tagName.toLowerCase() + [...at.classList].filter((name) => !name.startsWith('state-')).map((name) => `.${name}`).join(''));
    }
    return parts.join(' > ') || element.tagName.toLowerCase();
  };
  /** One way to write a colour, and a picture that is the same colour all over. */
  const written = (value: string): string =>
    value
      .replace(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/g, (_, r, g, b, a = '1') => `rgba(${[r, g, b].map((part) => Math.round(Number(part) * 255)).join(', ')}, ${Math.round(Number(a) * 100) / 100})`)
      .replace(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/g, (_, r, g, b, a = '1') => `rgba(${r}, ${g}, ${b}, ${Math.round(Number(a) * 100) / 100})`)
      .replace(/linear-gradient\((rgba\([^)]*\))[^,()]*(?:, *\1[^,()]*)*\)/g, 'all $1');
  const width = new Set<string>();
  /** A rule for one theme under a condition: then every theme has to be tried in every window. */
  const mixed = changed.some(({ media, selector }) => media.length > 0 && /\[data-theme/.test(selector));
  const compare = (which: number[], sizes: string[], closely: string[]): Difference[] => {
    const differences: Difference[] = [];
    const look = (where: string): void => {
      for (const i of which) {
        for (const pseudo of ['', ...pseudos[i]]) {
          const both = elements.map((all, n) => (frames[n].contentWindow as Window).getComputedStyle(all[i], pseudo && `::${pseudo}`));
          for (const property of properties) {
            const [was, is] = both.map((style) => style.getPropertyValue(property));
            if (was === is || written(was) === written(is)) continue;
            differences.push({ what: path(elements[0][i]) + (pseudo && `::${pseudo}`), property, was, is, where });
          }
        }
      }
    };
    const both = (change: (root: HTMLElement, all: Element[]) => void): void =>
      frames.forEach((frame, n) => change((frame.contentDocument as Document).documentElement, elements[n]));
    const theme0 = elements[0][0].getAttribute('data-theme') ?? '';
    const themes = [...new Set([theme0, ...(roots.get('data-theme') ?? [])])];
    for (const size of sizes) {
      const [w, h] = size.split('x');
      for (const frame of frames) Object.assign(frame.style, { width: `${w}px`, height: `${h}px` });
      for (const { media } of sheets.flat()) for (const one of media) if (!width.has(one) && (frames[0].contentWindow as Window).matchMedia(one).matches) width.add(one);
      for (const theme of mixed || closely.includes(size) ? themes : [theme0]) {
        if (theme) both((root) => root.setAttribute('data-theme', theme));
        look(`${size} ${theme}`);
        // In the first of them in every theme, and in the others in one.
        if (!closely.includes(size) || (!mixed && theme !== theme0 && size !== closely[0])) continue;
        // What is pressed is pointed at as well, and what has the ring of the keyboard has the focus too.
        for (const states of [['hover'], ['active', 'hover'], ['focus'], ['focus-visible', 'focus'], ['focus-within']]) {
          const names = states.map((state) => `state-${state}`);
          both((_, all) => all.forEach((element) => element.classList.add(...names)));
          look(`${size} ${theme} ${states[0]}`);
          both((_, all) => all.forEach((element) => element.classList.remove(...names)));
        }
        const off = elements.map((all) => all.filter((element) => element.matches('button:not([disabled]), input:not([disabled])')));
        off.flat().forEach((element) => element.setAttribute('disabled', ''));
        look(`${size} ${theme} switched off`);
        off.flat().forEach((element) => element.removeAttribute('disabled'));
      }
      if (theme0) both((root) => root.setAttribute('data-theme', theme0));
      for (const [name, values] of roots) {
        if (name === 'data-theme') continue;
        const was = elements[0][0].getAttribute(name);
        for (const value of values) {
          if (value === was) continue;
          both((root) => root.setAttribute(name, value));
          look(`${size} ${name}=${value}`);
        }
        both((root) => (was === null ? root.removeAttribute(name) : root.setAttribute(name, was)));
      }
      const insets = Number(w) > Number(h) ? { left: 47, right: 47, bottom: 21, top: 0 } : { left: 0, right: 0, bottom: 34, top: 47 };
      both((root) => Object.entries(insets).forEach(([side, px]) => root.style.setProperty(`--inset-${side}`, `${px}px`)));
      look(`${size} with a notch`);
      both((root) => Object.keys(insets).forEach((side) => root.style.removeProperty(`--inset-${side}`)));
    }
    return differences;
  };

  /** Of the rules that have changed, those that nothing here has tried. */
  const untried = (): string[] => {
    const rules = changed.filter(({ media, selector }) => !met.has(selector) || media.some((one) => !width.has(one)));
    const [p, q] = others;
    const rest = [...p.filter((one) => !q.includes(one)), ...q.filter((one) => !p.includes(one))];
    return [...new Set([...rules.map(({ media, selector, text }) => [...media.map((one) => `@media ${one}`), `${selector} { ${text} }`].join(' ')), ...rest])];
  };
  return {
    load,
    fresh,
    compare,
    untried,
    changed: () => changed.length,
    met: () => [...met],
    width: () => [...width],
    know: (more: string[], sizes: string[]) => (more.forEach((one) => met.add(one)), sizes.forEach((one) => width.add(one))),
  };
}

// -------------------------------------------------------------------- the pages

/** A page as it stands, without what it was made by. */
const KEEP = `(() => {
  const copy = document.documentElement.cloneNode(true);
  for (const node of copy.querySelectorAll('script, link, style, noscript')) node.remove();
  return copy.outerHTML;
})()`;

async function pages(): Promise<[string, string][]> {
  const file = PAGES && join(PAGES, `${game.slug}.json`);
  if (file && existsSync(file)) {
    await browser.stop();
    host.stop();
    return JSON.parse(readFileSync(file, 'utf8')) as [string, string][];
  }
  const kept = new Map<string, string>();
  const { errors } = await walk(dist, played(), async (name, tab) => void kept.set(name, await tab.read(KEEP)));
  if (errors.length > 0) console.log(`  errors on the page: ${[...new Set(errors)].join(' | ')}`);
  if (file) {
    mkdirSync(PAGES, { recursive: true });
    writeFileSync(file, JSON.stringify([...kept]));
  }
  return [...kept];
}

/** The stylesheets of a build in the order of its page. */
function stylesOf(build: string): string {
  const links = readFileSync(join(build, 'index.html'), 'utf8').match(/<link[^>]+rel="stylesheet"[^>]*>/g) ?? [];
  return links.map((link) => readFileSync(join(build, /href="([^"]+)"/.exec(link)?.[1] ?? ''), 'utf8')).join('\n');
}

const since = Date.now();
const all = await pages();
const walked = Date.now();
const styles = [dist, after].map(stylesOf);
const eyes = await startBrowser();
const here = await startHost();
try {
  const hands = await Promise.all(Array.from({ length: 4 }, async () => {
    const tab = await eyes.tab();
    // Each in a window of its own, or the browser would slow down those behind the first.
    await tab.raw('Emulation.setFocusEmulationEnabled', { enabled: true });
    await tab.raw('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 2, mobile: false });
    await tab.raw('Emulation.setScrollbarsHidden', { hidden: true });
    await tab.go(`${here.url}no-such-page/`);
    await sleep(300);
    // The type checker puts a helper around named functions, which the page does not have.
    await tab.read(`window.__name ??= (it) => it, window.two = (${twoFrames.toString()})(${JSON.stringify(styles)}), 1`);
    return tab;
  }));
  const todo: { html: string; which: number[]; name: string }[] = [];
  for (const [name, page] of all) {
    const html = `<!doctype html>${page}`;
    const which = (await hands[0].read(`two.load(${JSON.stringify(html)}), two.fresh()`)) as number[];
    if (which.length > 0) todo.push({ name, html, which });
  }
  const elements = todo.reduce((sum, { which }) => sum + which.length, 0);
  /** By the element: on which pages, and what about it, with the first place and how often. */
  const groups = new Map<string, { places: Set<string>; what: Map<string, { first: string; where: string[] }> }>();
  const queue = [...todo].sort((x, y) => y.which.length - x.which.length);
  await Promise.all(hands.map(async (tab) => {
    for (let page = queue.shift(); page; page = queue.shift()) {
      const { name, html, which } = page;
      const found = (await tab.read(`two.load(${JSON.stringify(html)}), two.fresh(), two.compare(${JSON.stringify(which)}, ${JSON.stringify(WINDOWS)}, ${JSON.stringify(CLOSELY)})`)) as Difference[];
      for (const { what, property, was, is, where } of found) {
        const group = groups.get(what) ?? { places: new Set<string>(), what: new Map<string, { first: string; where: string[] }>() };
        group.places.add(name);
        // A length can be another one in each window.
        const key = /px/.test(was) && /px/.test(is) ? property : `${property}: ${was} -> ${is}`;
        const one = group.what.get(key) ?? { first: `${property}: ${was} -> ${is}`, where: [] };
        one.where.push(where);
        group.what.set(key, one);
        groups.set(what, group);
      }
    }
  }));
  const [met, width] = await Promise.all(['met', 'width'].map(async (what) => [...new Set((await Promise.all(hands.map((tab) => tab.read(`two.${what}()`)))).flat() as string[])]));
  const rules = (await hands[0].read(`two.know(${JSON.stringify(met)}, ${JSON.stringify(width)}), two.untried()`)) as string[];
  const changed = (await hands[0].read('two.changed()')) as number;

  /** Sizes that follow from something else: another font, or a row above that is higher. */
  const FOLLOWS = /^(width|height|top|left|right|bottom|transform-origin|perspective-origin|grid-template-(columns|rows)):/;
  const differ = [...groups];
  const own = differ.filter(([, { what }]) => [...what.values()].some(({ first }) => !FOLLOWS.test(first)));
  for (const [element, { places, what }] of own.slice(0, Number(LINES))) {
    console.log(`  ${element}\n      on ${[...places][0]}${places.size > 1 ? ` and ${places.size - 1} more` : ''}`);
    /** What is different in the same windows is said together. */
    const together = new Map<string, string[]>();
    for (const { first, where } of what.values()) together.set(where.join(), [...(together.get(where.join()) ?? []), first]);
    for (const [where, list] of together) {
      const looks = where.split(',');
      console.log(`      ${looks.length > 3 ? `in ${looks.length} windows and states, such as ${looks[0]}` : looks.join(', ')}\n        ${list.join('\n        ')}`);
    }
  }
  if (own.length > Number(LINES)) console.log(`  and ${own.length - Number(LINES)} more`);
  const sizes = differ.filter((one) => !own.includes(one)).map(([element, { what }]) => `    ${element}   ${[...what.values()].map(({ first, where }) => `${first}, ${where[0]}`).slice(0, 2).join('; ')}`);
  if (sizes.length > 0) console.log(`  and only the size or the place of\n${sizes.slice(0, Number(LINES)).join('\n')}${sizes.length > Number(LINES) ? `\n    and ${sizes.length - Number(LINES)} more` : ''}`);
  if (todo.length > 0 && rules.length > 0) console.log(`  changed, and on no page or in no window here. To be looked at by hand:\n${rules.map((rule) => `    ${rule}`).join('\n')}`);
  const errors = hands.flatMap((tab) => tab.errors);
  if (errors.length > 0) console.log(`  errors: ${[...new Set(errors)].join(' | ')}`);
  console.log(`${game.slug}: ${changed} changed rules, for ${elements} different elements on ${all.length} pages, in ${WINDOWS.length} windows and every theme. ${groups.size ? `${groups.size} of them differ` : 'No differences'}. ${Math.round((walked - since) / 1000)} + ${Math.round((Date.now() - walked) / 1000)} s`);
  process.exitCode = groups.size + errors.length > 0 ? 1 : 0;
} finally {
  await eyes.stop();
  here.stop();
}
