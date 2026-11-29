# F9 — dispute five 5.1 i001 peer concerns that contradict the wish, a booted rule, the files, or ask for a dirty ripple

## .the fork

the 5.1 execution peer round i001 raised 21 blockers and 16 nitpicks. most were real and were fixed. five ask for a change that would break the wish, break a booted rule, or ripple far past this pr, or they read the files wrong.

| option | verdict | why |
|---|---|---|
| dispute each of the five, with the cited source | **taken** | each fix would either undo the wish, violate a rule the repo enforces, or rename ~670 call sites unrelated to the wish |
| concede and change them anyway | rejected | the change has no right form here, or its right form is a separate pr |

## .the five, with evidence

| concern | the ask | why it does not hold |
|---|---|---|
| arch-hazards-behavior blocker.4 | require `--display` on HEADFUL, or warn, since the default moved from a host window to ghost | the wish: "headful by default renders on a display the human cannot see". F1 settled `ghost` as the default. a required flag breaks every extant `--mode HEADFUL` call; a warn line on every start is noise for the default. the change is announced in `--help`, the start output (`display: ghost (on no screen)` + `to show it: ...`), the byhand brief, and the pr's compat-break list |
| ergo-friction-hazards nitpick.2 | swap `💥` in the `MalfunctionError` header for a nature emoji | `rule.require.qualified-error-headers` (mechanic, booted): "`💥 MalfunctionError:` ... wrong glyph for the class = blocker". the glyph is mandated |
| arch-smell-scopeleaks blocker.1, blocker.2, nitpick.1 | named inputs, one operation per file, and sanctioned verbs across `.test/infra/browser.ts` | the module, its single-string args, and its verbs predate this branch (main holds them). the fix renames ~670 call sites in every browser suite. dirty; caught as a dream (`v2026_10_26.fix.browser-test-infra-one-op-per-file`). the one 2-arg form this branch added, `skillNoThrow(cmd, envOverride)`, is the `(input, options)` shape of `rule.require.input-options-pattern`, now typed as `SkillEnvOverride` |
| behavior-intent-coverage nitpick.1 | keep the cdp wait at 3s until measured | measured here: a cold headful start on Xvfb answers well inside 3s (yield, research 10). the 15s bound only caps a hang; a healthy start returns as soon as the port answers, and a dead chromium ends the wait at once. the grove (proof 1) is a cold cloud host, unmeasured; a 3s cap there would risk the very #25 false failure this wish fixes |
| ergo-friction-hazards blocker.2 | snap HEADFUL ghost and shown start output; "only HEADLESS is snapped" | both are snapped in `__snapshots__/browser.display.integration.test.ts.snap`: case1 [t0] (ghost start, `display: ghost (on no screen)` + `to show it`) and case13 [t0] (shown start, `display: shown (on your screen)` + `to hide it`). the reviewer read the start, lifecycle, and journey snapshots, not the display one |

## .rework

clean: each is a revert or a doc edit, should the commander rule the other way. the one dirty item (the test infra rename) is deferred with its dream.

## .risk — low

no credential, no prod write. if a dispute is wrong, the cost is a later pr: a flag default, a glyph, a bound, a rename.

## .confidence — 85%

the glyph and the snapshot evidence are certain. the ghost default rests on F1 (90%). the 15s bound is a judgment on an unmeasured grove.

## .verdict

—
