# F16 — peer claims refuted by cited evidence (i001)

## .the fork

per concern: concede and change code, or hold and show the evidence that the claim does not hold.
held where the code already does what the concern asks, or where the asked change was tried and
proved harmful.

## .taken — hold, per concern, each with its evidence

| reviewer · concern | claim | evidence that it does not hold |
|---|---|---|
| mech-failhides · nitpick.5 | no test asserts the playbook-load exit 2 | `browser.action.integration.test.ts` case9 t0 + t1: `expect(result.exitCode).toBe(2)` on both the relative and the absolute path |
| arch-hazards-behavior · nitpick.5 | `browser_run_ts` should default NO_COLOR | **tried, and it regressed**: jest + callers set `FORCE_COLOR`, so node printed a warn line on the stderr of every skill (NO_COLOR ignored because FORCE_COLOR is set). 7 snapshot files absorbed it, seen via the always-on resnap (F12). reverted; the color env stays with each call site |
| arch-hazards-behavior · nitpick.8 | the unit test passes new `tree` / `port` args | the reviewer's own text: "No violation here … (which it is)" |
| arch-hazards-maintenance · nitpick.1 | `asTabIndexByUrl` and `skillAt` lack `.what` / `.why` | both carry a `/** .what … .why … */` block in `.test/infra/browser.ts` |
| arch-hazards-maintenance · nitpick.2 | playbook strings in tests lack headers | they are fixture **data** written to disk for a skill to load, not repo procedures; the comment rule governs procedures |
| arch-hazards-maintenance · nitpick.3 | two `if`s for HEADLESS / HEADFUL could both miss, so `$!` is wrong | `browser.start.sh:61` rejects any `--mode` other than the two before the launch branch; a miss is unreachable |
| arch-opport-decomposition · nitpick.2 (i002) | `browser.session.ts` `StorageState` should be inlined | not procedure i/o: a file-local, unexported payload shape read at 5 sites in the file — the rule's own 3+ reuse exception. it is a narrow, all-optional view of the fields the file reads from a json on disk (`browser.session.ts:12-18`), looser than playwright's own type on purpose |
| behavior-intent-coverage · nitpick.3 (i002) | test infra mixes input shapes | the concern states "no change is required"; every named procedure it cites already takes one input object |
| behavior-intent-coverage · nitpick.4 (i002) | `asTabIndexByUrl` couples to describe's tree glyphs | a drift fails loud, never silent: no match throws `MalfunctionError` with the describe text; describe's tree shape is itself pinned by snapshot |
| behavior-intent-coverage · nitpick.5 (i002) | namespace case4 asserts git's `bad config` text | the assert proves the skill passes git's own cause through to the human — the point of the fix. a git that rewords it fails the case loud (`toContain` misses), never passes it wrong |
| ergo-friction-hazards · nitpick.1 (i002) | install hint labels are asymmetric | the reviewer names no concrete pair; `--with-os-deps` is the one option, and its label names what it does and its cost (sudo) |
| ergo-friction-hazards · nitpick.2 (i002) | `Error:` capital in `asPlaybookLoadCause` | it mirrors node's own `<name>: <message>` for a non-Error throw, so the human sees the shape node prints elsewhere; `name` comes from the thrown value |
| ergo-friction-hazards · nitpick.3 (i002) | placeholder tokens shout (`$TREE`, `PORT`) | snapshot placeholders, not prose: caps mark a redacted value apart from real output, and `$TREE` follows the extant `PORT` / `ISOTIME` / `UUID` set |
| mech-failhides · nitpick.2 (i003) | a ts-side ✋ exit 2 in describe / session / snapshot is recast by the ERR trap as 💥 exit 1 | **measured false**: `browser_run_ts` is a function and the skills run `set -e` without `set -E`, so a failed `node` inside it exits the skill with node's own code before the trap fires. clamp: `browser.snapshot.storage` case1 t1 (`--output` into an absent dir → the module's `BadRequestError`) asserts exit 2 and no `command failed` — green with no call-site change |
| mech-failhides · nitpick.1 (i003) | `asPlaybookLoadCause` prints a bare `Error:` where a qualified class belongs | the qualified header is printed above it: `✋ ConstraintError: playbook could not be loaded`. the `Error: …` line is the context — node's own name for what the playbook threw |
| mech-failhides · nitpick.3 (i003) | `get_ws_endpoint_on_port` hides a curl malfunction under `\|\| true` | an absent curl now fails loud at session init (`browser_fail_if_tool_absent curl`). what remains is an http probe of localhost: no answer means no cdp on that port — the read the caller wants |
| repo-rules · nitpick.2, nitpick.3 (i003) | `/proc/$pid/cmdline` reads that fail read as "no holder" | a pid whose cmdline cannot be read has exited (the race between `readlink` and `grep`), which IS "not a holder". under linux's default proc mount (`hidepid=0`) every user can read every cmdline, and chromium runs as the caller's own user |
| repo-rules · nitpick.4 (i003) | `is_port_held` on `/dev/tcp` may read "cannot tell" as "free" | a loopback connect either lands (held) or is refused (free). a misread is not silent: chromium then fails to bind, and `browser.start` fails loud with `💥 chromium did not open its cdp port` + the launch log (`browser.install` case5 path) |
| repo-rules · nitpick.6 (i003) | "no free cdp port" should be exit 1 | the caller can act: 100 held ports past the derived one are this role's own idle browsers, and the hint names `rhx browser.stop`. `rule.require.exit-code-semantics`: user action required → 2 |
| arch-smell-scopeleaks · nitpick.1 (i003) | `RhxResult` should inline | shared by 5 procedures in `.test/infra/browser.ts` (`rhxFull`, `rhxNoThrow`, `skillAt`, `skillFull`, `skillNoThrow`) — the rule's 3+ reuse exception; untouched by this diff |
| arch-smell-scopeleaks · nitpick.2 (i003) | split `browser.lib.sh` into focused libs | it is the one sourced bash library every skill loads by design; the one-export-per-file rule targets ts modules. a split adds a `source` line to each skill for no reader gain — the reviewer itself calls the shape "arguably the right one" |
| arch-smell-scopeleaks · nitpick.7, nitpick.8 (i003) | input-object shapes on `getChromiumPathUnder` / `asCdpPortFromWsEndpoint` | each concern states "no change needed" / "no violation" |
| behavior-intent-coverage · nitpick.3 (i003) | `browser.snapshot` case3b invokes `meta` yet asserts `html` | misread: case3b invokes `browser.snapshot meta` and its pinned snapshot reads `rhx browser.snapshot meta` — the command and the artifact match |
| ergo-snapshot-visual-blemishes · nitpick.5 (5.3 i001) | banner labels `Scale` / `Focus` / `Maximizes` are capitalized | the banners read `**level**` (was `**scale**`), `**focus**` and `**maximizes**`, all lowercase; the concern's own snippet shows the lowercase form |
| ergo-snapshot-visual-blemishes · nitpick.9 (5.3 i001) | check `human` vs `user` | the concern states "a note, not a violation"; its own scan found only `human` for persons |
| mech-given-when-then · blocker.2 (5.3 i001) | a `when()` takes an async callback (`browser.journey.clean-box.acceptance.test.ts:194`) | no async `when` exists: `grepsafe` for `when(.*async` across `src/**/*.test.ts` matches zero lines. line 194 closes a `useBeforeAll`, not a `when`. the quoted snippet `when('[t0] browser.snapshot.meta --focused', async …` appears in no file. the reviewer's own text concedes "no async `when` callback is present here"; every async body in the suites sits inside `useBeforeAll` / `useThen` / `then`, which the rule allows |

## .rework

clean. each row is independent; a council that rules against a row costs one small change.

## .confidence — 92%

lowest row: nitpick.2 — a style choice the council may want, at near-zero cost.

## .where

the files cited per row.

## .verdict

open — for the council.
