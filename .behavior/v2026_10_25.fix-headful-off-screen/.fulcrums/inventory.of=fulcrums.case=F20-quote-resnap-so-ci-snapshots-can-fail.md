# F20 — quote `$RESNAP` in the npm test commands, so a snapshot mismatch can fail in ci

## .the fork

the jest commands in `package.json` read `$([ -n $RESNAP ] && echo '--updateSnapshot')`. with `RESNAP` unset, the test reads `[ -n ]`, one argument, non-empty, so true. every run passes `--updateSnapshot`, ci too. ci run `46257237481` shard 2 shows the cost: `Snapshots: 1 updated, 1 written, 122 passed, 124 total` on a green job. one committed snapshot differs from what ci drew, one is absent, and neither could fail.

| option | verdict | why |
|---|---|---|
| quote both checks here (`[ -n "$RESNAP" ]`, `[ -z "$THOROUGH" ]`), let ci name the snapshot that mismatches, fix it from the ci diff | **taken** | the fix sits at the cause, in this pr's own gate. a verification stone cannot pass on a suite whose snapshots cannot fail |
| leave it to the org reseed alone | rejected | this pr's green would stay a green no snapshot can break |
| run the suite locally to find the snapshot | rejected | the wish bars a test suite on the commander's machine |

`THOROUGH` gets quotes for the same reason. its behavior does not change (unset → `[ -z "" ]` true; set → false); it worked by accident before.

## .rework

clean: one line per jest command. a `declapract upgrade` may revert it until the template carries the quotes; the org reseed is caught already in `ehmpathy/sdk-config/.dream/2026_09_09.reseed-snapshot-clamps-never-enforce-unquoted-resnap.dream.md` (98 matches in 26 repos).

## .risk — low

no credential, no prod write. ci may turn red on the next push, which is the point: it names the snapshot jest overwrote.

## .confidence — 90%

the doubt: the mismatched snapshot may be host-volatile (an unmasked value), and the cure is a mask, not a re-snap. the ci diff decides.

## .where

`package.json`, every jest command (unit, integration, acceptance, acceptance locally).

## .verdict

—
