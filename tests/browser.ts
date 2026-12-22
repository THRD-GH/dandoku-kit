/**
 * Opens built games in a real browser, all on one address as they are on
 * dandoku.com, and checks that they still open when the host is no help.
 *
 *   node tests/browser.ts <folder of builds> [<folder of earlier builds>]
 *
 * Each folder holds one folder per game. The earlier builds, if given, are
 * opened first, and the others then arrive as an update, the way a player gets
 * them. It needs Edge or Chrome; set BROWSER to use another one.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';

const BROWSERS = [
  process.env.BROWSER ?? '',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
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

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function until<T>(what: string, limit: number, read: () => Promise<T> | T): Promise<T> {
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
async function startHost() {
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

async function startBrowser() {
  const exe = BROWSERS.find((path) => path && existsSync(path));
  if (!exe) throw new Error('no browser found: set BROWSER to the path of Edge or Chrome');
  const profile = mkdtempSync(join(tmpdir(), 'dandoku-kit-browser-'));
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--mute-audio', 'about:blank'];
  if (process.env.CI) args.unshift('--no-sandbox');
  const child: ChildProcess = spawn(exe, args, { windowsHide: true, stdio: 'ignore' });
  const gone = new Promise<void>((resolve) => child.once('exit', () => resolve()));

  const port = await until('the browser starts', 30_000, () => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim());
  const { webSocketDebuggerUrl } = await until('the browser answers', 10_000, async () => (await fetch(`http://127.0.0.1:${port}/json/version`)).json() as Answer);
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
    async tab() {
      const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
      const errors: string[] = [];
      heard.set(sessionId, (method, params) => {
        if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      });
      for (const part of ['Page', 'Runtime', 'Network']) await call(`${part}.enable`, {}, sessionId);
      return {
        errors,
        go: (url: string) => call('Page.navigate', { url }, sessionId),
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
      await Promise.race([gone, sleep(5000)]);
      if (child.exitCode === null && process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', `${child.pid}`], { windowsHide: true });
      else if (child.exitCode === null) child.kill('SIGKILL');
      await sleep(300);
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
      } catch {
        console.warn(`could not delete ${profile}`);
      }
    },
  };
}

// ------------------------------------------------------------------ the checks

/** Returns what went wrong: an empty list if nothing did. */
export async function tryInBrowser(builds: string, earlier?: string): Promise<string[]> {
  const games = readdirSync(builds).filter((slug) => existsSync(join(builds, slug, 'sw.js')));
  const wrong: string[] = [];
  const say = (ok: boolean, slug: string, line: string): void => {
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${slug.padEnd(8)} ${line}`);
    if (!ok) wrong.push(`${slug}: ${line}`);
  };
  const versionIn = (folder: string, slug: string): string =>
    /VERSION = ['"]([0-9a-f]+)['"]/.exec(readFileSync(join(folder, slug, 'sw.js'), 'utf8'))?.[1] ?? '';

  const host = await startHost();
  const browser = await startBrowser();
  try {
    const tabs = new Map(await Promise.all(games.map(async (slug) => [slug, await browser.tab()] as const)));
    const drawn = (slug: string) => `location.pathname.startsWith('/${slug}/') && document.querySelector('#app')?.childElementCount > 0`;

    // One after another: each worker that starts can harm the ones before it.
    const openAll = async (folder: string): Promise<void> => {
      host.root = folder;
      for (const [slug, tab] of tabs) {
        await tab.go('about:blank');
        await tab.go(`${host.url}${slug}/`);
        await until(`${slug} is on the screen`, 15_000, () => tab.read(drawn(slug)));
        await until(`${slug}'s worker ${versionIn(folder, slug)} is running`, 20_000, () =>
          tab.read(`(async () => {
            const it = await navigator.serviceWorker.getRegistration();
            if (it?.active?.state !== 'activated' || it.installing || it.waiting) return false;
            // The cache is there before its files are, so look for the page in it.
            const name = (await caches.keys()).find((name) => name.endsWith('-shell-${versionIn(folder, slug)}'));
            return Boolean(name && await caches.match('/${slug}/', { cacheName: name, ignoreVary: true }));
          })()`));
      }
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
      const now = versionIn(builds, slug);
      const page = readFileSync(join(builds, slug, 'index.html'), 'utf8');
      const good = shells.length === 1 && shells[0][0].endsWith(`-${now}`) && shells[0][1] === page;
      say(good, slug, good ? `one copy on the device, ${shells[0][0]}` : `copies on the device: ${shells.map(([name, body]) => `${name}${body === page ? '' : ' (another page)'}`).join(', ') || 'none'}`);
    }

    for (const state of ['off', 'silent', 'failing'] as const) {
      await any.forget();
      host.become(state);
      await Promise.all([...tabs].map(async ([slug, tab]) => {
        const since = Date.now();
        tab.go(`${host.url}${slug}/`).catch(() => {});
        const open = await until('', PATIENCE, () => tab.read(drawn(slug))).catch(() => false);
        say(Boolean(open), slug, `host ${state}: ${open ? `open after ${((Date.now() - since) / 1000).toFixed(1)} s` : `not open after ${PATIENCE / 1000} s`}`);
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
    await browser.stop();
    host.stop();
  }
  return wrong;
}

if (basename(process.argv[1] ?? '') === 'browser.ts') {
  const [builds, earlier] = process.argv.slice(2);
  if (!builds) throw new Error('Usage: browser.ts <folder of builds> [<folder of earlier builds>]');
  const wrong = await tryInBrowser(builds, earlier);
  console.log(wrong.length === 0 ? 'all fine' : `${wrong.length} wrong`);
  process.exitCode = wrong.length === 0 ? 0 : 1;
}
