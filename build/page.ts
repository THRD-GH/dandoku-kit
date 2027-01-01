/**
 * What a game's index.html needs in its head, as a plugin for vite.config.ts:
 *
 *   plugins: [page({ slug: 'killer', prefix: 'ks', app: 'killer-sudoku' })]
 *
 * It puts two things into the page:
 *
 * - A title, a line and a picture for when a link to the game is shared.
 * - A short script that runs before anything is drawn. It gives the page the colours
 *   it had the last time, where it used to open in others for up to three seconds.
 *   What the browser draws itself, such as a scrollbar, goes with them: light in a
 *   theme whose name ends in `day`, and dark in any other.
 *   If the game does not start, it says so and offers a way out, where there used
 *   to be an empty page. And in a browser that stores nothing the game can still be
 *   played, for as long as the page is open.
 *
 * The rest comes from the page itself: its title, its description, the theme on
 * <html data-theme> and the colour in <meta name="theme-color"> that a new player
 * gets. The game's own half is web/page.ts.
 */

export interface PageOptions {
  /** Where the game is on dandoku.com: `killer`. */
  slug: string;
  /** This game's own prefix, the one its saves use: `ks`. */
  prefix: string;
  /** What its backups say they are from: `killer-sudoku`. */
  app: string;
}

const SITE = 'https://dandoku.com/';

/** The page with everything in it. */
export function pageWith(html: string, options: PageOptions): string {
  const find = (what: string, pattern: RegExp): RegExpExecArray => {
    const found = pattern.exec(html);
    if (!found) throw new Error(`index.html needs ${what}`);
    return found;
  };
  const [, title] = find('a <title>', /<title>([^<]+)<\/title>/);
  const [description, line] = find('a description', /<meta name="description" content="([^"]+)"[^>]*>/);
  const [colour] = find('a theme-color', /<meta name="theme-color" content="[^"]+"[^>]*>/);
  find('data-theme on <html>, with the theme a new player gets', /<html\b[^>]*\bdata-theme="[^"]+"/);

  // No og:url. It would make every link to a puzzle count as a link to the game.
  const card = Object.entries({
    'og:type': 'website',
    'og:site_name': 'DanDoku',
    'og:title': title.replaceAll('"', '&quot;'),
    'og:description': line,
    'og:image': `${SITE}link-cards/${options.slug}.jpg`,
    'og:image:width': '1200',
    'og:image:height': '630',
  }).map(([property, content]) => `<meta property="${property}" content="${content}" />`);
  card.push('<meta name="twitter:card" content="summary_large_image" />');

  const facts = JSON.stringify({ name: title, prefix: `${options.prefix}:v1:`, app: options.app }).replaceAll('<', '\\u003c');
  const script = SCRIPT.trim().split('\n').map((text) => text.trim()).filter((text) => text && !text.startsWith('//')).join('\n');
  // The script changes the theme-color, so it comes after it. And before the
  // stylesheet, which it would otherwise wait for.
  return html
    .replace(description, () => [description, ...card].join('\n    '))
    .replace(colour, () => `${colour}\n    <script>\n(function (game) {\n${script}\n})(${facts});\n    </script>`);
}

export function page(options: PageOptions): { name: string; transformIndexHtml: (html: string) => string } {
  return { name: 'dandoku-page', transformIndexHtml: (html) => pageWith(html, options) };
}

/**
 * In plain old JavaScript, because it also has to run where the game does not. It
 * uses nothing the game brings with it, not even its stylesheet.
 */
