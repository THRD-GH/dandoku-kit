# Changes

Newest first. A numbered heading is a version: once the tests have passed on
`main`, GitHub gives it a tag and games can take it.

## v17

The foot of the main page is the same in every game: a link to the home page with the other games,
and below it the build line. Somebody who came by a shared link, or from the home screen of a
phone, had no way to the other games and did not know that there are any.

- `web/footer.ts` is new, and `web/parts.css` has its looks.
- `web/taps.ts`: a finger may slide on a link as it may on a button.

`tests/play.ts`: the case `back` presses the link, and Back has to lead to the game again.

What a game has to do: put `footer()` at the end of its main page in place of its own build line,
and take its own rules for that line out of its stylesheet.

## v16

Undo goes back to the start of a game, after a break and after a new version as well. Killer,
Variants and Solduku store their steps with the game. Calcudoku and Kakuro forgot them with the
page, and kept 500 at most.

- `web/steps.ts` is new: undo and redo for a board of digits and pencil marks. Whatever a press
  does to the board is one step, and only the cells it changed are kept. They are stored as Killer
  and Variants store theirs, each of them with code of its own so far. It also counts the steps
  back to before a mistake.
- `web/rewind.ts` is new: the question before "Rewind to before a mistake". Killer and Variants ask
  the same. This one also says how many moves it goes back, and can keep off the wrong cells.

`tests/play.ts`: the case `closed` opens the game again, and Undo has to take everything back. It
fails in a game that does not store its steps.

What a game has to do: nothing. One that takes `web/steps.ts` puts `stored` into its saved games,
and lets a game without any steps in it be opened as before.

## v15

The dojo of the fireworks stands in the middle of the panel it is given, and is never wider than
that. Until now it was drawn in the middle of the window. In a low, wide window the panel after a
win stands beside the board, and the dojo hung in the air next to it.

`tests/play.ts`: the case `finished` looks at that panel too. Where the keys stand beside the
board, it may not cover any of the board, and the dojo has to stand on it.

What a game has to do: nothing. Two games left the building out there, with `dojo:`, and no longer
need to.

## v14

It has no tag of its own, because v15 came out in the same push.

The looks of what the kit draws are in one place as well, the new `web/parts.css`: buttons, tabs,
panels, messages, Settings, the list of unfinished games and the choice by number. Every game had
a copy of them in its own stylesheet, and a new one had to write them before it could show a
panel.

It comes before the game's own stylesheet, and that one wins. The README has the three places
where a game can say what is to be different, under "Looks".

- A long message uses the width of the window. In three games it had half of it at most.
- The light of a hold is the same everywhere: gold over the key's own colour, with its letters in
  the colour of the text. In Variants, Undo and Redo had no light.
- A panel that takes the keyboard has no ring around it, only its buttons do. In Variants the
  browser drew one.
- Every build: it stops if a stylesheet of the kit needs a colour or a font that the game sets
  nowhere. The browser says nothing about that, and the line or the button has no colour.

`tests/styles.ts` is new: it holds the styles of two builds of a game against each other, for a
change that nobody should see. `tests/compare.ts` has the pictures, and both are needed.

`tests/play.ts`: on a busy computer the case `slides` could take the light of a hold for an
answer, or a press for a hold.

What a game has to do: take `web/parts.css`, import it before `./kit/updates.css`, and take out of
its own stylesheet what is said there. What is different stays, in the place that fits. Rules for
plain elements such as `button {}`, `p {}` and `button:focus-visible {}` go into `@layer base`, or
they win over the kit's.

## v13

Keys that a player can set to want a hold, so that a stray tap does nothing, are made in one
place, the new `web/holds.ts`. Four games had each written their own. They said it in different
words, two of them had no light while a hold was under way, and in one a switch turned in
Settings did nothing until the next puzzle.

- `holdKey` makes such a key of a button. It asks for the setting at every press. A tap on a key
  that wants a hold gets "Hold Check to use it.", and the title of the button is "Check (hold)".
- `holdLetter` is the same key on the keyboard, where Shift takes the place of the hold.
- `holdRow` is the row "Needs a hold" in Settings.

`web/taps.ts`: with `light`, what the finger is on has the class `holding` while its hold is
under way.

`tests/play.ts`: the new case `holds` turns these switches with a puzzle open behind Settings,
and tries every key by a tap and by a hold.

What a game has to do: nothing if it has no such keys. The others take `web/holds.ts`, and what
they had of their own for this can go. The stylesheet needs a colour for `.holding` that
`:active` does not have, because the light goes out while the finger is still down.

## v12

