/**
 * Opens built games in a real browser, all on one address as they are on
 * dandoku.com, and checks that they still open when the host is no help.
 *
 *   node tests/browser.ts <folder of builds> [<earlier builds> [<later builds>]]
 *
 * Each folder holds one folder per game. The earlier builds, if given, are
 * opened first, and the others then arrive as an update, the way a player gets
 * them. The later ones are for the notice of a new version: every game in there
 * is deployed again while some players have it open and others do not. It needs
 * Chrome; set BROWSER to the path of another one, such as Edge.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';

/** Edge is left out on purpose. It tells Windows about its tabs, for Alt+Tab, and Explorer has crashed over them. */
const BROWSERS = [
  process.env.BROWSER ?? '',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  // Installed for one person only.
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
/** On the screen this soon with a host that never answers: the worker's own wait, and time to draw. */
const PATIENCE = 6000;
/** The strip at the bottom of an iPhone that belongs to the phone. */
const HOME_BAR = 34;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function until<T>(what: string, limit: number, read: () => Promise<T> | T): Promise<T> {
  const end = Date.now() + limit;
  for (;;) {
    // A page still waiting for the host may not answer at all.
    const value = await Promise.race([Promise.resolve().then(read).catch(() => null), sleep(1500).then(() => null)]);
    if (value) return value;
    if (Date.now() > end) throw new Error(`${what}: not after ${limit / 1000} s`);
    await sleep(100);
  }
}

// ------------------------------------------------------------------- the host

type State = 'up' | 'off' | 'silent' | 'failing';

/** A host like GitHub Pages: ten minutes in the browser's cache, then an ETag. */
export async function startHost() {
  const host = {
    root: '',
    state: 'up' as State,
    url: '',
    /** Change how the host answers. Requests left hanging would use up the browser's connections. */
    become(state: State): void {
      host.state = state;
      server.closeAllConnections();
    },
    stop(): void {
      server.closeAllConnections();
      server.close();
    },
  };
  const server = createServer((request, response) => {
    if (host.state === 'silent') return;
    if (host.state === 'off') return void request.socket.destroy();
    const send = (status: number, body: string | Buffer, headers: Record<string, string>): void => {
      response.writeHead(status, headers);
      response.end(body);
    };
    const page = { 'content-type': TYPES['.html'] };
    if (host.state === 'failing') return send(503, '<title>Down</title>The host is down', page);
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://host').pathname);
    const file = join(host.root, path.endsWith('/') ? `${path}index.html` : path);
    if (!existsSync(file) || !statSync(file).isFile()) return send(404, '<title>No such page</title>', page);
    const body = readFileSync(file);
    const etag = `"${createHash('sha256').update(body).digest('hex').slice(0, 16)}"`;
    const headers = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600', etag };
    if (request.headers['if-none-match'] === etag) send(304, '', headers);
    else send(200, body, headers);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  host.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return host;
}

// ---------------------------------------------------------------- the browser

type Params = Record<string, unknown>;
// The browser's own debugging protocol. Its replies are used as they come.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Answer = any;

/** A run that is ended from outside cannot tidy up, and leaves 16 MB behind. The next one a day later does it. */
function clearLeftovers(): void {
  for (const name of readdirSync(tmpdir()).filter((name) => name.startsWith('dandoku-kit-'))) {
    const path = join(tmpdir(), name);
    try {
      if (Date.now() - statSync(path).mtimeMs > 86_400_000) rmSync(path, { recursive: true, force: true });
    } catch {
      // Still in use, or gone already.
    }
  }
}

/** Whether this run has said which browser it is in. */
let named = false;

export async function startBrowser() {
  const exe = BROWSERS.find((path) => path && existsSync(path));
  if (!exe) throw new Error('no Chrome found: set BROWSER to the path of another browser');
  clearLeftovers();
  // New and empty each time. Never the profile of the person whose computer this is.
  const profile = mkdtempSync(join(tmpdir(), 'dandoku-kit-browser-'));
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--mute-audio',
    // Without these Chrome fetches up to 90 MB for itself into every new profile.
    '--disable-component-update', '--disable-background-networking', '--disable-features=OptimizationHints',
    // A phone takes a finger that slides 8 px for a scroll. Chrome on a computer allows 15.
    '--touch-slop-distance=8', 'about:blank'];
  if (process.env.CI) args.unshift('--no-sandbox');
  const child: ChildProcess = spawn(exe, args, { windowsHide: true, stdio: 'ignore' });
  const gone = new Promise<void>((resolve) => child.once('exit', () => resolve()));
  const kill = (): void => {
    if (child.exitCode !== null) return;
    if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', `${child.pid}`], { windowsHide: true });
    else child.kill('SIGKILL');
  };
  // However this ends, no browser is left running.
  process.once('exit', kill);

  const port = await until('the browser starts', 30_000, () => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim());
  const { webSocketDebuggerUrl, Browser: name } = await until('the browser answers', 10_000, async () => (await fetch(`http://127.0.0.1:${port}/json/version`)).json() as Answer);
  if (!named) console.log(`  in ${name.replace('/', ' ')}`);
  named = true;
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));

  let last = 0;
  const waiting = new Map<number, { resolve: (value: Answer) => void; reject: (error: Error) => void }>();
  const heard = new Map<string, (method: string, params: Answer) => void>();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(String(data));
    if (!message.id) return heard.get(message.sessionId)?.(message.method, message.params);
    const call = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) call?.reject(new Error(message.error.message));
    else call?.resolve(message.result);
  });
  const call = (method: string, params: Params = {}, sessionId?: string): Promise<Answer> =>
    new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      socket.send(JSON.stringify({ id: last, method, params, sessionId }));
    });

  return {
    /** Someone else, with a device of their own: nothing stored, and no workers. */
    async player(): Promise<string> {
      return (await call('Target.createBrowserContext')).browserContextId;
    },
    async tab(player?: string) {
      const { targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId: player });
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
      const errors: string[] = [];
      const happened: string[] = [];
      let picked = '';
      heard.set(sessionId, (method, params) => {
        if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
        if (method === 'Page.fileChooserOpened') {
          happened.push('a window for a file');
          if (picked) call('DOM.setFileInputFiles', { files: [picked], backendNodeId: params.backendNodeId }, sessionId).catch((e: Error) => errors.push(e.message));
        }
        if (method === 'Page.downloadWillBegin') happened.push(`a download, ${params.suggestedFilename}`);
        if (method === 'Page.windowOpen') happened.push('another window');
        if (method === 'Page.javascriptDialogOpening') {
          happened.push(`the browser asks "${params.message}"`);
          call('Page.handleJavaScriptDialog', { accept: false }, sessionId).catch(() => {});
        }
      });
      for (const part of ['Page', 'Runtime', 'Network']) await call(`${part}.enable`, {}, sessionId);
      return {
        errors,
        /** What a press has set off outside the page. Windows for a file only after `willPick`. */
        happened,
        go: (url: string) => call('Page.navigate', { url }, sessionId),
        /** In front of the others on the same device. They are hidden then, and the page is told so. */
        show: () => call('Page.bringToFront', {}, sessionId),
        /** The width of a small phone, with a bar at the bottom like an iPhone's. */
        async phone(): Promise<void> {
          await call('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, deviceScaleFactor: 2, mobile: true }, sessionId);
          await call('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: HOME_BAR } }, sessionId);
        },
        /** The file the player picks whenever the page opens the browser's own window for one, or '' for none. */
        async willPick(path: string): Promise<void> {
          picked = path;
          await call('Page.setInterceptFileChooserDialog', { enabled: true }, sessionId);
        },
        /** Anything else the browser's protocol can do in this tab. */
        raw: (method: string, params: Params = {}) => call(method, params, sessionId),
        /** Drop what the browser itself has kept, so that only the worker's copy is left. */
        forget: () => call('Network.clearBrowserCache', {}, sessionId),
        async read(expression: string): Promise<Answer> {
          const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
          if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
          return result.value;
        },
      };
    },
    async stop() {
      call('Browser.close').catch(() => {});
      // By force only if it hangs. On a busy computer it can need more than ten seconds.
      const late = setTimeout(kill, 45_000);
      await gone;
      clearTimeout(late);
      // Windows holds the profile a moment longer.
      for (let tries = 0; tries < 10 && existsSync(profile); tries++) {
        await sleep(300);
        try {
          rmSync(profile, { recursive: true, force: true });
        } catch {
          if (tries === 9) console.warn(`could not delete ${profile}`);
        }
      }
    },
  };
}

