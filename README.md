# dandoku-kit

Code the [DanDoku](https://dandoku.com) puzzle games share. Each game keeps its
own copy of the files it uses, fixed to one version, so nothing changes in a
game until that game takes a newer one.

## What is here

| File | What it does |
|---|---|
| `build/service-worker.ts` | Writes `dist/sw.js` after a build, so that the game opens without a connection. |
| `build/stamp.ts` | The commit and time a game shows as its build. |
| `build/kit.ts` | Takes a version of the kit into a game, and checks the copy that is there. |
| `web/updates.ts`, `web/updates.css` | Start the worker, say when a new version is ready, and let a player ask for one. |
| `web/dom.ts` | Helpers for building pages by hand, and for writing times, dates and counts. |
| `web/wakelock.ts` | Keeps the screen on while a puzzle is open. |
| `web/backgrounds.ts` | The six background patterns, and the player's own photo. |
| `web/fireworks.ts` | Fireworks above a dojo, for a solved puzzle. |

Files in `build/` go into a game's `tools/kit/`, and files in `web/` into its
`src/kit/`. A game takes the ones it uses.

## Taking a version into a game

In the game's own folder:

```
node tools/kit/kit.ts take v3
```

This replaces the game's kit files, updates `kit.lock.json` and says which files
changed. Look in [CHANGES.md](CHANGES.md) for anything else to do, then build,
test and commit as usual. To start using another file, name it as well:
`take v3 web/dom.ts`.

Every build starts with `node tools/kit/kit.ts check`. It needs no connection,
and it stops the build if a kit file in the game is not as it was released.

### The first time

A game without the kit runs the same command from a checkout of this repo:

```
node ../dandoku-kit/build/kit.ts take v3 build/service-worker.ts build/stamp.ts
```

Then it needs three small edits.

`tools/build-sw.ts`, in full. The prefix is the one the game's saves use, and no
two games may share one:

```ts
import { writeServiceWorker } from './kit/service-worker.ts';

writeServiceWorker({ prefix: 'sv' });
```

`vite.config.ts`, for `__BUILD_COMMIT__` and `__BUILD_TIME__`:

```ts
import { defineConfig } from 'vite';
import { buildStamp } from './tools/kit/stamp.ts';

export default defineConfig({ base: './', define: buildStamp() });
```

`package.json`, with the check first:

```json
"build": "node tools/kit/kit.ts check && tsc --noEmit && vite build && node tools/build-sw.ts"
```

### The files for the browser

Most are imported from `src/kit/` as they are. Two need something from the game.

The notice of a new version needs its stylesheet, imported before the game's own
so that the game can change it, and the classes of its two buttons:

```ts
import './kit/updates.css';
import './style.css';
import { registerServiceWorker } from './kit/updates.ts';

registerServiceWorker({ later: 'btn', reload: 'btn primary' });
```

The backgrounds need the key the player's photo is kept under. It starts with
the game's prefix, because the games share one address and so one storage:

```ts
import { backgroundsWith } from '../kit/backgrounds.ts';

export { BACKGROUNDS } from '../kit/backgrounds.ts';
export const { customPhoto, forgetPhoto, keepPhoto, applyBackground } = backgroundsWith('sv:v1:background');
```

## Trying a game

One script for what all four games promise about a puzzle that is left, solved, or
open twice. In the game's own folder, after a build:

```
node ../dandoku-kit/tests/play.ts dist
```

It finds out by itself which game it is, uses one browser and takes under two minutes:

| Case | What has to hold |
|---|---|
| `untouched` | A puzzle opened and left without an entry is not kept. |
| `closed` | A page that is closed still puts its time down. |
| `finished` | The finished board can be looked at again until another puzzle is started. |
| `twice` | Played on in a second tab: the first takes it in and overwrites nothing. |
| `solved` | Solved in a second tab: no other tab offers it, brings it back or loses the result. |
| `full` | No room in the browser's storage: the entries stay on the board. |
| `hurried` | A second tap in the same place, right after a page has come up or a panel was closed with its own button, does nothing. Any other press answers at once, and so does the second of two taps beside a panel. |

`play.ts dist twice,full` tries only those two, and `SIZE=1366x650` uses another
window. The game's agent runs it once on the last commit, before saying it is done. If a
new promise is made for all four games, it gets a case here instead of a script in each.

## Changing the kit

Change it here, never in a game's copy.

1. Make the change, with a test for it.
2. Run `npm test`, then `npm run test:games`. The second builds every game with
   the changed kit and opens them all in a real browser. It needs Edge or Chrome
   and takes a minute or two.
3. Say in `CHANGES.md` what changed and what a game has to do for it, under a
   heading called "Next".
4. Push to `main`. To make a version of it, rename that heading to the next
   number, such as "v2". Once the same tests have passed on GitHub, the version
   gets its tag and games can take it.

A new version has to work in the games as they are. To change how a game calls
something, add the new way beside the old one, move the games over, and remove
the old way in a later version.

If one game needs something different, add an option that leaves the others as
they are. If the difference is bigger than what is shared, that game keeps a
file of its own, outside the kit folders.

A kit file:

- imports nothing from a game, and no packages
- has no storage keys: the game passes them in
- has no words for players that would not be the same in every game
- has nothing to do with making puzzles, because the puzzle behind a number must
  never change