const SCRIPT = `
var page = document.documentElement;
var started = false;
var shown = false;

// A browser that has been told to store nothing refuses every question about its
// storage, and a game stops at the first one. So it gets a shelf in its place, which
// lasts as long as the page. By the last line web/stored.ts knows what to tell the player.
function Shelf() {}
Shelf.prototype = {
  getItem: function (key) { return this.hasOwnProperty(key) ? this[key] : null; },
  setItem: function (key, value) { this[key] = String(value); },
  removeItem: function (key) { delete this[key]; },
  clear: function () { Object.keys(this).forEach(this.removeItem, this); },
  key: function (i) { return Object.keys(this)[i] || null; },
  get length() { return Object.keys(this).length; },
  onlyForNow: true
};
try {
  localStorage.length;
} catch (e) {
  Object.defineProperty(window, 'localStorage', { value: new Shelf(), configurable: true });
}

// Without this, scrollbars and the like go with the setting of the PC. The word "only" keeps
// a phone from darkening a light page. A browser that does not know it stays with the line
// before.
function draw(theme) {
  var light = /day$/.test(theme);
  page.style.colorScheme = light ? 'light' : 'dark';
  if (light) page.style.colorScheme = 'only light';
}
draw(page.getAttribute('data-theme'));

function wear(theme, colour) {
  page.setAttribute('data-theme', theme);
  draw(theme);
  document.querySelector('meta[name="theme-color"]').setAttribute('content', colour);
}
try {
  var look = JSON.parse(localStorage.getItem(game.prefix + 'look'));
  if (look) wear(look[0], look[1]);
} catch (e) {}

// Everything the game has stored, by the part of the key after its prefix.
function stored(which) {
  try {
    return Object.keys(localStorage).filter(function (key) {
      return key.indexOf(game.prefix) === 0 && which.test(key.slice(game.prefix.length));
    });
  } catch (e) {
    return [];
  }
}

// A backup like the game's own, which Import in Settings takes back. A saved game
// with nothing in it may be why this page is up, so it is left out.
function copy() {
  var data = { app: game.app, version: 1, exportedAt: new Date().toISOString(), history: {}, saves: [] };
  stored(/^(settings|history|days|rewards|generator|save)/).forEach(function (key) {
    var name = key.slice(game.prefix.length);
    var value;
    try {
      value = JSON.parse(localStorage.getItem(key));
    } catch (e) {}
    if (!value) return;
    if (name.indexOf('save') !== 0) data[name] = value;
    else data.saves = data.saves.concat(value.puzzle ? value : Object.keys(value).map(function (id) { return value[id]; }));
  });
  data.saves = data.saves.filter(function (save) {
    return save && save.id && save.puzzle && Array.isArray(save.values || save.placed);
  });
  var link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  link.download = game.app + '-backup.json';
  link.click();
}

// "why" is given only if the game broke down while starting. Without it, its files
// did not arrive, and what is stored has nothing to do with it.
function rescue(why, sure) {
  var app = document.getElementById('app');
  if (started || shown || (!sure && app && app.firstChild)) return;
  shown = true;

  var box = document.createElement('div');
  box.className = 'rescue';
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;z-index:99;overflow:auto;padding:2rem 1rem;color-scheme:light;background:#fffdfa;color:#17273d;font:1rem/1.45 system-ui,sans-serif';
  function add(tag, words, style) {
    var node = document.createElement(tag);
    node.textContent = words;
    node.style.cssText = 'display:block;box-sizing:border-box;width:100%;max-width:26rem;margin:0 auto .75rem;' + style;
    box.appendChild(node);
    return node;
  }
  function button(words, act) {
    var node = add('button', words, 'padding:.7rem .9rem;border:2px solid #17273d;border-radius:2px;background:#fffdfa;color:#17273d;font:inherit;cursor:pointer');
    node.type = 'button';
    node.onclick = act;
  }

  var old = !Object.hasOwn;
  var games = stored(/^save/).length > 0;
  var blank = stored(/^/).length === 0;
  add('h1', game.name + ' could not start.', 'font-size:1.5rem;line-height:1.2');
  if (old) add('p', 'This browser is too old for it. Update the browser, or the phone, and try again. Your games are still on this device.', '');
  else if (!why) add('p', 'Its files did not arrive. Check the connection and try again. Your games are still on this device.', '');
  else {
    if (blank) add('p', 'Something in it went wrong. Try again later.', '');
    else add('p', 'Something it has stored on this device may be in the way. Save a copy of your games first. ' + (games ? 'Then clear the unfinished ones. Your times and settings stay.' : 'Then start from nothing.'), '');
    add('p', why, 'padding:.5rem .6rem;border:1px solid #17273d3d;font:.8rem/1.4 ui-monospace,Consolas,monospace;overflow-wrap:anywhere');
  }
  button('Try again', function () { location.reload(); });
  if (why && !old && !blank) {
    button('Save a copy of my games', copy);
    button(games ? 'Clear unfinished games' : 'Start from nothing', function () {
      if (!confirm(games ? 'Throw away the unfinished games on this device? Your times and settings stay.' : 'Throw away everything ' + game.name + ' has stored on this device?')) return;
      stored(games ? /^(save|cache)/ : /^/).forEach(function (key) { localStorage.removeItem(key); });
      location.reload();
    });
  }
  (document.body || page).appendChild(box);
}

// A file that does not arrive, or a program that breaks down before it has begun.
addEventListener('error', function (event) {
  var from = event.target;
  if (from && (from.tagName === 'SCRIPT' || from.rel === 'stylesheet')) setTimeout(rescue, 500);
  else if (from === window && String(event.filename).indexOf(location.origin) === 0) setTimeout(rescue, 500, event.message);
}, true);
addEventListener('unhandledrejection', function (event) { setTimeout(rescue, 500, String(event.reason)); });
// Or nothing at all.
setTimeout(rescue, 10000);

window.dandoku = {
  look: function (theme, colour) {
    wear(theme, colour);
    try {
      localStorage.setItem(game.prefix + 'look', JSON.stringify([theme, colour]));
    } catch (e) {}
  },
  started: function () {
    started = true;
    var box = document.querySelector('.rescue');
    if (box) box.remove();
  },
  rescue: function (why) { rescue(why, true); }
};
`;
