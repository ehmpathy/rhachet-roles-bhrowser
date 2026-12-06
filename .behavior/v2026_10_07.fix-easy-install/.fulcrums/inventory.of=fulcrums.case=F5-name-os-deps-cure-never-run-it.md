# F5 · absent os libraries: name the cure, never auto-run it

## the fork

- **A** — `browser.start` runs playwright's os-deps install on its own
- **B** — detect the launch failure, name the absent library, print the cure

## taken: B, and why

the os-deps install needs root (apt). a skill that silently escalates to sudo violates
`rule.require.safe-by-default`. a clone usually cannot sudo anyway. the wish allows "one
copy-paste command" where self-provision is not possible.

## rework

clean — an error-path addition only.

## confidence: 90%, why not higher

this cell is not named by any seed; it is a gap the decomposition surfaced (S3/S5). the wisher
may prefer to defer it. a simpler shape exists for the blueprint: capture chromium's stderr and
print its tail plus the os-deps cure, rather than parse stderr for library names.

## where

case=4

## verdict

**ruled by the wisher, 2026-10-07: B, now.** verbatim: *"detect missing libs now too."*
