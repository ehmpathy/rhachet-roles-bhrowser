# F19 — dispute 5.3 i003 points on word choices that hold, and paths no fake reaches

## .the fork

the 5.3 i003 l3 lanes raised 1 blocker and 11 nitpicks. the blocker and five nitpicks were fixed. the points below stay as they are; each row names why.

| lane · point | the ask | verdict | why |
|---|---|---|---|
| r010 · nitpick 3 | pin `_browser_failloud_handler`'s new `hint:` line and the JS `isConnectionError` glyph branch | **hold** | F18 row 2, plus: the handler fires on a skill's own unexpected command failure; a `BASH_ENV` override would fake a failure in the skill under test, so the snap would pin the fake, not a path a human meets. the branch only picks the glyph for the class each line already names |
| r011 · nitpick 2 | "on your screen" is ambiguous when a clone reads a usage tree | **hold** | "your" names whoever runs the line. `set --to shown` runs only at a human's tty (case8 refuses a clone), so the reader who can run that line is the one with the screen. a gloss that names "the human" would misread for the human, the common reader |
| r011 · nitpick 3 | an interrupt is not a `ConstraintError` | **hold** | the repo holds two classes: `ConstraintError` (the caller acts) and `MalfunctionError` (the system is broken). a ctrl-c is the caller's own act, and the next move is the caller's (rerun). no part broke, so `MalfunctionError` would misread worse. exit 130 stays the signal convention |
| r011 · nitpick 5 | `Xvfb` / `xvfb` spelled three ways | **hold** | each spelling is the name in its role: `Xvfb` the binary a human runs or sees in `ps`, `xvfb` the apt package (`"absent":["xvfb"]`, `apt-get install xvfb`) and the lowercase part label beside `mirror:` on stop. a context key would add a field to fix a read no reviewer misread |
| r012 · nitpick 3 | `ABSOLUTE_PATH_PATTERN` narrowed from `/home/<user>/…` to the repo root | **refute** | main's pattern rewrote each match to `$REPO/`, so its intent was the repo root; it keyed on `/home/<user>`, which holds on this grove and misses a host whose checkout sits elsewhere (a ci runner's workspace). anchored on the jest cwd, it names exactly the repo root on any host. the reviewer found no path outside the repo in any snap |

## .rework

clean: each hold is a word or a test if the commander rules the other way.

## .risk — low

no credential, no prod write.

## .confidence — 80%

the doubt: nitpick 3 rests on a two-class vocabulary; a reader may want a third class for a caller's interrupt.

## .where

`browser.lib.sh` (failloud handler), `browser.display.lib.sh` (usage trees), `browser.start.sh` / `browser.display.sh` (interrupt errors), `.test/infra/browser.ts` (path redaction); 5.3 i003 givens r010–r012.

## .verdict

—
