# F17 — dispute 5.3 i001 points that trade one shape for another, or need a grant this route lacks

## .the fork

the 5.3 i001 l3 lanes raised 6 blockers and 9 nitpicks. every blocker and four nitpicks were fixed. six points stay as they are; each row names why.

| lane · point | the ask | verdict | why |
|---|---|---|---|
| r011 · nitpick 2 | print `mirror:` / `xvfb:` on stop only when a mirror or Xvfb existed | **hold** | stop names every part it is responsible for, in one fixed shape, so a reader never has to infer a part from its absence (`rule.require.status-feedback`: name what changed). `none` is that report for a HEADLESS stop. vision inventory #39 chose the fixed shape |
| r011 · nitpick 3 | `mirror`, `xvfb`, `xtigervncviewer` are jargon the ghost/shown vocabulary never defines | **hold** | each names a real process or package the human meets: stop reports what it stopped, and the install hint must name the apt package to install. a gloss would hide the name a human types into `ps` or `apt` |
| r011 · nitpick 4a | branch long `;`-joined hints into a tree | **hold** | the hint line is the repo's one error shape (`context:` + `hint:`, from `helpful-errors`), on every skill. a tree for these five alone splits that shape; a repo-wide change is out of this wish |
| r011 · nitpick 4b | drop the untested `ssh -X` lead from the grove hint | **hold** | the hint says "untested" in plain words. the grove human (#69) has no screen, so without it the hint offers no lead at all. a lead labeled untested is honest; none is a dead end |
| r010 · nitpick 3 | no `.acceptance.test.ts` | **hold** | the acceptance build is barred by the director's bound (handoff v1 asks). the reviewer itself graded it so, to re-grade once the build is fixed |
| r012 · nitpick 1 | `describe` timeout is unrelated to the wish | **hold** | the gate demands a green unit run; the test launched a real chromium inside jest's 5s default and failed under load. a bound on setup, no assertion touched |

## .rework

clean: each hold is a one-line change if the commander rules the other way.

## .risk — low

no credential, no prod write.

## .confidence — 80%

the doubt: nitpick 2 is taste. a reader may prefer the shorter stop for HEADLESS, the commonest path.

## .where

`browser.stop.sh` (stop lines), `browser.display.lib.sh` (install hints, grove hint), `browser.describe.test.ts`; 5.3 i001 givens r010–r012.

## .verdict

—
