# F14 — dispute 5.1 i006 concerns that are reserved, or a move of code under review

## .the fork

the 5.1 i006 round (r10, r11) raised 17 points. the two that ship harm are fixed with clamped tests: commands now carry their dir, and one predicate decides a session's liveness by its recorded pid, so neither `--refresh` nor a slow probe can reach another session's browser. the EXIT trap, the Xvfb hints, the `--help` note, the compat lines, the yield's coverage claim, and three inventory cells are fixed too. the rest ask for a call reserved for the commander, or for a restructure of the lib while six reviewers read it.

| option | verdict | why |
|---|---|---|
| dispute each, with where its call lives | **taken** | F7 is the commander's; the lib split is zero-diff and best landed once the stone passes |
| split the lib and add the lock now | rejected | a move of a 500-line lib mid-review resets every reviewer's line references for no behavior change; the lock adds an fd-inheritance hazard to fix a race no test can provoke |

## .the concerns, with where each call lives

| concern | the ask | where its call lives |
|---|---|---|
| r10 #2 | guard `start --display shown` too; the tty guard is advisory | **F7, reserved for the commander.** `start --help` now says shown is the human's call and a clone starts ghost and asks him; every brief follows that |
| r11 #5 | split `browser.display.lib.sh` by seam (D2, D3) in this pr | zero-diff, so it ships no harm either way. a move now, mid-review, costs every lane a re-read of moved code. it lands as the dream's zero-diff piece once the stone passes: on this branch before merge if the commander wants it in this pr, else as a follow-up |
| r11 #4 · r10 i008 #6 | one lock per session (r10 i008: two `set --to shown` of one session share its `mirror.log` and mirror port) | a real race, unreproduced: a second start or switch of one session while the first still runs. the fix adds an fd that every `nohup` child (chrome, x11vnc, the viewer) must close, or a child holds the lock past the skill. caught in the dream with that caveat. r10 i008 #6's other half (tree changes absent from the yield) is fixed: the yield's `.deferred` lists them |
| r11 #6 | chromium as a teardown ledger entry | D1 in the dream; the i006 predicate already kills chromium by recorded pid on `--refresh` |
| r11 #7 | named args for transformers that read globals | in the dream, with the split (#5), which is where the signatures change |
| r11 #8 | "display" carries three senses | in the dream, with the split (#5), which renames by seam |
| r11 test gap 3 | a slow probe on a live session | the predicate no longer reads the port when a record exists, so a slow probe cannot reach the destructive branch; case34 exercises the pid path. a slow listener would test the no-record fallback, which keeps the probe by design |

## .rework

clean: F7 is one guard line; the split and the lock are additive follow-ups.

## .risk — low

no credential, no prod write.

## .confidence — 80%

the split row rests on my read that a mid-review move costs more than it saves; the reviewer reads it the other way, so the commander may rule it in.

## .verdict

—
