# F14 — the ERR trap is the loud backstop for an unguarded command failure

## .the fork

a peer review (mech-failhides, i001) read two shapes as failhides:

- **A (taken)** — an unguarded command that fails (`rm -f` on a read-only fs, any non-zero exit)
  falls to the extant `set -euo pipefail` + `trap … ERR` → `_browser_failloud_handler`, which
  prints `💥 MalfunctionError: command failed` with skill, line, command, and exit code
- **B** — wrap each such command in its own check with a bespoke error

## .taken, and why at the time

A. every skill opens with `set -euo pipefail` and sources `browser.lib.sh`, whose first act is the
ERR trap (lines 14–16, unchanged since HEAD). so no unguarded failure is silent:

- the failed command's own stderr prints first (the trap does not swallow it)
- then the trap names the skill, the line, the command, and the exit code, under a qualified
  `💥 MalfunctionError:` header, and exits 1

B would add one bespoke branch per command for failures that already fail loud — branches the
`rule.require.fewer-paths-via-idempotency` pressure argues against.

the trap handler itself predates this wish and the wish never touched it; a redesign of it (e.g.
re-raise the inner class) is out of this wish's scope.

## .rework

clean. B is additive per site; a richer trap handler is one function.

## .confidence — 90%

low part: a trap message after a qualified inner error reads as two headers. it is loud, never
silent, which is what the failhide rule guards.

## .where

`src/domain.roles/playwright/skills/browser.lib.sh:14-38` (trap + handler) · every skill's
`set -euo pipefail` · cited by: mech-failhides i001 blocker.2, nitpick.4

## .verdict

open — for the council.
