# F9 · the browser namespace = (git tree root, session), detected automatically

## the fork

how does a skill tell two trees apart, with no flag from the caller?

- **A** — key on the physical git tree root (`git rev-parse --show-toplevel`, then `realpath`);
  outside git, the physical cwd
- **B** — key on the repo (remote url or common git dir) — the same repo's trees share
- **C** — key on cwd as-is

## taken: A, and why

the wisher: *"tree level evel, the same repo may have different trees"* — so B is out. C is
today's behavior for the state dir (`.cache/` under cwd, `browser.lib.sh:80-83`), and it splits
one tree into many namespaces when a clone runs a skill from a subdir. A gives one namespace per
tree, from any subdir, and two namespaces for two worktrees of one repo.

both halves of the namespace move to the key:

- **state dir** — anchored at the tree root's `.cache/browser.$session/`, never cwd's
- **cdp port** — derived from hash(tree root + session), not session alone
  (`browser.lib.sh:198-202`). if the derived port is held by a browser outside this namespace,
  `browser.start` walks to the next free port and records it in the state file; every other skill
  reads the endpoint from the state file, never re-derives the port

## how a tree knows its port

- **derived** — port = 9222 + hash(physical tree root + session) % 778. any skill in the tree
  computes the same number, from any subdir, with no lookup
- **recorded** — `browser.start` writes the port it actually bound (derived, or walked past a
  foreign holder) into `<tree root>/.cache/browser.$session/`. every other skill reads the state
  file first; the hash is only the first guess for `browser.start`
- **ownership** — a port belongs to a tree iff that tree's state file names it. a listener on the
  derived port that no state file of this tree names is foreign → walk
- **deterministic walk** — the order is fixed: derived, +1, +2, … the first free port wins
- **recovery** — `browser.start` launches chromium with `--user-data-dir` inside the tree's
  `.cache/`. if a state file is lost, a skill re-scans the walk order and claims only the browser
  whose launch flags (cdp `Browser.getBrowserCommandLine`) name a profile dir in its own tree
- **visible** — `browser.start` and `browser.describe` print `tree`, `session`, and `port`
  together, so a human maps tree → port at a glance

## rework

clean — one transformer for the namespace key, used by `browser_init_session` and
`browser_cdp_port`; the port walk is an addition inside `browser.start`.

## confidence: 75%, why low

- the port walk is a guess at the shape; a fail-fast on a held port is the simpler peer
- a browser started before this change keeps its old port and cwd state dir; the first run after
  upgrade will not see it (an orphan chromium until reboot or `pkill`). acceptable for a 0.x role,
  but it is a behavior change the release notes owe

## where

case=11 · `case=_` S8–S12 · `dimensions` § T · yield § contract

## verdict

**ruled by the wisher, 2026-10-08: A, with the port walk.** asked "if those two guesses are fine"
(F8, and the held-port walk here), the wisher answered *"yes"*. asked again on 2026-10-09 with
the fail-fast peer laid beside it, the wisher chose: *"Walk, found via state file"*.
