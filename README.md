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

Files in `build/` go into a game's `tools/kit/`. Code for the browser will live
in `web/` here and go into `src/kit/`.

## Taking a version into a game

In the game's own folder:

```
node tools/kit/kit.ts take v2
```

This replaces the game's kit files, updates `kit.lock.json` and says which files
changed. Look in [CHANGES.md](CHANGES.md) for anything else to do, then build,
test and commit as usual. To start using another file, name it as well:
`take v2 web/dom.ts`.

Every build starts with `node tools/kit/kit.ts check`. It needs no connection,
and it stops the build if a kit file in the game is not as it was released.

### The first time

A game without the kit runs the same command from a checkout of this repo:

```
node ../dandoku-kit/build/kit.ts take v1 build/service-worker.ts build/stamp.ts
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

## Changing the kit

Change it here, never in a game's copy.

1. Make the change, with a test for it.
2. Run `npm test`, then `npm run test:games`. The second builds every game with
   the changed kit and opens them all in a real browser. It needs Edge or Chrome
   and takes about a minute.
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
- has no storage keys and no words for players: the game passes them in
- has nothing to do with making puzzles, because the puzzle behind a number must
  never change
