/**
 * New versions: the worker that fetches them, the notice that says one is
 * ready, and a way for a player to ask.
 *
 * The notice is styled by updates.css, which goes before the game's own styles.
 */

/** A weak signal can leave a request waiting for minutes. This long is no answer. */
const PATIENCE = 10_000;

function inTime<T>(answer: Promise<T>, otherwise: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(resolve, PATIENCE, otherwise);
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

// ------------------------------------------------------ the worker and its notice

export interface NoticeOptions {
  /** Classes for the two buttons, so that they look like the game's own. */
  later?: string;
  reload?: string;
}

/** How long the notice takes no taps. It comes up by itself, maybe under a finger on its way to a key. */
const TAP_GUARD = 600;

/** The player said Later. The new version opens next time in any case, so once is enough. */
let turnedDown = false;
/** The player has asked for the new version, and the page is about to go. */
let restarting = false;

/**
 * Start the worker that keeps the game on the device, and offer a reload when
 * it has brought a new version. In a built game only: there is no worker while
 * developing.
 */
export function registerServiceWorker(options: NoticeOptions = {}): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;

  const start = (): void => {
    const base = import.meta.env.BASE_URL;
    navigator.serviceWorker.addEventListener('controllerchange', () => void offerReload(options));
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).then(
      (registration) => {
        // An installed game can stay open for days, so look again when the player returns.
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) registration.update().catch(() => {});
        });
      },
      () => {
        // Without a worker the game plays on, but only with a connection.
      },
    );
  };

  // A game may do other work first, such as taking in saves from a link, and by
  // then the page has loaded.
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

async function offerReload({ later = '', reload = '' }: NoticeOptions): Promise<void> {
  // A new worker does not mean an old page. Opening a game gets the page from the
  // site, so after a deploy it is the new version already, and the worker follows.
  // And on a first visit any worker is new.
  if (!(await isBehind())) return;
  if (turnedDown || restarting || document.querySelector('.update-notice')) return;

  const notice = document.createElement('div');
  notice.className = 'update-notice';
  notice.setAttribute('role', 'status');
  const words = document.createElement('span');
  words.textContent = 'A new version is ready.';
  const since = performance.now();
  const button = (label: string, className: string, act: () => void): HTMLButtonElement => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = className;
    node.textContent = label;
    node.addEventListener('click', () => {
      if (performance.now() - since > TAP_GUARD) act();
    });
    return node;
  };
  notice.append(
    words,
    button('Later', later, () => {
      turnedDown = true;
      notice.remove();
    }),
    button('Reload', reload, () => location.reload()),
  );
  document.body.append(notice);
}

// --------------------------------------------------------------- asking for one

/** The game's worker, if it has one. A browser that has been told to store nothing refuses even the question. */
const itsWorker = async (): Promise<ServiceWorkerRegistration | undefined> =>
  navigator.serviceWorker?.getRegistration().catch(() => undefined);

/**
 * What asking came to: a new version is on its way or here, this is the latest,
 * the site did not answer, or there is no worker and so nothing to update.
 */
export type UpdateCheck = 'updating' | 'current' | 'offline' | 'none';

/**
 * Is the page the latest version?
 *
 * Asking the worker is not enough. It fetches a new version by itself whenever
 * the player returns, and then says there is nothing newer, while the page is
 * still the one that was opened. So the page is compared with what the site
 * serves. The worker is asked first all the same, so that it has the new files
 * by the time the page is loaded again.
 */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const registration = await itsWorker();
  if (!registration) return 'none';

  const worker = await updateFrom(registration);
  if (worker === 'offline') return 'offline';

  const behind = await isBehind();
  // No answer from the site now, but the worker did find something.
  if (behind === null) return worker === 'updating' ? 'updating' : 'offline';
  return behind ? 'updating' : 'current';
}

/** What the worker finds when it is told to look. */
export async function updateFrom(registration: ServiceWorkerRegistration | undefined): Promise<UpdateCheck> {
  if (!registration) return 'none';

  // A new worker shows up as this event, or as one that is installing or waiting
  // by the time update() is done, depending on how fast it is.
  let found = false;
  const note = (): void => {
    found = true;
  };
  registration.addEventListener('updatefound', note);
  try {
    // It fails when the site cannot be reached.
    const answered = await inTime(registration.update().then(() => true), false);
    if (!answered) return 'offline';
  } catch {
    return 'offline';
  } finally {
    registration.removeEventListener('updatefound', note);
  }
  return found || registration.installing || registration.waiting ? 'updating' : 'current';
}

/**
 * Run `then`, which loads the page again, once the new worker has taken over.
 * Any earlier, and the old one could open the old version. If it never does, a
 * reload after a while costs nothing.
 */
export async function whenUpdateLands(then: () => void, waitMs = 12_000): Promise<void> {
  restarting = true;
  const registration = await itsWorker();
  // Nothing on its way: the worker is new already, and only the page is behind.
  if (!registration || !(registration.installing || registration.waiting)) {
    then();
    return;
  }
  let done = false;
  const go = (): void => {
    if (!done) then();
    done = true;
  };
  navigator.serviceWorker.addEventListener('controllerchange', go, { once: true });
  setTimeout(go, waitMs);
}

const ANSWERS: Record<UpdateCheck, string> = {
  updating: 'A new version is here. The app will restart.',
  current: 'This is the latest version.',
  offline: 'No answer from the site. Try again when you are online.',
  none: 'This browser keeps no copy of the game, so a reload always has the latest version.',
};

/**
 * What the button "Check for updates" in Settings does: ask, say what came of
 * it, and start again in the new version if there is one. A puzzle in progress
 * is safe, because every game stores it as its page goes. `say` shows a short
 * message, as `toast` in panels.ts does.
 */
export async function askForUpdate(button: HTMLButtonElement, say: (words: string) => void): Promise<void> {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Checking…';
  const found = await checkForUpdate();
  button.textContent = label;
  say(ANSWERS[found]);
  if (found !== 'updating') {
    button.disabled = false;
    return;
  }
  // The new version can be here at once, and the words have to be read first.
  const wasRead = new Promise((resolve) => setTimeout(resolve, 1500));
  void whenUpdateLands(() => void wasRead.then(() => location.reload()));
}

// -------------------------------------------------------- which version a page is

/**
 * The files a page is built from. Each has a hash of its contents in its name,
 * so a page of another version names at least one that this page does not.
 */
function filesIn(html: string): Set<string> {
  return new Set([...html.matchAll(/assets\/([A-Za-z0-9._-]+)/g)].map((match) => match[1]));
}

/** True if `served` is another version than `running`, which can have loaded more files since it was opened. */
export function differs(served: string, running: string): boolean {
  const here = filesIn(running);
  return [...filesIn(served)].some((name) => !here.has(name));
}

/** Is the site's version another than the one on the screen? Null if the site does not answer. */
async function isBehind(): Promise<boolean | null> {
  try {
    // "no-store" gets it past the browser's own cache, and an address the worker
    // has never seen gets it past the worker's.
    const page = fetch(`${import.meta.env.BASE_URL}index.html?fresh=${Date.now()}`, { cache: 'no-store' });
    const served = await inTime(page.then((response) => (response.ok ? response.text() : null)), null);
    return served === null ? null : differs(served, document.head.innerHTML);
  } catch {
    return null;
  }
}
