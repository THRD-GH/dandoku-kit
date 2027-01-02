# dandoku-kit

Code the [DanDoku](https://dandoku.com) puzzle games share. Each game keeps its
own copy of the files it uses, fixed to one version, so nothing changes in a
game until that game takes a newer one.

## What is here

| File | What it does |
|---|---|
| `build/service-worker.ts` | Writes `dist/sw.js` after a build, so that the game opens without a connection. |
| `build/stamp.ts` | The commit and time a game shows as its build. |
| `build/kit.ts` | Takes a version of the kit into a game. Checks the copy that is there, the grammar of the game's own sentences, and the colours that the stylesheets need. |
| `build/page.ts`, `web/page.ts` | The head of the page: its colours before anything is drawn, the card for a shared link, and what is said if the game does not start. Makes a game playable in a browser that stores nothing. |
| `web/taps.ts` | Taps, double taps and holds, with fingers, a mouse or the keyboard. A tap that changes the screen presses nothing on the new one. |
| `web/keys.ts` | The digit a key stands for, and whether Shift is held with it, which Windows hides on the number pad. |
| `web/panels.ts` | Panels over the page, a question before something that cannot be taken back, and short messages. Needs `web/dom.ts` and `web/taps.ts`. |
| `web/parts.css` | The looks of what all these files draw: buttons, tabs, panels, messages, Settings, the list of unfinished games and the choice by number. |
| `web/back.ts` | The Back button closes the panel on top, then leaves the puzzle, and only from the main page the game. Needs `web/panels.ts`. |
| `web/making.ts` | Has puzzles made in a worker, and stops when nobody waits for one any more. |
| `web/stored.ts` | Reads and writes what is stored, and backups. Says so when there is no room. |
| `web/days.ts` | The days on which a puzzle was solved, and the streak. Needs `web/stored.ts`. |
| `web/hint.ts` | Finds the cell the board settles with the least work, and the first step towards it. |
| `web/keep-clear.ts` | Finds a place for a panel beside the cells it speaks of. |
| `web/updates.ts`, `web/updates.css` | Start the worker, say when a new version is ready, and let a player ask for one. |
| `web/words.ts` | The grammar of a sentence with a number or a list in it: "1 game" and "3 games", "R1C4 and R2C7", "an 8". |
| `web/dom.ts` | Helpers for building pages by hand, and for writing times and dates. Needs `web/words.ts`. |
| `web/wakelock.ts` | Keeps the screen on while a puzzle is open, up to ten minutes after the last touch. |
| `web/backgrounds.ts` | The six background patterns, and the player's own photo. |
| `web/fireworks.ts` | Fireworks above a dojo, for a solved puzzle. |
| `web/icons.ts` | The drawings on the buttons, and the pen for a game's own. |
| `web/theme.ts` | Day, night and high contrast, and the button that goes from light to dark. Needs `web/dom.ts` and `web/icons.ts`. |
| `web/settings.ts` | What Settings are made of, and the rows that are the same in every game: background, backup, updates. Needs `web/dom.ts`, `web/panels.ts`, `web/stored.ts`, `web/updates.ts` and `web/words.ts`. |
| `web/holds.ts` | Keys that a player can set to want a hold, their letters on the keyboard, and the row for them in Settings. Needs `web/panels.ts`, `web/settings.ts` and `web/taps.ts`. |
| `web/unfinished.ts` | The list of unfinished games, and all that is said of them elsewhere. Needs `web/dom.ts`, `web/icons.ts`, `web/panels.ts` and `web/words.ts`. |
| `web/number-picker.ts` | A puzzle chosen by its number. Needs `web/dom.ts` and `web/panels.ts`. |
| `web/steps.ts` | Undo and redo, and what of them is stored, so that undo goes back to the start of a game after a break as well. |
| `web/rewind.ts` | The question before "Rewind to before a mistake". Needs `web/dom.ts`, `web/keep-clear.ts`, `web/panels.ts` and `web/words.ts`. |
| `web/footer.ts` | The foot of the main page: the way to the other games, and which build this is. Needs `web/dom.ts`. |
| `build/app-icons.ts` | Draws the icons for the home screen and the task bar. |

Files in `build/` go into a game's `tools/kit/`, and files in `web/` into its
`src/kit/`. A game takes the ones it uses.

Killer and Sudoku Variants use all but `web/steps.ts` and `web/rewind.ts`: they do the same in code
of their own, and store the same. Solduku counts no days in a row, has no backgrounds and no keys
that want a hold, needs no Shift for its digits, and finds the place for its panels in its own way.
Its steps are cards. Kakuro has its own hints, and no choice by number. Calcudoku has no choice by
number.

Solduku looks different on purpose, with round corners, soft shadows and themes of its own. Its
stylesheet changes more of `web/parts.css` than the others do, and that is not to be levelled.

## Taking a version into a game

In the game's own folder:

```
node tools/kit/kit.ts take v7
```

This replaces the game's kit files, updates `kit.lock.json` and says which files
changed. Look in [CHANGES.md](CHANGES.md) for anything else to do, then build,
test and commit as usual. To start using another file, name it as well:
`take v7 web/dom.ts`. A folder with a checkout of the kit works as well, to try a
version before it is on GitHub: `take ../dandoku-kit`.

Every build starts with `node tools/kit/kit.ts check`. It needs no connection,
and it stops the build if a kit file in the game is not as it was released, if a
sentence of the game makes its own grammar (see [Sentences](#sentences)), or if a
stylesheet of the kit needs a colour that the game does not set (see [Looks](#looks)).

### The first time

A game without the kit runs the same command from a checkout of this repo:

```
node ../dandoku-kit/build/kit.ts take v7 build/service-worker.ts build/stamp.ts build/page.ts
```

Then it needs a few small edits.

`tools/build-sw.ts`, in full. The prefix is the one the game's saves use, and no
two games may share one:

```ts
import { writeServiceWorker } from './kit/service-worker.ts';

writeServiceWorker({ prefix: 'sv' });
```

`vite.config.ts`, for `__BUILD_COMMIT__` and `__BUILD_TIME__` and for the head of the
page. `slug` is the game's folder on dandoku.com, and `app` what its backups say they
are from:

```ts
import { defineConfig } from 'vite';
import { page } from './tools/kit/page.ts';
import { buildStamp } from './tools/kit/stamp.ts';

export default defineConfig({
  base: './',
  define: buildStamp(),
  plugins: [page({ slug: 'sudoku', prefix: 'sv', app: 'sudoku-variants' })],
});
```

`index.html` needs a title, a description, a `theme-color`, and the theme a new player
gets: `<html lang="en" data-theme="day">`. What the browser draws itself, such as scrollbars,
goes with the theme: light if its name ends in `day`, as in `baize-day`, and dark in any other.
The setting of the PC makes no difference, and a `<meta name="color-scheme">` is not needed.

`package.json`, with the check first:

```json
"build": "node tools/kit/kit.ts check && tsc --noEmit && vite build && node tools/build-sw.ts"
```

### The files for the browser

They are imported from `src/kit/`. Some need something from the game.

The kit's two stylesheets come before the game's own, so that the game can change what they
say. The notice of a new version needs the classes of its two buttons as well:

```ts
import './kit/parts.css';
import './kit/updates.css';
import './style.css';
import { registerServiceWorker } from './kit/updates.ts';

registerServiceWorker({ later: 'btn', reload: 'btn primary' });
```

That offers a new version by itself. The last row of the section Game in Settings
has a button with which the player can ask for one:

```ts
import { askForUpdate } from '../kit/updates.ts';
import { toast } from '../kit/panels.ts';

const update = el('button', { class: 'btn', type: 'button' }, 'Check for updates');
update.addEventListener('click', () => void askForUpdate(update, toast));
```

The backgrounds need the key the player's photo is kept under. It starts with
the game's prefix, because the games share one address and so one storage:

```ts
import { backgroundsWith } from '../kit/backgrounds.ts';

export { BACKGROUNDS } from '../kit/backgrounds.ts';
export const { customPhoto, forgetPhoto, keepPhoto, applyBackground } = backgroundsWith('sv:v1:background');
```

The page has to know when the theme changes, so that it opens in the same colours the
next time, and whether the game has started. If it has not, the player is told:

```ts
import { showTheme, start } from './kit/page.ts';

showTheme(settings.theme, THEME_COLOUR[settings.theme]);
start(() => new App(root));
```

The picture for a shared link belongs to the site, which has to have it before the game
does: `https://dandoku.com/link-cards/sudoku.jpg`, 1200 by 630.

Puzzles need a way to be made, named, found and kept. Vite looks for the worker in the
game's own code, so that line has to stand there:

```ts
import { makingWith } from '../kit/making.ts';

export const { getPuzzle, prepare, callOff } = makingWith({
  start: () => new Worker(new URL('../worker/generate.worker.ts', import.meta.url), { type: 'module' }),
  name: formatPuzzleId,
  find: cachedPuzzle,
  keep: cachePuzzle,
  make: (id: PuzzleId) => generatePuzzle(id.variants, id.level, id.number),
});
```

The worker's file, apart from its imports:

```ts
answerWith((id: PuzzleId) => generatePuzzle(id.variants, id.level, id.number));
```

`getPuzzle` is for a player who is waiting, and gives null if it was called off with
`callOff()`. `prepare` is for the puzzle that comes next.

What a game keeps on the device goes through `read` and `write`. At the start it says how
a player is told that something is not being saved, and asks the browser not to clear
anything away:

```ts
import { askToKeep, whenNotStored } from './kit/stored.ts';

whenNotStored((words) => toast(words, 5000));
askToKeep();
```

Some players have told their browser to store nothing, and then it refuses every question
about its storage. For them the script in the head of the page puts something in the place
of `localStorage` that lasts as long as the page. The game needs to do nothing for it, and
`write` tells the player.

`saveFile` hands the player a backup. `openBackup` takes one in. It checks which game the
file is from, by the same `app` as in `vite.config.ts`, and the game's own `importBackup`
checks the rest. Whatever goes wrong, the error has a sentence for the player:

```ts
import { openBackup, saveFile } from '../kit/stored.ts';

saveFile('sudoku-variants-backup.json', exportBackup());

openBackup(file, 'sudoku-variants', 'Sudoku Variants', importBackup).then(
  ({ saves }) => toast(`Restored ${many(saves, 'game')}.`),
  (error: Error) => toast(error.message, 5000),
);
```

The streak needs its key, and the times the history knows of. `loadDays()` belongs in
the backup:

```ts
export const { loadDays, rememberDay, streak, replaceDays, addDays } = daysWith('sv:v1:days', () =>
  Object.values(loadHistory()).flatMap(({ finished, bestAt }) => (finished && bestAt ? [bestAt] : [])),
);
```

A hint needs the board and its shape. Rules of the game's own stand between the tools of
the kit, where a player would come to think of them:

```ts
const hint = findHint(board, geometry, { tools: [cages, 'locked', innies, 'naked 2', 'hidden 2'] });
```

`geometry` has the groups of the board, which cells see each other, and the number of
digits if there are fewer than nine: `digits: 5`.

`hint.first` can always be seen on the board as it is, and is the one to explain. With
`hint.steps` at 1 it is the whole reason. Without a hint the board needs more than these
techniques, and the game has to say that and give the answer.

A panel that names cells, as a hint does, is kept off them for as long as it is open. It
needs to know the cells, the board and where the buttons are. Call `letGo()` once the
panel has closed:

```ts
const letGo = keepClear(panel.parentElement as HTMLElement, panel, { board, buttons, spots, widest: 480 });
```

Taps are for everything that is pressed in a hurry, held or tapped twice. For a control
with several parts the last argument says which one an element belongs to:

```ts
import { bindTap, screenChanged } from '../kit/taps.ts';

const digitOf = (node: Element) => Number(node.closest<HTMLElement>('[data-digit]')?.dataset.digit ?? -1);
bindTap(pad, { onTap: (digit) => this.enter(digit), onLong: (digit) => this.mark(digit) }, digitOf);
```

Add `quick: true` to what is typed on in a hurry, such as the digits. Nothing scrolls from
there, so a finger may slide as it lifts, and a tap counts as soon as the other thumb comes
down: a digit goes into the cell that was picked when it was typed. Leave it out for
anything in a list, and for enough of a page that has to scroll in a low window.

Other buttons need nothing. The browser takes a finger that slides 8 px for a scroll and
drops the press, even where there is nothing to scroll. There `web/taps.ts` gives it back,
to every `<button>` and `role="switch"` that listens for a click, and to `bindTap` without
`quick`. If the finger has gone a way in which the page or a list can scroll, it is a scroll.

Some keys take work away or are counted, and a player can set them to want a hold, so that a
stray tap does nothing. The game says what such a key is called, which setting it goes by and
what it does. The same lines serve for its button and for its letter on the keyboard, where
Shift takes the place of the hold:

```ts
import { holdKey, holdLetter, type HoldKey } from '../kit/holds.ts';

const check: HoldKey = { name: 'Check', needsHold: () => settings.checkNeedsHold, act: () => this.check() };
holdKey(checkButton, check);

if (event.key === 'c') holdLetter(event, check);
```

The row in Settings takes the game's own names for them:

```ts
holdRow(settings, [['clearNeedsHold', 'Clear'], ['checkNeedsHold', 'Check']], () => saveSettings(settings)),
```

A switch counts at once, in the puzzle that is open as well. While a key is being held it has
the class `holding`, which `web/parts.css` makes a gold light of, and loses it as the hold goes
off, with the finger still down. Digits and anything else that is held get the same light from
`bindTap`, with `light: true`. A key that is pressed needs another colour in the game, or a
player cannot see the hold go off.

Keys are the game's own, apart from the digits:

```ts
import { digitKey } from '../kit/keys.ts';

const pressed = digitKey(event);
if (pressed?.shift) this.answer(pressed.digit);
else if (pressed) this.mark(pressed.digit);
```

Take Shift from there and not from the event. With Num Lock on, Windows turns Shift and a
digit on the number pad into an arrow, and says that Shift is up.

Call `screenChanged()` at the end of what brings up another page, so that a second tap in
the same place presses nothing on it. Not when the same page is only drawn again.

A panel is built by a function that is given the way to close it:

```ts
import { onOverlayClose, openOverlay, overlaysOpen, toast } from '../kit/panels.ts';

openOverlay(
  (close) => {
    const again = el('button', { class: 'btn primary' }, 'Next puzzle');
    again.addEventListener('click', () => {
      close();
      this.next();
    });
    return el('div', { class: 'panel' }, el('h2', {}, 'Solved'), again);
  },
  { readFirst: true, onClosed: () => fireworks.stop() },
);
```

`readFirst: true` is for a panel nobody has asked for: it cannot be closed unread by a tap
beside it. If it comes up in the middle of play, when the next tap is already on its way to
the board, `readFirst: 'all'` makes its buttons wait for the same 0.4 seconds.
`dismissable: false` is for a panel that needs an answer. While `overlaysOpen()` is above 0
the game leaves every key alone.

Back needs to know how many pages the player is away from the main page, and how to leave
one. Call the function it returns whenever another page has come up:

```ts
import { backWith } from './kit/back.ts';

private settleBack = backWith({
  pages: () => (this.onMenu ? 0 : 1),
  leave: () => this.goMenu(),
});
```

If a panel makes way for a page or for another panel, close the one and open the other in
the same callback. Then Back has one thing to undo and not two.

A puzzle or a panel that comes up by itself when the game opens counts from the first touch
on. Until then Back leaves the game: browsers pass over what a page adds before that.

The screen stays on while a puzzle is open and its clock is running, if the player wants
that. Say so whenever either of them changes:

```ts
keepScreenAwake(settings.keepAwake && running);
```

The fireworks stand on the panel that says the puzzle is solved, and end by themselves.
Call what they return if the panel is closed before that:

```ts
const stopFireworks = fireworks({ above: panel });
```

### Undo

A game gives its board to `Steps`, which can be the game itself if it has `values` and `marks`.
Whatever a press does to the board is one step, and one that changes nothing is none:

```ts
import { Steps } from '../kit/steps.ts';

this.steps = new Steps(this, 9, saved);   // digits up to 9; saved.past and saved.future, if there are any

tapDigit(cell: number, digit: number): void {
  this.steps.take(() => {
    this.values[cell] = digit;
    this.marks[cell] = 0;
  });
}

undo(): boolean {
  const cells = this.steps.undo();        // the cells that are different now, or null
  cells?.forEach((cell) => this.flagged.delete(cell));
  return cells !== null;
}
```

`steps.stored` goes into the saved game with the board. Without it undo ends at the last break.
A board that is empty again is still a game, as long as there is something to redo. For a restart
take new `Steps`: undo does not go back behind it.

When Check has found something wrong, the game offers the way back to before the mistake, and so
does the menu of a puzzle:

```ts
import { offerRewind } from '../kit/rewind.ts';

offerRewind(many(wrong, 'wrong entry', 'wrong entries'), this.steps.sinceWrong(solution), () => {
  // as many times undo, then draw the board and store it
});
```

After Check the wrong cells are marked, and a panel in the middle of the window may hide them. Say
where they are in a fourth argument, the one that `keepClear` takes, and it opens like a hint.

### Sentences

The grammar of a sentence with a number or a list in it is made in one place:

```ts
import { aNumber, list, many, word } from '../kit/words.ts';

many(left, 'cell');                     // 1 cell, 3 cells
many(wrong, 'entry is', 'entries are'); // 1 entry is, 3 entries are
word(hints, 'hint');                    // the word alone, if the number stands somewhere else
list(cells.map(cellName));              // R1C4, R1C7 and R2C7
list(digits, 'or');                     // 4 or 8
aNumber(digit);                         // a 7, an 8
```

It needs no page, so the rules of a game can use it as well. Once a game does, the check at the
start of every build looks for sentences that do the same by hand, and names their file and line:
`${n === 1 ? '' : 's'}`, `${n} games`, `names.join(' and ')`, `a ${digit}`.

What is said of something that all games have stands with it in the kit. Everything about
unfinished games is in `web/unfinished.ts`, for example.

### Parts of a page

These return an element, and the game puts it on a page or into a panel of its own. Their
looks are in `web/parts.css`, and the comment at the top of each file says by which class names.

The button for the theme goes on the bar. Settings can change the theme as well, so the
game has one place where that is done:

```ts
import { paintThemeToggles, themeToggle } from './kit/theme.ts';

bar.append(themeToggle(() => this.settings, (theme) => this.setTheme(theme)));

setTheme(theme: Theme): void {
  this.settings.theme = theme;
  if (theme !== 'day') this.settings.darkTheme = theme;
  saveSettings(this.settings);
  showTheme(theme, THEME_COLOUR[theme]);
  paintThemeToggles(this.settings);
}
```

Settings are put together from rows. `backgrounds` is the game's own file with what
`backgroundsWith` returned, and `importBackup` says how much of what it has taken in:
`{ history: 12, saves: 3, damaged: 0 }`.

```ts
import { backgroundRow, choice, dataRow, sections, settingRow, switchRow, updateRow } from '../kit/settings.ts';
import { THEMES } from '../kit/theme.ts';
import * as backgrounds from './backgrounds.ts';

sections({
  Game: [
    switchRow('Flag mistakes as you go', 'Marks a wrong entry at once.', () => settings.instantCheck, flipInstantCheck),
    dataRow({ app: 'calcudoku', name: 'Calcudoku', make: exportBackup, restore: importBackup, restored: () => app.reload() }),
    updateRow(),
  ],
  Display: [
    settingRow('Theme', null, choice(THEMES, () => settings.theme, (theme) => app.setTheme(theme))),
    backgroundRow(settings, backgrounds, () => app.applyBackground()),
  ],
});
```

`choice` is for buttons of which one is on, and `buttons` for any number of them. Each can have
a small `picture` before its words, and one that is not to be had yet is `disabled`. What comes
back is the row itself, so a game can give it a class of its own.

After a backup has come in the player reads "Restored 12 puzzles and 3 unfinished games." A game
that calls a puzzle something else says so with `puzzle: 'deal'`. If the numbers do not say
enough, `importBackup` returns `said` as well, which is then read instead.

The list of unfinished games asks the game for them again whenever one has been thrown
away. The question before that is the game's, because only the game knows what is lost:

```ts
unfinishedGames(
  () =>
    allSaves().map((saved) => ({
      name: formatPuzzleId(saved.id),
      what: `${BELTS[saved.id.level]} · ${saved.id.size}×${saved.id.size}`,
      savedAt: saved.savedAt,
      elapsedMs: saved.elapsedMs,
      question: discardWords(saved.id),
      resume: () => {
        close();
        app.playPuzzle(saved.id);
      },
      discard: () => discardGame(saved.id),
    })),
  (left) => {
    app.refreshMenu();
    if (left === 0) close();
  },
);
```

On Stats the same list can show something else than the time: without `elapsedMs` the last
place has only what is in `done`, such as "2 hints". `throwAllAway(games, gone)` is the button for
below it, with its question.

The button that leads to the list says `resumeWords(names)`, which is "Resume K2-104" or
"3 unfinished games". If the oldest games had to make room for a new one, `sayRemoved(names, 40)`
tells the player.

A game that draws its questions its own way hands over the function that does it. It gets what
`confirmDialog` gets: the question, what a yes does, and the words on that button. For the list
it comes after the function above, and for `dataRow` it is `ask`.

For the choice by number, `free` are the numbers still to be played. One that is under way
is not among them, but can be typed in:

```ts
numberPicker({
  size: 250,
  free: unplayedNumbers(history, level),
  underWay: (number) => hasSave({ level, number }),
  name: (number) => formatPuzzleId({ level, number }),
  play: (number) => {
    close();
    app.playPuzzle({ level, number });
  },
});
```

An icon of the game's own is drawn with the same pen, on a grid of 16:

```ts
import { icon, line } from '../kit/icons.ts';

export const plusIcon = (size?: number) => icon(size, line('M8 3v10M3 8h10'));
```

The app icons are drawn by `tools/make-icons.ts`, which is run by hand when the drawing
changes. It writes the four pictures that `index.html` and `manifest.webmanifest` name:

```ts
import { FIGURES, writeAppIcons } from './kit/app-icons.ts';

writeAppIcons({
  background: [250, 246, 236, 255],
  draw(canvas, side, margin) {
    const grid = side - margin * 2;
    canvas.frame(margin, margin, grid, side * 0.03, INK);
    canvas.strokes(FIGURES[7], margin + grid * 0.3, margin + grid * 0.2, grid * 0.4, grid * 0.6, side * 0.05, INK);
  },
});
```

An icon that is good at 512 can be unreadable at 48, which is what a task bar shows.
`appIcon(artwork, 48)` gives that one to look at.

The last thing on the main page is a link to the home page with the other games, and below it the
build line:

```ts
import { footer } from '../kit/footer.ts';

page.append(footer());
```

Where the page has two columns it stands at the foot of one of them. With a picture behind the
page it needs a ground of its own, as everything else that is to be read. A game with a ring of
its own around whatever has the keyboard names `a:focus-visible` there as well.

### Looks

`web/parts.css` has the looks of everything that these files draw, and of what a game builds its
own panels from: `.btn`, `.tabs`, `.panel` with its `.panel-footer`, `.actions`, `.setting` and
`.statrow`. A new game sets its colours and letters, and has them all. Which ones it needs is at
the top of the file, and a build stops if one is missing.

What is to be different in a game stands in its own stylesheet, in one of three places:

```css
/* In no layer: so everywhere, whatever the kit says for one place. */
.panel {
  border-radius: 14px;
}

/* In the kit's layer: for the plain button. Those in tabs and lists keep their own size. */
@layer kit {
  .btn {
    padding: 8px;
  }
}

/* In the layer below it: plain elements. In no layer they would win over every button of the kit. */
@layer base {
  button {
    font: inherit;
  }

  button:focus-visible {
    outline: 3px solid var(--accent);
  }
}
```

The board, the keys, the bar over them, the main page down to its foot and the picture behind it
all are the game's own.

Cascade layers need Safari 15.4, Chrome 99 or Firefox 97. On an iPhone the scripts ask for the
same version already, with `.at()`.

## Trying a game

One script for what all the games promise about a puzzle that is left, solved, or
open twice. In the game's own folder, after a build:

```
node ../dandoku-kit/tests/play.ts dist
```

It finds out by itself which game it is, uses one browser and takes about three minutes:

| Case | What has to hold |
|---|---|
| `untouched` | A puzzle opened and left without an entry is not kept. |
| `readable` | No word on a button is cut off, on any page or panel. In Windows' contrast mode the board keeps its colours. |
| `keys` | Shift and a digit gives the answer, from the number pad as well. |
| `closed` | A page that is closed still puts its time down. |
| `finished` | The finished board can be looked at again until another puzzle is started. |
| `twice` | Played on in a second tab: the first takes it in and overwrites nothing. |
| `solved` | Solved in a second tab: no other tab offers it, brings it back or loses the result. |
| `full` | No room in the browser's storage: the entries stay on the board. |
| `blocked` | A browser that stores nothing: the game can be played all the same, and says that it is not being saved. |
| `update` | The button in Settings says whether there is a new version, and brings it without losing the puzzle. |
| `hurried` | A second tap in the same place, right after a page has come up or a panel was closed with its own button, does nothing. Any other press answers at once, and so does the second of two taps beside a panel. |
| `typed` | Fast play loses nothing: a finger may slide as it lifts, and the next one come down before that. A swipe across the keys does nothing. |
| `slides` | A finger may slide on every other button in a puzzle too, and on the one that closes the panel it has opened. |
| `back` | Back closes the panel on top, then leads from the puzzle to the main page, and only from there out of the game. The link at the foot of that page leads to the other games, and Back from there to the game. |
| `opens` | The page opens in the colours it had last. If the game does not start it says so, and the copy of the games it saves can be brought back. |

`play.ts dist twice,full` tries only those two, and `SIZE=1366x650` uses another
window. The letters on GitHub's machines are wider than those of Windows or a phone, and
what fits here can be cut off there: `LETTERS=wide` shows it before the push. The game's
agent runs it once on the last commit, before saying it is done. If a
new promise is made for all the games, it gets a case here instead of a script in each.

For a change that nobody should notice, such as another way of taking a tap, there is a
second script. It presses every button of the game in two builds of it, on every page and
in every panel it finds, and says where they differ. Keep a copy of `dist` before you
change anything:

```
node ../dandoku-kit/tests/compare.ts <dist before> dist
```

That is with a finger, and `SIZE=1366x650` is with the mouse, about three minutes each. With
`PICTURES=<folder>` it keeps both pictures wherever the look differs. A few coloured points on
their own, 8 wide at most, come from the browser and not from the game.

A change to the styles needs a third as well. It lays every page and panel out with the styles
of either build, in 25 windows from a folded phone to a large screen and in every theme, also
while things are pressed, pointed at or switched off, and names each element that comes out
different. At the end it names the changed rules that no page has used. A shadow that falls on
the next button is no change to either of them: that is only in the pictures.

```
node ../dandoku-kit/tests/styles.ts <dist before> dist
```

Finding the pages takes two or three minutes and the rest about one. With `PAGES=<folder>` it
keeps them for the next time.

These scripts want the machine to themselves: with another test running, a slow page can pass
for a fault.

On GitHub, [game.yml](.github/workflows/game.yml) does the same as `play.ts` after every push to a
game, in three sizes of window side by side, together with the game's own tests. It is one
job, because GitHub counts every job as full minutes. The few lines a game needs for it are
at the top of that file. All the games use the one on `main` here, so a change to it is best
tried first on a branch of the kit, with `workflow_dispatch`.

## Changing the kit

Change it here, never in a game's copy.

1. Make the change, with a test for it. For what only a browser can try, such as fingers
   and the Back button, `tests/small-page.ts` opens a page with nothing on it but the kit.
2. Run `npm test`, then `npm run test:games`. Both need Chrome, and never use a profile that
   is there already. To try something in Edge, set `BROWSER` to its path. The first takes
   less than a minute. The second builds every game with the changed kit, opens them all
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

- imports nothing from a game, and no packages. Another kit file is allowed if the
  table above says so
- has no storage keys: the game passes them in
- has no words for players that would not be the same in every game
- has its looks in `web/parts.css`, if it draws anything. `npm test` finds a class without one
- has nothing to do with making puzzles, because the puzzle behind a number must
  never change
