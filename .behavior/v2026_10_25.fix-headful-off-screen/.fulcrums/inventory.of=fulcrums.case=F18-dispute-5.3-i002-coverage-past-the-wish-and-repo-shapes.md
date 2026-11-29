# F18 — dispute 5.3 i002 points that ask for coverage past the wish, or a shape the repo holds elsewhere

## .the fork

the 5.3 i002 l3 lanes raised 5 blockers and 15 nitpicks. every blocker and ten nitpicks were fixed. the points below stay as they are; each row names why.

| lane · point | the ask | verdict | why |
|---|---|---|---|
| r010 · nitpick 1 | test `mirror: already gone`, `mirror: still alive`, and the start-side refusal over a survivor | **hold** | each runs through the one survivor check (`browser_display_fail_if_teardown_survived`) and the one per-part stop line that case41 (Xvfb survivor), case17 (Xvfb already gone) and `browser.stop` case4 pin. the mirror rows differ only in the part name. a per-part copy of each test adds runtime, not a new path |
| r010 · nitpick 2 | pin the five ✋→💥 glyph fixes | **hold** | each line already named `MalfunctionError`; the glyph now matches its class (`rule.require.qualified-error-headers`: wrong glyph = blocker). the paths fire only on a malfunction inside playwright or a snapshot sub-skill, which no fake reaches without a stub of the library under test |
| r010 · nitpick 3 | snap four outputs checked by exit code or a partial-text match alone | **partial** | case39 now snaps (and found a silent exit, fixed). case38's first start and case34's start B print the ghost start that case1 and case23 snap; case29's assertion is on the process table, not output |
| r010 · nitpick 4b | the ghost journey never renders a real page | **hold** | the seed playbook leaves `about:blank` by design (the google cookie race). a real page on a ghost renders in case1 (`getMappedWindowNames`) and the snapshot suite. journey case4 now snaps its start and stop |
| r010 · nitpick 5 | run describe / action / snapshot across a ghost→shown→ghost switch | **hold** | the switch never touches chromium (F2: a mirror onto the same Xvfb); case12 proves the cdp endpoint and the tab survive each switch. the reviewer graded it plausible, not required by the vision |
| r011 · nitpick 7b | add a worked example to `browser.display --help` | **hold** | `browser_emit_help` has no example slot; every skill's help shares that one shape. a slot for one skill splits it; a repo-wide change is out of this wish. the usage line half is fixed |
| r012 · nitpick 1 | revert the `--refresh` help reword | **refute** | main's text puts the -ing form of "start" before "new one", a gerund the repo's write hook blocks (`rule.forbid.gerunds`); the reword is the least change that passes it |
| r012 · nitpick 2 | `describe` timeout is unrelated to the wish | **hold** | F17: the gate demands a green unit run; the test launched a real chromium inside jest's 5s default and failed under load |

## .rework

clean: each hold is a test or a line if the commander rules the other way.

## .risk — low

no credential, no prod write.

## .confidence — 80%

the doubt: nitpick 1 rests on the claim that the mirror rows share the Xvfb rows' path; a reader who wants each part proven may prefer the extra tests.

## .where

`browser.display.lib.sh` (teardown, survivor check), `browser.lib.sh` / `browser.snapshot.sh` (glyphs), `browser.display.sh` (help), `browser.describe.test.ts`; 5.3 i002 givens r010–r012.

## .verdict

—
