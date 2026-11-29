# fulcrums — fix-headful-off-screen

axis: `case` (occurrence). 24 cases, each with an entry file.

risk: one scale. **high** = the guess, if wrong, touches a credential or a prod write. **low** = it touches neither. rework cost lives in the rework cell, not here. each entry's `.risk` section holds the why.

| case | title | rework | risk | status | confidence |
|---|---|---|---|---|---|
| F1-display-value-set-ghost-shown | `ghost\|shown`, ghost the headfull default; the flag is `--as` (S4) | clean | low | best-guessed values; flag ruled (S4) | 95% |
| F2-live-switch-mechanism | how a live chrome moves between ghost and shown | dirty | low | A (mirror), accepted at proof 3 | 90% |
| F3-mirror-tool | which tool draws a shown window | dirty | low | ruled: x11vnc + tigervnc-viewer, a system install (S3) | 100% |
| F4-switch-contract-browser-display | `rhx browser.display get\|set --as` | clean | low | ruled: `--as` (S4) | 100% |
| F5-display-state-record | `$SESSION_DIR/display.json` records what start and switch made | clean | low | best-guessed | 80% |
| F15-dispute-i007-concerns-outside-the-wish-or-reserved | dispute 5.1 i007 concerns: a `describe` display line, own-child kills, write-only record fields (dream); the ghost audio mute (the commander's call) | clean | low | best-guessed | 85% |
| F16-ignore-actor-dirs-here-and-reseed-to-rhachet | local unit and lint red from the enrolled actor's dirs: a local ignore now, the cause reseeded to rhachet | clean | low | best-guessed | 85% |
| F17-dispute-5.3-i001-output-taste-and-walls | dispute 5.3 i001 points: stop's `none` lines, part names, hint shape, the untested ssh lead, acceptance (barred), the describe timeout | clean | low | best-guessed | 80% |
| F18-dispute-5.3-i002-coverage-past-the-wish-and-repo-shapes | dispute 5.3 i002 points: mirror survivor tests, glyph pins, two start snaps, a real page on the ghost journey, skills across a switch, a help example; refute the help reword revert | clean | low | best-guessed | 80% |
| F19-dispute-5.3-i003-word-choices-and-unreachable-paths | dispute 5.3 i003 points: the failloud handler pin, "your screen", the interrupt's class, Xvfb spellings; refute the path-redaction revert | clean | low | best-guessed | 80% |
| F20-quote-resnap-so-ci-snapshots-can-fail | quote `$RESNAP` in the npm jest commands: unquoted, every ci run re-snaps, so no snapshot can fail | clean | low | best-guessed | 90% |
| F21-dispute-5.3-i002-r2-dev-tools-and-locked-words | dispute 5.3 i002 points: openrouter and fetch-skill tests (dev tools), three help words the wish made false or a rule forbids, main's locked stop and usage text, case renumber, three hint and help shapes | clean | low | best-guessed | 80% |
| F22-dispute-5.3-i003-r2-locked-words-taste-and-a-tally-misread | dispute 5.3 i003 points: three locked words for a human verdict, the cookie rewrite, gap #43, four output moods and shapes, three help and hint shapes; a recital tallied as a blocker | clean | low | best-guessed | 80% |
| F23-acceptance-env-sources-keyrack-lenient | the acceptance env sources keyrack lenient, as integration does: strict demanded the review brain's key, which no test reads | clean | low | best-guessed | 85% |
| F24-defer-5.3-i004-polish-past-budget-and-send-r12-to-the-council | the last budgeted round: fix 5 cheap nitpicks, catch 15 polish points in a dream, send r012's four word and pin asks to the council | clean | low | best-guessed | 80% |
| F6-route-size-past-nano | the switch reshapes the route past nano | dirty | low | **reserved for the commander** | 70% |
| F7-who-may-turn-shown | may a clone turn a session shown, or only the commander | clean | low | ruled: any clone may (S1) | 100% |
| F8-refute-blockers-that-read-absent-content | dispute two i005 experience-coverage blockers that cite present text as absent | clean | low | best-guessed | 95% |
| F9-dispute-i001-concerns-that-contradict-wish-or-rule | dispute five 5.1 i001 peer concerns: ghost default, `💥` glyph, test-infra rename, 15s cdp bound, snaps read as absent | clean | low | best-guessed | 85% |
| F10-dispute-i002-concerns-on-snaps-read-as-absent-and-tool-mandated-names | dispute two 5.1 i002 peer concerns: HEADFUL snaps read as absent, `CLAUDE.md` name | clean | low | best-guessed | 90% |
| F11-dispute-i003-concerns-on-misread-files-and-surfaces-the-wish-does-not-touch | dispute 5.1 i003 concerns: two misread files, `browser.action` and `--help` output outside the wish, `💥` | clean | low | best-guessed | 90% |
| F12-dispute-i004-concerns-reserved-elsewhere-or-dirty | dispute 5.1 i004 concerns: the start-shown guard (F7), mirror vs native (F2), install churn, proofs (5.3), the teardown/lib refactor (dream) | clean (refactor row: dirty) | low | best-guessed | 80% |
| F13-dispute-i005-concerns-version-bound-reserved-or-dirty | dispute 5.1 i005 concerns: x11vnc's log phrase, the argv password, root `--no-sandbox`, scope split, proofs (5.3), lib return-1 and `stop_launch` reshape (dream); refute the `mirror.passwd` leak | clean (A/B rows: dirty) | low | best-guessed | 80% |
| F14-dispute-i006-concerns-reserved-or-mid-review-moves | dispute 5.1 i006 concerns: the start-shown guard (F7), a mid-review lib split, a session lock, ledger/arg/name reshapes (dream), a slow-probe test | clean | low | best-guessed | 80% |