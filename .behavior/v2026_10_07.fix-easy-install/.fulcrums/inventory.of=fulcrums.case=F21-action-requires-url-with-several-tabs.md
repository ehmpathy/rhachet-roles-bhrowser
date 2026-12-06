# F21 · `browser.action` with 2+ tabs open requires `--url`

## .the fork

peer review i010 (r011, blocker 1) reproduced it live: tab order over cdp is not open order, so
`browser.action`'s default `--tab 0` ran a playbook on an unexpected tab, with no guard. the cure
can take three shapes:

- **A** — require `--url` whenever 2+ tabs are open; a lone tab runs bare
- **B** — require `--url` with every `--tab`, as `browser.snapshot` does, even on a lone tab
- **C** — make the cdp `targetId` the tab handle (`--target <id>`); describe prints it

## .taken — A, and why

- it closes the hazard: a playbook can no longer land on a tab it did not name
- the common first-run case (one tab, as `browser.start` opens it) stays one command
- the refusal prints one copy-paste retry per tab, so the cost of the guard is one paste
- C is the right long fix, but it changes describe, every skill's tab flag, and the composite pin;
  it rides the F17 dream (`v2026_10_13.refactor.one-tab-reader-in-ts`)

## .rework — clean

the guard is one lib function (`browser_fail_if_tab_unpinned`) and one call. B is a one-line
change (drop the lone-tab pass); C replaces the index with an id behind the same `--url` proof.

## .confidence — 80%, and why it is not higher

it changes how an extant skill behaves for a multi-tab caller. a clone's prior playbook call on
several tabs now needs `--tab N --url X`. the wisher may prefer B (one rule for both skills), or
want the change held for C.

## .where

`skills/browser.lib.sh` (`browser_fail_if_tab_unpinned`), `skills/browser.action.sh`;
clamp `browser.action` case11.

## .verdict

best-guessed. open for the wisher.
