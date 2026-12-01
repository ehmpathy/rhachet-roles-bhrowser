# F3 · headful grain unproven on this host: drive on to CI, not halt at 3.1

## the fork

the headful suites (`browser.display`, `browser.journey` case4, acceptance) die at chromium launch: `No usable sandbox!`, from `kernel.apparmor_restrict_unprivileged_userns=1`. only `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0` clears it, and this clone has no sudo. the 3.1 guard allowed passage on artifacts.
- A: pass 3.1, drive 3.2–3.4, prove the headful grain in CI (3.3 restores the sysctl step), carry the sudo ask to the end
- B: `--as blocked` at 3.1 now, with the sudo ask; 3.2–3.4 wait on a human

## taken: A, why

- every headful failure traces to one kernel option, proven per case via `chromium.log`; the launch path and the `playwright` pin equal main's. no upgrade defect hides there
- 3.2–3.4 need no sandbox, and 3.3 is the very stone that restores CI's sysctl step: CI is a second, independent proof path
- B idles the whole route on one host act that A still surfaces, at the end, with its exact command

## rework: clean

no work builds on the headful result. if the human runs the sysctl and a headful test fails on an upgrade cause, it reopens as a 3.1 defect; naught downstream changes shape.

## confidence: 75%, why not higher

review 4's guide says to declare a blocker when a grain cannot run. A defers that blocker to the end rather than raise it at the moment. the CI proof also needs a push, which no stone has asked for yet.

## where

`3.1.repair.test.defects.yield.md` · `review/self/for.3.1.repair.test.defects._.has-all-tests-passed-dynamic.md`

## verdict

ruled A, by the director (seed S1): the host kernel option stays as is on this shared box; CI proves the headful tests