// ------------------------------------------------------------------ the checks

type Host = Awaited<ReturnType<typeof startHost>>;
type Browser = Awaited<ReturnType<typeof startBrowser>>;
type Tab = Awaited<ReturnType<Browser['tab']>>;
type Say = (ok: boolean, slug: string, line: string) => void;

const gamesIn = (folder: string): string[] => readdirSync(folder).filter((slug) => existsSync(join(folder, slug, 'sw.js')));
const pageIn = (folder: string, slug: string): string => readFileSync(join(folder, slug, 'index.html'), 'utf8');
const versionIn = (folder: string, slug: string): string =>
  /VERSION = ['"]([0-9a-f]+)['"]/.exec(readFileSync(join(folder, slug, 'sw.js'), 'utf8'))?.[1] ?? '';

const drawn = (slug: string): string => `location.pathname.startsWith('/${slug}/') && document.querySelector('#app')?.childElementCount > 0`;

/** Wait until the worker on this device is the host's, with its files. */
async function settled(tab: Tab, host: Host, slug: string): Promise<void> {
  const version = versionIn(host.root, slug);
  await until(`${slug}'s worker ${version} is running`, 20_000, () =>
    tab.read(`(async () => {
      const it = await navigator.serviceWorker.getRegistration();
      if (it?.active?.state !== 'activated' || it.installing || it.waiting) return false;
      // The cache is there before its files are, so look for the page in it.
      const name = (await caches.keys()).find((name) => name.endsWith('-shell-${version}'));
      return Boolean(name && await caches.match('/${slug}/', { cacheName: name, ignoreVary: true }));
    })()`));
}

async function open(tab: Tab, host: Host, slug: string): Promise<void> {
  await tab.go('about:blank');
  await tab.go(`${host.url}${slug}/`);
  await until(`${slug} is on the screen`, 15_000, () => tab.read(drawn(slug)));
  await settled(tab, host, slug);
}

/** One player with every game: they all have to open whatever the host does. */
async function withoutHelp(browser: Browser, say: Say, builds: string, earlier?: string): Promise<void> {
  const games = gamesIn(builds);
  const host = await startHost();
  try {
    const tabs = new Map(await Promise.all(games.map(async (slug) => [slug, await browser.tab()] as const)));
    // One after another: each worker that starts can harm the ones before it.
    const openAll = async (folder: string): Promise<void> => {
      host.root = folder;
      for (const [slug, tab] of tabs) await open(tab, host, slug);
    };
    if (earlier) await openAll(earlier);
    await openAll(builds);

    // Then the device loses them all, and each game has to notice when it is next opened.
    const any = [...tabs.values()][0];
    await any.read('caches.keys().then((names) => Promise.all(names.map((name) => caches.delete(name))))');
    await openAll(builds);

    for (const slug of games) {
      const shells = await any.read(`(async () => {
        const found = [];
        for (const name of await caches.keys()) {
          const page = await caches.match('${host.url}${slug}/', { cacheName: name, ignoreVary: true });
          if (page) found.push([name, await page.text()]);
        }
        return found;
      })()`) as [string, string][];
      const page = pageIn(builds, slug);
      const good = shells.length === 1 && shells[0][0].endsWith(`-${versionIn(builds, slug)}`) && shells[0][1] === page;
      say(good, slug, good ? `one copy on the device, ${shells[0][0]}` : `copies on the device: ${shells.map(([name, body]) => `${name}${body === page ? '' : ' (another page)'}`).join(', ') || 'none'}`);
    }

    for (const state of ['off', 'silent', 'failing'] as const) {
      await any.forget();
      host.become(state);
      await Promise.all([...tabs].map(async ([slug, tab]) => {
        const since = Date.now();
        tab.go(`${host.url}${slug}/`).catch(() => {});
        const there = await until('', PATIENCE, () => tab.read(drawn(slug))).catch(() => false);
        say(Boolean(there), slug, `host ${state}: ${there ? `open after ${((Date.now() - since) / 1000).toFixed(1)} s` : `not open after ${PATIENCE / 1000} s`}`);
      }));
      host.become('up');
      await Promise.all([...tabs.values()].map((tab) => tab.go('about:blank')));
    }

    await Promise.all([...tabs].map(async ([slug, tab]) => {
      await tab.go(`${host.url}${slug}/no-such-page`);
      const title = await until('', 5000, () => tab.read('document.title')).catch(() => '');
      say(title === 'No such page', slug, `a wrong address shows ${title === 'No such page' ? "the site's own page for it" : `"${title}"`}`);
      if (tab.errors.length > 0) say(false, slug, `errors on the page: ${tab.errors.join(' | ')}`);
    }));
  } finally {
    host.stop();
  }
}

/** Those who have the old version on the screen are told of a new one, and nobody else. */
async function newVersion(browser: Browser, say: Say, builds: string, later: string): Promise<void> {
  /** What the notice says, or an empty line. */
  const told = (tab: Tab): Promise<string> => tab.read("document.querySelector('.update-notice')?.innerText.replace(/\\s+/g, ' ').trim() ?? ''");
  const press = (tab: Tab, label: string): Promise<unknown> =>
    tab.read(`[...document.querySelectorAll('.update-notice button')].find((node) => node.textContent === '${label}').click()`).catch(() => {});
  /** The files a page is built from. */
  const files = (html: string): string => [...html.matchAll(/assets\/([\w.-]+)/g)].map(([, name]) => name).sort().join();
  const isNew = async (tab: Tab, slug: string): Promise<boolean> => files(await tab.read('document.head.innerHTML')) === files(pageIn(later, slug));

  const host = await startHost();
  try {
    host.root = builds;
    const players = await Promise.all(gamesIn(later).map(async (slug) => {
      // One player has the game open twice when it is deployed, with the second page
      // in front. Another player opens it afterwards.
      const here = await browser.player();
      const [first, second, after] = [await browser.tab(here), await browser.tab(here), await browser.tab(await browser.player())];
      for (const tab of [first, second, after]) await open(tab, host, slug);
      await after.go('about:blank');
      await after.forget();
      await first.phone();
      // The notice comes up under a finger that was about to tap something else.
      await first.read(`new MutationObserver((_, watch) => {
        const button = document.querySelector('.update-notice button');
        if (!button) return;
        watch.disconnect();
        button.click();
      }).observe(document.body, { childList: true })`);
      return { slug, first, second, after };
    }));

    host.root = later;
    await Promise.all(players.map(async ({ slug, first, second, after }) => {
      await first.show();
      await until('', 15_000, () => told(first)).catch(() => '');
      const words = await told(first);
      const place = await first.read(`(() => {
        const node = document.querySelector('.update-notice');
        if (!node) return null;
        const { left, top, right, bottom } = node.getBoundingClientRect();
        return getComputedStyle(node).position === 'fixed' && left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight - ${HOME_BAR};
      })()`);
      say(words === 'A new version is ready. Later Reload' && place === true, slug, `open during a deploy: "${words}"${place === false ? ', not in its place on a narrow screen' : ''}`);

      await until('', 5000, () => told(second)).catch(() => '');
      await sleep(1000);
      await press(second, 'Reload');
      const reloaded = await until('', 10_000, () => isNew(second, slug)).catch(() => false);
      await sleep(1000);
      say(reloaded && (await told(second)) === '', slug, `Reload brings the new version: ${reloaded}, and then says "${await told(second)}"`);

      await open(after, host, slug);
      await sleep(1500);
      say((await isNew(after, slug)) && (await told(after)) === '', slug, `opened after the deploy: the new version: ${await isNew(after, slug)}, told "${await told(after)}"`);
    }));

    // Another deploy, for the player who said Later.
    await Promise.all(players.map(({ first }) => press(first, 'Later')));
    host.root = builds;
    await Promise.all(players.map(async ({ slug, first, second, after }) => {
      await second.show();
      await first.show();
      await settled(first, host, slug);
      await sleep(1000);
      const words = await told(first);
      say(words === '', slug, `after Later: ${words === '' ? 'nothing more is said' : `"${words}"`}`);
      const errors = [first, second, after].flatMap((tab) => tab.errors);
      if (errors.length > 0) say(false, slug, `errors on the page: ${errors.join(' | ')}`);
    }));
  } finally {
    host.stop();
  }
}

/** Returns what went wrong: an empty list if nothing did. */
export async function tryInBrowser(builds: string, earlier?: string, later?: string): Promise<string[]> {
  const wrong: string[] = [];
  const say: Say = (ok, slug, line) => {
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${slug.padEnd(8)} ${line}`);
    if (!ok) wrong.push(`${slug}: ${line}`);
  };
  const browser = await startBrowser();
  try {
    // Side by side, on hosts of their own. Both finish before the browser goes.
    const parts = await Promise.allSettled([withoutHelp(browser, say, builds, earlier), later && newVersion(browser, say, builds, later)]);
    for (const part of parts) if (part.status === 'rejected') throw part.reason;
  } finally {
    await browser.stop();
  }
  return wrong;
}

if (basename(process.argv[1] ?? '') === 'browser.ts') {
  const [builds, earlier, later] = process.argv.slice(2);
  if (!builds) throw new Error('Usage: browser.ts <folder of builds> [<earlier builds> [<later builds>]]');
  const wrong = await tryInBrowser(builds, earlier, later);
  console.log(wrong.length === 0 ? 'all fine' : `${wrong.length} wrong`);
  process.exitCode = wrong.length === 0 ? 0 : 1;
}