`build/page.ts`: what the browser draws itself goes with the theme of the game: scrollbars, the
ring around a button that has the keyboard, the arrows in the field for a puzzle's number. Until now
the setting of the PC decided, so that on a light PC a white scrollbar stood beside a game at night,
and on a dark PC a black one by day. A theme whose name ends in `day` is a light one, any other is
dark.

Every build: the check for sentences that make their own grammar also sees them with a word
like `first-time` before the thing that is counted.

What a game has to do: take `<meta name="color-scheme" content="light dark" />` out of its
`index.html`, if it is there. It says that the page follows the PC.

## v11

The grammar of a sentence with a number or a list in it is made in one place, the new
`web/words.ts`: `many`, `word`, `list` and `aNumber`. Until now every game chose between one and
many by hand, about 80 times in all, and some of it was wrong: "all 1 unfinished games", "needs
a 8". What is said of a part that all games have is in the kit now too:

- `web/unfinished.ts`: `resumeWords` for the button that leads to the list, `throwAllAway` for the
  one on Stats that throws all of them away, and `sayRemoved` for when the oldest had to make room.
- `web/settings.ts`: after a backup has come in, "1 damaged game was left out". A game that calls a
  puzzle something else says so with `puzzle`.
- `build/kit.ts`: in a game that uses `web/words.ts`, the check at the start of every build looks for
  sentences that do the same by hand, and stops with their file and line.

And options, so that the four games can use what came with v10 as well. Each of them had
something that those files had no room for:

- `web/settings.ts`: a button can have a small picture before its words, and it can be
  `disabled`. The line under a name can be a node of the game's own, whose words change. After
  a backup has come in the game can say something else than the numbers, with `said`.
- `web/unfinished.ts`: the time can be left out, for Stats.
- `web/number-picker.ts`: `allPlayed` is what is said when nothing is left, for a game where a
  played puzzle is not put back in Stats.
- The list and the row for backups take a function that asks their question, for a game that
  draws its questions its own way.

What "Check for updates" answers stays for 5 seconds, and so does what a backup has brought.
Some of it is too long for the 2.2 of other messages.

What a game has to do: take `web/words.ts` as well, because other files need it. Then use it for
its own sentences, and what `web/unfinished.ts` has for those about unfinished games. `many` is
still in `web/dom.ts` as well, for games that take it from there.

## v10

For a fifth game, Calcudoku. Its boards are 4 by 4 to 7 by 7, and it should not have to bring
a fifth copy of what the other four have each written for themselves.

`web/hint.ts` works with fewer than nine digits. The shape of the board says how many there
are, with `digits`. A game that says nothing has nine, and gets the same hints as before.

Six new files:

- `web/icons.ts`: the drawings on the buttons, and the pen for a game's own.
- `web/theme.ts`: the button that goes from light to dark and back.
- `web/settings.ts`: rows of buttons and switches in two sections, and the rows that are the
  same in every game: the background, a backup, and asking for a new version.
- `web/unfinished.ts`: the list of unfinished games, for a panel or for Stats.
- `web/number-picker.ts`: a puzzle chosen by its number.
- `build/app-icons.ts`: draws the icons for the home screen and the task bar.

They bring no styles. The comment at the top of each says which class names it uses, and
those are the ones that Killer, Sudoku Variants and Solduku have now.

What a game has to do: nothing. The four games are as they were, and can go on with v9 until
they next change. One that wants to use a new file names it once:
`node tools/kit/kit.ts take v10 web/icons.ts web/theme.ts`.

Beside the files:

- `tests/play.ts` and `tests/compare.ts` know Calcudoku, and work on boards from 4 by 4 up.

## v9

Every other button lost a press as well if the finger slid 8 px on it: Hint, Check, Pause,
New, the menus and the buttons in panels. The browser takes such a finger for a scroll, even
on a page that has nothing to scroll, and then sends no click.

`web/taps.ts` now gives the press back wherever nothing can scroll the way the finger went.
That holds for every `<button>` and `role="switch"` that listens for a click, on all pages and
in all panels, and for `bindTap` without `quick`. Where the page or a list can scroll that way
it still does, and nothing is pressed, also if the finger has gone sideways as well. Two more
things come with it:

- A button answers although another finger is down. The browser sends no click for either.
- A hold goes off although the finger has slid a little, if it is still on the button.

What a game has to do is take the files: `node tools/kit/kit.ts take v9`. Its own code stays
as it is. To the browser a press given back is not a touch, so what needs one stays shut after
it, and the player presses again: the window for a file, and that for sharing a link.

Beside the files:

