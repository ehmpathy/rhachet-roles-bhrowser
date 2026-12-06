# F6 · cross-repo cdp port collision: flag, do not fix in this wish

## the fork

- **A** — fold the repo root into the cdp port hash now, so two repos on session `default` get two ports
- **B** — verdict the cell, catch a dream, and leave the fix to its own wish

## taken: B, and why

found by the concurrency axis a peer reviewer asked for (cell S11). `browser_cdp_port` derives
the port from the session name alone (`browser.lib.sh:198-202`), while the state dir is
cwd-relative (`browser.lib.sh:80-83`). two clones in two repos on one host, both on session
`default`, get one port; the second's cdp probe answers with the first's browser.

real and likely sharp — but not an install-path defect, and the fix changes port derivation for
every caller, beyond what this wish came for. that fails the SAFE test
(`rule.always.fix-forward-under-scouts-honor`), so it defers, with a dream.

## rework

clean — if the wisher wants it in, it is one transformer change plus a test; no other part of
this vision depends on it.

## confidence: 75%, why low

the failure mode is read from code, not reproduced. the researcher-clone parallelism on one host
may make this more urgent than an install fix; only the wisher knows how often clones share a box.

## where

`1.vision.experience.case=_.md` S11 · `dreams/v2026_10_07.fix.cdp-port-collides-across-repos.md`

## verdict

**ruled by the wisher, 2026-10-07: A, widened — reversed.** verbatim: *"and fix the host here
too"* · *"we should autodetect different repos and namespace them automatically"* · *"tree level
evel, the same repo may have different trees"*. the fix lands in this wish, keyed per git
worktree, not per repo. the shape is a new best guess — see F9. the dream is retired: the work is
no longer deferred.
