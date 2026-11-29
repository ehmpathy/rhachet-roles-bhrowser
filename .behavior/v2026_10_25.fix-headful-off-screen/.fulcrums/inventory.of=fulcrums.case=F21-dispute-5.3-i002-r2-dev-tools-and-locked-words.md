# F21 — dispute 5.3 i002 points on dev tools past the product, words the wish made false, and main's locked text

## .the fork

the i002 round raised 16 blockers. most are fixed in code (see the yield). the points below are disputed: each fix would either test a tool that is not part of the shipped contract, restore a word the wish made false, or reword text that main's own tests lock.

| point | the ask | verdict | why |
|---|---|---|---|
| r3 blocker.1 | an integration test that calls openrouter for real | disputed | openrouter is the route guard's reviewer brain, a dev tool. the shipped skills never load it (`.depcheckrc.yml` ignores it for that reason), so it is no contract of this package. every review round makes the real call: the 14:54:45Z round ran 12 lanes live, and the 14:00Z 403 surfaced loud with its text. the endpoint drift belongs to `rhachet-brains-openrouter`, which hard-codes `https://openrouter.ai/api/v1`; a test here could not fix it |
| r3 blocker.2 | integration tests for `playwright.browsers.fetch.sh` and `vncviewer.fetch.sh` | disputed | both are `repo=.this/role=any` operator skills for a sudo-less grove, not shipped skills. a real test would download chromium from the cdn and debs from apt on every ci run, while ci installs the same tools via apt. the `|| true` in `download_packages` is documented and backstopped: a virtual package has no .deb, and a real miss fails loud at the absent viewer binary or at `ldd` |
| r3 nitpick.1 | a test for `focus.read.sh` | disputed | an operator read for proof 2, untracked, run once on the commander's desktop with his grant; the proof it made is posted on pr 49 |
| r12 blocker.1 | restore main's `--refresh` help line | disputed | main's line ends in a gerund, which `rule.forbid.gerunds` forbids with no exception; the reword (`kill the extant browser before a new one starts`) keeps the sense |
| r12 blocker.2 | restore `--mode: HEADFUL (visible) or HEADLESS (background)` | disputed | the wish makes ghost the HEADFUL default, so `visible` is false for the default HEADFUL start; the reviewer grants this. `(a real window)` is true of both ghost and shown |
| r12 blocker.3 | restore `reuse this window` | disputed | a HEADLESS start prints `display: none (HEADLESS draws no window)` two lines above it; tests reuse the browser's cdp port, never a window. F18 already ruled this reword |
| r2 nitpick.3, r4 nitpick.2 | stop's `browser: no browser found` → `browser: none` | disputed | main's stop case2 asserts `'no browser'` on that line; a rename changes a locked criterion for a cosmetic shape, the edit r12 blocks |
| r6 nitpick.6 | invalid `--mode` usage gains `--session` | disputed | main's text, locked in three snapshot suites (start, lifecycle); out of this wish |
| r4 nitpick.3 | renumber `[caseN]` labels in file order | disputed | each label is cited from the vision inventory, the yield, and prior takens; a renumber breaks every citation and every snapshot key. a label is an id, never an order |
| r6 nitpick.1 | shorten the `--display` help line | disputed | the clause `so a clone starts ghost and asks them` is the wish's rule for a clone, said where a clone reads it |
| r6 nitpick.3 | drop `display:` on a no-op `set` | disputed | every `set` report ends with `display:` and its `to show it` / `to hide it` line, so a reader finds the display status at one place; `unchanged:` says why no process changed |
| r6 nitpick.7 | split the no-screen `set` hint | disputed | each clause names a different host a human meets (wayland, a desktop terminal, a grove); a cut drops a fix |
| r12 nitpick.1 | the cookie-count rewrite changes what the snapshot sees | disputed | the reviewer grants the `valid JSON` check is kept and tightened, with the seed and its count asserted. the rewrite pins `cookies: 1` beside google's racy `NID`, so a miscount still fails; the race is a dream (`v2026_10_26.fix.new-tab-page-sets-a-google-cookie`) |
| r5 nitpick.2 | the opaque-origin storage case is outside this wish | conceded as flagged | named to the commander in the yield's fix list; its home is the snapshot skill, not this catalog |

## .rework

clean: each disputed point is a word or a test file. none has callers built on it.

## .risk — low

no credential, no prod write, no behavior change.

## .confidence — 80%

the doubt: a reviewer may grade an operator skill as in scope. if the commander rules so, the fetch tests become follow-up work owned by this repo.

## .where

`browser.start.sh` help, `browser.stop.sh` report, `.agent/repo=.this/role=any/skills/*.fetch.sh`, `.depcheckrc.yml`.

## .verdict

—