- `tests/play.ts` has a new case, `slides`: every button in a puzzle beside the board and the
  keys, pressed with a finger that slides 20 px, and the panels it opens closed with one.
- `tests/slides.test.ts` tries the same on a small page, also where the page or a list scrolls.

## v8

Fast play on a phone lost digits. Two things were behind it, and in all four games:

- A finger that slides 8 px, little more than a millimetre, was a scroll to the browser. It
  took the press away, and the key did nothing.
- A digit was entered as the finger lifted. If the other thumb had picked the next cell by
  then, that is where the digit went.

`web/taps.ts` has `quick: true` for what is typed on in a hurry. Nothing scrolls from there,
a finger may slide as it lifts, and a tap counts as soon as the other thumb comes down. A
swipe across the keys still does nothing.

What a game has to do:

1. Take the files: `node tools/kit/kit.ts take v8`.
2. Give `quick: true` to the digits, and to the other keys that are used while digits are
   being typed: Clear, Undo, Redo. In Solduku that is the board, the cards and the piles.
   One that listens for a click has to become a `bindTap` first, because a finger that
   slides makes no click. Leave the buttons beside them as they are: in a very low window
   the page has to scroll, and that is where a finger can still pull it.
3. If what is pressed is drawn anew while a finger is on it, as cards are, `indexOf` has to
   name the thing itself and not its place, which may be another by the time it counts.

Beside the files:

- `tests/play.ts` has a new case, `typed`: a finger that slides, two thumbs, and a swipe.
- The browser of the tests takes a slide of 8 px for a scroll, as a phone does. It allowed
  15 until now.
- `tests/browser.ts` uses Chrome on Windows too, and finds it where it is installed for one
  person only. Until now it took Edge there. Edge tells Windows about its tabs, for Alt+Tab,
  and that made Explorer crash, most likely over the tabs of these tests. To try a game in
  Edge, set `BROWSER` to its path.
- Every run says which browser it is in, and gives it 45 seconds to close, not 5, before it
  is ended by force.
- Chrome no longer fetches up to 90 MB for itself into the new profile of every run.

## v7

- `web/updates.ts`: `askForUpdate` is what the button "Check for updates" in Settings does.
  Only Kakuro had one, with code of its own. It asks the site, says what came of it, and
  starts the game again if there is a new version. The words stay long enough to be read
  first. In Kakuro they were gone at once if the new version was quick to arrive.

Beside the files:

- `tests/play.ts` has a new case, `update`: the button says whether there is a new version,
  says so too if the site does not answer, and brings the new version without losing the
  puzzle.
- `tests/compare.ts` names the browser's stray points on a line of their own and does not
  count them.

What a game has to do:

1. Take the files: `node tools/kit/kit.ts take v7`.
2. Settings, section Game, after "Your data": a row "This app" with the button. How it is
   called is in the README. Kakuro uses it in the place of its own `askForUpdate`.

## v6

What a fourth look at the games found, where one repair does for all of them.

- `build/page.ts` and `web/stored.ts`: a game can be played in a browser that has been told
  to store nothing. Three of the four did not start there: the browser refuses every
  question about its storage, and they stopped at the first one. Now the page puts something
  in its place that lasts as long as the page, and the player is told that nothing is
  being saved.
- `web/keys.ts`: the digit a key stands for, and whether Shift is held with it. With Num
  Lock on, Windows turns Shift and a digit on the number pad into an arrow. In two games
  that moved the cell, and in one it made a small mark, where Help promises the answer.
- `web/updates.ts`: asking for a new version gets an answer in such a browser too.

Beside the files:

- `tests/play.ts` has three new cases. `readable`: no word on a button is cut off, on any
  page or panel, and Windows' contrast mode leaves the board its colours. `keys`: Shift and
  a digit, with both sorts of digit keys. `blocked`: a browser that stores nothing. The case
  `back` is tried in every game now. `LETTERS=wide` gives the page letters as wide as
  GitHub's, so that a word that is cut off only there is found before the push.
- `tests/compare.ts` presses every button of a game in two builds of it and says where they
  differ. What it shares with `tests/play.ts` is in `tests/player.ts`.
- `.github/workflows/game.yml` tests a game on one machine and not on four, stops when
  another push has made it needless, and never runs longer than ten minutes. There is one
  version of Node everywhere, 26.

What a game has to do:

1. Take the files. Solduku leaves out `web/keys.ts`.

   ```
   node tools/kit/kit.ts take v6 web/keys.ts
   ```

2. Digits: use `digitKey` in the place of the game's own `digitOf`, and its `shift` in the
   place of the event's.
