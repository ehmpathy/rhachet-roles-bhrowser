# F25 — 5.3 i002 nitpicks held as designed

## .the fork

per nitpick of peer r010 and r011 (5.3 i002): change the surface, or hold it. a nitpick holds when
its fix would hide a value a run varies on, erase a real distinction, or rewrite the role-wide layout
that F24 already defers.

## .taken — hold, per concern

| reviewer · concern | the ask | why it holds |
|---|---|---|
| enroll-verif-snapshot-coverage · nitpick.1 | run the sharp critipaths (load failure, failed install, absent os libs) through the packed consumer | the packed consumer runs the same shell skills, byte for byte; the acceptance walk proves the one path the pack changes, the role's own package lookup. the sharp paths need fault shims on PATH (fake `node`, `sudo`, `apt-get`) that a packed consumer would not alter. `browser.describe` (asserts) and `browser.stop` (snapshot) now run through the pack |
| enroll-verif-snapshot-coverage · nitpick.2 | redact chromium `revision: 1223` in the acceptance snapshot | playwright is pinned (`rule.require.pinned-versions`), so a bump is a deliberate diff. the snapshot then shows the reviewer which chromium the bump brings — the signal, not noise |
| enroll-verif-snapshot-blemishes · nitpick.3 | one cache dir reads `$TREE`, `$REPO`, `$TEMP` | each label names a different root the test sets up: the git tree under test, the checkout, a test-fns temp dir. one label for all three would hide which root a path lives under |
| enroll-verif-snapshot-blemishes · nitpick.4 | `tab N` mask; `PORT` / `N` unquoted in json | cdp lists tabs in a different order per run, and the port is chosen at run time; an unmasked value fails the snapshot at random. the values are asserted by `then` blocks beside the snapshot. the cookie mask in the same ask is repaired (`cookies: 2`, pinned) |
| enroll-verif-snapshot-blemishes · nitpick.5 | `port: none` vs `port: unknown` | two states: `browser.stop` with no browser has no port (`none`); `describeTabs` with a live browser whose port was not passed cannot name it (`unknown`). one word for both would lie in one of them |

the layout nitpick (r011 nitpick.1, hint commands as indented text) is F24's.

### the same holds, raised again in i003

| reviewer · concern | the ask | why it holds |
|---|---|---|
| mech-test-scope-purity · nitpick.3 | rename the storage output key `unavailable` | a json contract older than this wish; every caller that reads it would break. the test only asserts it |
| enroll-verif-snapshot-blemishes · nitpick.1 | one label for the consumer dir | as i002 nitpick.3 above: `$TREE` is the tree a skill names, `$TEMP` any test-fns temp dir |
| enroll-verif-snapshot-blemishes · nitpick.3 | the single-kind `browser.snapshot html` header names no tab or url | the composite header names both; to add them to every single-kind header rewrites each sub-skill snapshot. t5 proves the `--url` guard refuses the wrong tab |
| enroll-verif-snapshot-blemishes · nitpick.4 | redact the chromium build | as i002 r010 nitpick.2 above |
| enroll-verif-snapshot-blemishes · nitpick.5 | `tree:` on every skill | `tree:` rides the skills that own the namespace (start, describe, stop); capture skills name an absolute output path that holds the tree |
| enroll-verif-test-intent · nitpick.1 | keep line numbers in role stack frames | a role frame's line moves with every edit to the role source; file and function are the signal. playbook frames keep their line, the line a caller must fix |
| ergo-acceptance-journey-coverage · nitpick.1 | rename `unavailable` | as mech-test-scope-purity nitpick.3 above |
| ergo-acceptance-journey-coverage · nitpick.2 | `└─ candidates: none` as a leaf | held in F23 (nitpick.8): a `└─ hint` always follows, so `└─` would be wrong |
| ergo-acceptance-journey-coverage · nitpick.3 | `none` vs `unknown` | as i002 nitpick.5 above: two states, one word would lie in one |
| ergo-acceptance-journey-coverage · nitpick.4 | scalar rows beside the `candidates` branch | a list needs a branch; `├─ key: value` is a leaf and bare `├─ key` a branch, the convention every tree in the role uses |
| ergo-acceptance-journey-coverage · nitpick.6 | `[t-1]` label in the clean-box walk | vision case=10 numbers its steps `[t0]`…`[t6]`; `[t-1]` is the precondition read before the first step, so each test step keeps the demo's number |
| ergo-acceptance-journey-coverage · nitpick.7 | role frame lines redacted | as enroll-verif-test-intent nitpick.1 above |
| ergo-acceptance-journey-coverage · nitpick.8 | bracketed placeholders (`<tab>`, `<port>`) in place of `N` / `PORT` | the role's snapshots already redact with bare caps (`PORT`, `ISOTIME`, `UUID`, `$TREE`); a second form would split one convention in two, and a switch rewrites every snapshot |
| ergo-acceptance-journey-coverage · nitpick.10 | the clean-box `scene` read across steps | the reviewer's own read: the values are set once and only read; each step must learn tab indexes from the live browser, so a shared `useThen` cannot hold them |

