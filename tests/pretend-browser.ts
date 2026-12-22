/**
 * Enough of a browser to run the games' workers in Node: one address, one set
 * of caches shared by every game on it, and a host that can be switched off,
 * left silent or made to fail.
 *
 * This tests the workers' own logic. browser.ts tries the same in a real one.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const ADDRESS = 'https://games.example';

export type Host = 'up' | 'off' | 'silent' | 'failing' | 'moved';

export interface Reply {
  ok: boolean;
  status: number;
  type: string;
  body: string;
  clone(): Reply;
}

export interface Asked {
  url: string;
  method: string;
  mode: string;
  cache?: string;
}

export function reply(body: string, status = 200, type = 'basic'): Reply {
  return { ok: status >= 200 && status < 300, status, type, body, clone: () => reply(body, status, type) };
}

export class Address {
  host: Host = 'up';
  /** The build each game is served from: `killer` to a folder. */
  readonly builds = new Map<string, string>();
  /** Every request that reached the host. */
  readonly asked: Asked[] = [];
  readonly stores = new Map<string, Map<string, Reply>>();

  /** Put a cache on the device, as an earlier version would have left it. */
  leave(name: string, files: Record<string, string>): void {
    this.stores.set(name, new Map(Object.entries(files).map(([path, body]) => [ADDRESS + path, reply(body)])));
  }

  /** The names of the caches on the device. */
  names(): string[] {
    return [...this.stores.keys()].sort();
  }

  /** Load a game's worker and run it through install and activate, as a visit does. */
  async visit(slug: string): Promise<Worker> {
    const worker = new Worker(this, slug);
    await worker.start();
    return worker;
  }

  async answer(request: Asked): Promise<Reply> {
    if (this.host === 'off') throw new TypeError('Failed to fetch');
    this.asked.push(request);
    if (this.host === 'silent') return new Promise<Reply>(() => {});
    if (this.host === 'failing') return reply('The host is down', 503);
    if (this.host === 'moved') return reply('', 0, 'opaqueredirect');
    const [, slug, ...rest] = new URL(request.url).pathname.split('/');
    const build = this.builds.get(slug);
    const file = join(build ?? '', rest.join('/') || 'index.html');
    return build && existsSync(file) ? reply(readFileSync(file, 'utf8')) : reply('No such page', 404);
  }
}

type Listener = (event: object) => void;

export class Worker {
  readonly #home: string;
  readonly #on = new Map<string, Listener>();

  constructor(address: Address, slug: string) {
    this.#home = `${ADDRESS}/${slug}/`;
    const home = this.#home;
    const { stores } = address;

    class Request {
      url: string;
      method = 'GET';
      mode = 'no-cors';
      cache?: string;
      constructor(file: string, init: Partial<Asked> = {}) {
        Object.assign(this, init);
        this.url = new URL(file, home).href;
      }
    }
    const urlOf = (request: string | Asked): string =>
      typeof request === 'string' ? new URL(request, home).href : request.url;
    // Everything is stored as if the host had sent "Vary: Origin", which only
    // requests made in CORS mode carry.
    const find = (store: Map<string, Reply> | undefined, request: string | Asked, ignoreVary?: boolean): Reply | undefined =>
      typeof request !== 'string' && request.mode === 'cors' && !ignoreVary ? undefined : store?.get(urlOf(request))?.clone();

    const caches = {
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
      match: async (request: string | Asked, { cacheName, ignoreVary }: { cacheName?: string; ignoreVary?: boolean } = {}) => {
        for (const [name, store] of stores) {
          const hit = cacheName === undefined || cacheName === name ? find(store, request, ignoreVary) : undefined;
          if (hit) return hit;
        }
        return undefined;
      },
      open: async (name: string) => {
        const store = stores.get(name) ?? new Map<string, Reply>();
        stores.set(name, store);
        return {
          addAll: async (requests: Asked[]) => {
            const replies = await Promise.all(requests.map((request) => address.answer(request)));
            // All or nothing, as in a browser.
            if (replies.some((r) => !r.ok)) throw new TypeError('Request failed');
            requests.forEach((request, i) => store.set(request.url, replies[i]));
          },
          put: async (request: Asked, response: Reply) => void store.set(request.url, response),
        };
      },
    };
    const build = address.builds.get(slug);
    if (!build) throw new Error(`${slug} has no build`);
    vm.runInNewContext(readFileSync(join(build, 'sw.js'), 'utf8'), {
      self: {
        location: new URL('sw.js', home),
        addEventListener: (type: string, listener: Listener) => this.#on.set(type, listener),
        skipWaiting: async () => {},
        clients: { claim: async () => {} },
      },
      caches,
      Request,
      URL,
      setTimeout,
      fetch: (request: Asked) => address.answer(request),
    });
  }

  async start(): Promise<void> {
    await this.#fire('install');
    await this.#fire('activate');
  }

  /** Open a page of this game. Null means the worker left it to the browser. */
  open(page = ''): Promise<Reply | null> {
    return this.#ask(page, 'navigate');
  }

  /** What the page gets when it asks for a file, as it does for scripts. */
  file(name: string, mode = 'cors'): Promise<Reply | null> {
    return this.#ask(name, mode);
  }

  async #ask(file: string, mode: string): Promise<Reply | null> {
    return this.#fire('fetch', { url: new URL(file, this.#home).href, method: 'GET', mode });
  }

  async #fire(type: string, request?: Asked): Promise<Reply | null> {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Reply> | null = null;
    this.#on.get(type)?.({
      request,
      waitUntil: (promise: Promise<unknown>) => void waits.push(promise),
      respondWith: (promise: Promise<Reply>) => void (answer = promise),
    });
    const result = await answer;
    await Promise.all(waits);
    return result;
  }
}
