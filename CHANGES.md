# Changes

Newest first. A numbered heading is a version: once the tests have passed on
`main`, GitHub gives it a tag and games can take it.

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