3. Contrast mode: `:root { forced-color-adjust: none; }` in the stylesheet. Without it
   Windows takes the colours away, and with them the squares of a board, the picked cell
   and the icons.
4. Storage: nothing. What a game wrote to `localStorage` without asking first is safe now.
5. The game's own `deploy.yml`, for the old address: started by hand only, with
   `node-version: 26` and `timeout-minutes: 10`. That address only sends players on.

## v5

What happens when a player touches the page. Every game had written this for itself, and
the same faults were mended four times. One rule takes the place of most of it: a press
belongs to the screen it began on.

- `web/taps.ts`: taps, double taps and holds. When another page has come up or a panel has
  opened or closed, the fingers that are down press nothing any more, and nor does the
  click the browser sends after them. Until now, holding the pause screen to go on could
  press the button behind it as the finger lifted. With two thumbs, the one that only
  rests on the board does nothing. Neither does a hold if the finger has slid to something
  else by then. One press with VoiceOver on an iPhone counts once.
- `web/panels.ts`: panels, questions and short messages. A panel's buttons answer at once.
  One that nobody asked for, such as the one after a win, cannot be closed unread by a tap
  beside it. If it comes up in the middle of play, its buttons can wait as long.
- `web/back.ts`: the Back button. All four games had the same two faults. After Back had
  closed a panel, the next Back left the game in the middle of the puzzle, and not for its
  main page: they added an entry to the browser's history without a touch, and browsers
  pass over those. And a swipe back over an open panel went a step too far, because the
  finger had closed the panel before the phone took it for a swipe. Now every page and
  every panel has an entry of its own, which is only added after a touch and only given up
  once the finger has lifted.

Beside the files:

- `tests/play.ts` has a new case, `back`. It is tried only in a game that uses
  `web/back.ts`.
- In its case `opens`, the saved copy comes back through the browser's own window for a file,
  as it does for a player. Until now the script handed the game the file itself, and could not
  see that the window did not open.
- `npm test` needs Edge or Chrome now, because fingers and Back can only be tried in one.

What a game has to do. The games go over one at a time, Solduku first:

1. Take the files:

   ```
   node tools/kit/kit.ts take v5 web/taps.ts web/panels.ts web/back.ts
   ```

2. Taps: delete the game's own `src/ui/pointer.ts`. `bindTap` hands its last argument the
   element that was pressed, and not the event. `screenChanged()` takes the place of
   `expectSecondTap()`: call it when another page has come up. Panels do so themselves.
3. Panels: delete `src/ui/overlay.ts`, or keep only what no other game has. A panel's
   `onClose` is called `onClosed`. A message is `toast(words, ms, class)`. A panel nobody
   asked for gets `readFirst: true`, or `'all'` if it comes up in the middle of play. The
   game's own waits go, with their styles.
4. Back: delete the game's own code for it and use `backWith`, as the README shows.
5. `body` needs `user-select: none` and `-webkit-touch-callout: none`, with
   `user-select: text` for fields. Otherwise Android selects a word in a panel that comes
   up under a finger that is still down.

## v4

Seven things the games had each written for themselves, or did not have yet:

- `web/making.ts`: puzzles are made in a worker, and one that was called off stops
  being made. In Sudoku Variants the next puzzle came 18 seconds after a cancelled one.
  Now it is there at once.
- `build/page.ts` and `web/page.ts`: the head of the page. It opens in the colours the
  player had last. A link to the game has a title and a picture. A game that does not
  start says so, saves a copy of the player's games and offers a way out.
- `web/hint.ts`: the cell the board settles with the least work, and the first step on
  the way, which can be seen on the board as it is. A game can add rules of its own,
  such as cage totals, and say which digits it would like first.
- `web/stored.ts`: reads and writes what is stored, says so when there is no room, asks
  the browser to keep it, and saves and opens backups.
- `web/days.ts`: the days on which a puzzle was solved, and the streak.
- `web/keep-clear.ts`: finds a place for a panel where it does not cover the cells it
  speaks of.
- `web/wakelock.ts`: the screen may go dark after ten minutes without a touch or a key.

Beside the files:

- `tests/play.ts` has a new case, `opens`, for the page around the game. It also no
  longer breaks off when the computer is busy.
- `.github/workflows/game.yml` runs a game's tests on GitHub.
- `kit.ts take` accepts a folder with a checkout of the kit, to try a version before
  it is on GitHub.

What a game has to do:

1. Take the files. Solduku leaves out `days.ts` and `keep-clear.ts`, and Kakuro
   `hint.ts`.

   ```
   node tools/kit/kit.ts take v4 build/page.ts web/page.ts web/making.ts web/stored.ts web/days.ts web/keep-clear.ts web/hint.ts
   ```

