# Changes

Newest first. A numbered heading is a version: once the tests have passed on
`main`, GitHub gives it a tag and games can take it.

## Next

- If a game's copy on the device has been deleted, the game stores it again the
  next time it is opened with a connection. Before, it stayed missing until the
  game's next version.

What a game has to do: add a `.gitattributes` with `* text=auto eol=lf`, so that
a build made on Windows is the same as the one GitHub makes.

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
