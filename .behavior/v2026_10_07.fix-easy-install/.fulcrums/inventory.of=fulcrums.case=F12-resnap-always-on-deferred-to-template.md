# F12 · the always-on `--updateSnapshot` is deferred to its template, not fixed here

## the fork

`package.json` test scripts read `$([ -n $RESNAP ] && echo '--updateSnapshot')`. with `RESNAP`
unset, the unquoted test collapses to `[ -n ]`, which is true — so every unit, integration, and
acceptance run rewrites its snapshots, and a snapshot can never fail.

- **A** — quote it here (`[ -n "$RESNAP" ]`)
- **B** — defer: catch a reseed dream for the declapract template that stamps these scripts

## taken: B, and why

- the scripts are template-managed; a local fix is overwritten on the next `declapract.upgrade`
- the fix turns snapshot drift from silent into red across the whole suite, in every repo that
  carries the template — a behavior change beyond this wish's bound (#4, #3, #12, #5, #6)
- this route proved its own new snapshots stable by hand instead: two full runs, diffed; the one
  unstable snapshot (`browser.session` case4 cookie count) is redacted in-test

## rework

dirty — the fix ripples into every repo stamped from the template, and the first run after it
may expose drift that the always-on resnap hid.

## confidence: 90%

## where

`package.json` § `test:unit`, `test:integration`, `test:acceptance*` · dream:
`dreams/v2026_10_13.reseed.resnap-always-on-in-test-scripts.md`

## verdict

best-guessed by the driver; not yet ruled.