2. The page, as the README shows: `data-theme` in `index.html`, the plugin in
   `vite.config.ts`, `showTheme` in `applyTheme()`, and `start` around the line that
   builds the game. Kakuro deletes its own page for a game that does not start.
3. Puzzles: reduce `src/game/generate.ts` and the worker's file to the lines in the
   README. Call `callOff()` when the waiting page is closed; `getPuzzle` then gives
   null. `prepare` takes the place of `prefetch`.
4. What is stored: use `read` and `write` from the kit. Call `whenNotStored` and
   `askToKeep` once at the start. Export with `saveFile` and import with `openBackup`,
   with the game's own checks inside. If one saved game in a backup is damaged, leave
   it out and take the rest: the copy a player saves from a game that does not start
   may well have one.
5. The streak: Killer deletes its own code for it. Sudoku Variants and Kakuro use this
   one, with the days in their backups. A puzzle that is put back keeps its day.
6. Hints: Sudoku Variants and Solduku delete their own `hint.ts`. Solduku passes the
   cells with jokers as `taken` and the hand as `first`, and needs words for a quad,
   a swordfish and a jellyfish. Killer adds its cages as rules.
7. Delete the game's own `keep-clear.ts`.
8. Give the game an `npm test` if it has none, and add `.github/workflows/test.yml` with
   the lines at the top of the kit's `game.yml`. Kakuro deletes its `ci.yml`.

## v3

The notice of a new version, after Solduku tried it on phone sizes:

- It keeps clear of the bar at the bottom of an iPhone, which its buttons were
  partly under.
- It takes no taps for the first 0.6 seconds, because it can come up under a
  finger on its way to something else.

What a game has to do: nothing more than take it. Solduku can drop `right` and
`bottom` from its own rule for `.update-notice`.

## v2

The first files for the browser: helpers for building pages, the screen lock, the
backgrounds, the fireworks, and the notice that a new version is ready. The games
had most of this already, in copies that had begun to differ.

New for all four:

- The notice of a new version only comes up if the page on the screen is older
  than the one on the site. Killer, Sudoku Variants and Kakuro used to announce
  versions the player had just opened.
- Leaving the page and coming straight back can no longer leave a second screen
  lock behind. In Kakuro that could keep a phone awake on the menu.
- If a game's copy on the device has been deleted, the game stores it again the
  next time it is opened with a connection. Before, it stayed missing until the
  game's next version.

New for some:

- Solduku has the notice.
- In Sudoku Variants it can be put off with "Later".
- In Kakuro it stays until it is answered. It was a message that went away by
  itself.

What a game has to do:

1. Take the new files. Leave out `web/backgrounds.ts` or `web/fireworks.ts` if the
   game has no such thing.

   ```
   node tools/kit/kit.ts take v2 web/updates.ts web/updates.css web/dom.ts web/wakelock.ts web/backgrounds.ts web/fireworks.ts
   ```

2. Delete the game's own `src/game/pwa.ts`, `src/ui/dom.ts`, `src/game/wakelock.ts`
   and `src/ui/fireworks.ts`, with their tests, and import from `src/kit/` instead.
   `setThemeColour` is in `dom.ts` now.
3. Backgrounds: reduce the game's own file to the few lines in the README, with
   the key it uses today.
4. The notice: import `updates.css` and call `registerServiceWorker` as the README
   shows. Delete the game's own notice and its styles.
5. Add a `.gitattributes` with `* text=auto eol=lf`, so that a build made on Windows
   is the same as the one GitHub makes. Once it is committed, bring the files that
   are copied as they are into line, in every folder on Windows:

   ```
   git rm -r -q --cached index.html public
   git checkout HEAD -- index.html public
   ```

## v1

The worker that lets a game open without a connection, and the build stamp. Both
come from Kakuro, with Killer's way of keeping big files the first time they are
used.

New for Killer, Sudoku Variants and Solduku:

- Opening one game no longer deletes the others' offline copies.
- With a connection that is up but not answering, a game opens from the device
  after 2.5 seconds. If the site sends an error page, it opens at once.
- When dandoku.com is deployed, a game that has not changed is no longer offered
  as a new version.

New for all four:

- An update can no longer store the page from before the deploy, which would open
  blank without a connection.
- A redirect from the host is followed, so a game can move and take the players
  who installed it along.
- A wrong address inside a game's folder shows the site's own page for it.

What a game has to do: the three edits under "The first time" in the README.
