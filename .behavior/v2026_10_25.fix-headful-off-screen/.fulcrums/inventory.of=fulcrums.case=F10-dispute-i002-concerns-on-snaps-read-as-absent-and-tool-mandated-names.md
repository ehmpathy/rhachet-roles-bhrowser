# F10 — dispute two 5.1 i002 peer concerns: HEADFUL snaps read as absent, and tool-mandated names outside the pr

## .the fork

the 5.1 execution peer round i002 raised 10 blockers and 13 nitpicks. all but these were fixed. two ask for a change the files do not need, or a change to files outside this pr.

| option | verdict | why |
|---|---|---|
| dispute each, with the cited source | **taken** | one reads extant snapshots as absent; the other names files the pr does not carry, under names a tool requires |
| concede and change them anyway | rejected | a duplicate HEADFUL snapshot in the start suite would pin the same output twice; a rename of `CLAUDE.md` breaks claude code's boot |

## .the two, with evidence

| concern | the ask | why it does not hold |
|---|---|---|
| behavior-intent-coverage blocker.1 (and arch-hazards-behavior nitpick.3) | snap HEADFUL ghost and shown start and stop, plus the invalid `--display`, absent Xvfb, and no-screen errors | each is snapped in `__snapshots__/browser.display.integration.test.ts.snap`: case1 [t0] ghost start, case13 [t0] shown start, case1 [t2] ghost stop, case12 [t5] shown stop, case17 stop with the Xvfb gone, case2 [t0] invalid `--display`, case4 Xvfb absent, case5 no screen. the reviewer's own text allows it: "if HEADFUL integration snapshots live in separate snap files, cite them". same class as F9 row 5 |
| ergo-friction-hazards nitpick.2 | lowercase `AGENTS.md` and `CLAUDE.md` | both sit under `.agent/.actors/`, untracked local actor boot files, not in this pr's diff of record. `CLAUDE.md` is the name claude code reads at boot; `rule.forbid.shouts` carves out names an external tool mandates |

## .rework

clean: a second snapshot is one `toMatchSnapshot` line; the actor files never ship.

## .risk — low

no credential, no prod write.

## .confidence — 90%

the snapshot names are checkable by grep. the actor files' scope rests on what the commander chooses to commit.

## .verdict

—