## .the same holds, raised in i004

i004 repaired r010 nitpick.1 (inv.E/F scoped to what the tests prove), nitpick.2 (no-action-export
refusal, action case2b), nitpick.4 (valid `--await` forward, snapshot case1 [t1]), nitpick.7 (the
printed retry run as given, acceptance t5), and r011 nitpick.1 (case10 hint on one line). these held:

| lane · point | asks | held because |
|---|---|---|
| enroll-verif-test-intent · nitpick.1 | keep role frame line numbers | as i003 enroll-verif-test-intent nitpick.1 above |
| enroll-verif-snapshot-coverage · nitpick.3 | drive the composite `💥` sub-skill failure header | a child must fail mid-composite after the guard passed; that needs a fault shim inside a child skill, a test-only seam in prod code. the `💥` render it reaches is `emitMalfunctionError`, snapped in action case4 and journey case2 |
| enroll-verif-snapshot-coverage · nitpick.5 | clamp "no focused tab found" | held in `.dream/v2026_10_16.fix.focused-means-the-first-tab-headless.md`: headless chromium always reports a focused tab, so the branch is unreachable on the test box until that dream lands |
| enroll-verif-snapshot-coverage · nitpick.6 | clamp "did not exit after SIGKILL" | a process that survives SIGKILL is a kernel state (D-state, zombie parent) no hermetic test can stage; the branch fails loud by construction |
| enroll-verif-snapshot-coverage · nitpick.8 | case=11 via `git worktree add` | held in `.dream/v2026_10_13.test.install-and-namespace-coverage-gaps.md` (F17); the namespace keys on `git rev-parse --show-toplevel`, which a peer repo and a worktree answer the same way |
| enroll-verif-snapshot-blemishes · nitpick.2 | `💥` cause out of the json line | held in F24 and `.dream/v2026_10_16.fix.refusal-bodies-in-one-layout.md` |
| enroll-verif-snapshot-blemishes · nitpick.3 | help `options` rows that are not options; `'pattern'` vs `PATTERN` | one help renderer serves every skill; a reshape rewrites the help snapshot of each of eleven suites. folded into the refusal-layout dream, which already reworks that renderer |
| enroll-verif-snapshot-blemishes · nitpick.4 | namespace refusals in two body shapes; `$DIR` vs `$TEMP` | the two shapes are F24; `$DIR` is the cwd of a test-built dir and `$TEMP` the os temp root — two different paths, two tokens |
| enroll-verif-snapshot-blemishes · nitpick.5 | install leads with `chromium: absent` | the absent state is what the clone came to fix; the status line states it before the cure, as every refusal states its cause first |
| enroll-verif-snapshot-blemishes · nitpick.6 | `[installer stream]` bracket mask | the fold marks a stream the test cut, not a redacted value; a caps token would read as one value. both acceptance and install snapshots pin it |
| enroll-verif-snapshot-blemishes · nitpick.7 | zero-pages final newline, fake tree path | the test captures `console.log` calls in-process and joins them; it passes a fake tree on purpose so the snapshot holds no host path |
| enroll-verif-snapshot-blemishes · nitpick.8 | long install hint first lines | each names cause, cure, and who acts; F24 and the refusal-layout dream split hints across lines for every refusal at once |

## .rework

clean. each row is a redaction or a one-word swap.

## .confidence — 85%

lowest row: r010 nitpick.1. a council that wants every sharp path through the pack costs a second
fault-shim harness in the acceptance suite.

## .where

`browser.journey.clean-box.acceptance.test.ts`, `.test/infra/browser.ts`, `browser.describe.ts:74`,
`browser.stop.sh`.

## .verdict

open — for the council.
