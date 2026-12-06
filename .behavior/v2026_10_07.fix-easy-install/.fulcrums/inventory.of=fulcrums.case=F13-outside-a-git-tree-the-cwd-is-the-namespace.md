# F13 · outside a git tree, the cwd is the namespace root

## the fork

the namespace is (git tree root, session) (F9). a skill run outside any git tree has no tree root.

- **A** — key the namespace on the cwd (`$PWD`), the same root every skill used before this wish
- **B** — fail fast: `✋ ConstraintError: not inside a git tree`, with a hint to `cd` into a repo

## taken: A, and why

- the approved vision's contract names it: "outside git, the physical cwd (F9)"
- A gives a box with no tree a defined, deterministic namespace rather than an error
- a role is enrolled into a repo (`rhachet roles link`), so the branch is rare; A costs one `||`
- A is not a compat shim: no old state dir or old port is read. the cwd is simply the only root on
  hand

## rework

clean — swap the `|| root="$PWD"` in `browser_get_tree_root` for a `ConstraintError`. no caller
shape changes.

## confidence: 95%, why not higher

- B is the stricter pit of success (a robot in `/tmp` would get a namespace it did not mean to
  make), and the vision named A in one clause, never argued it
- no test exercises the branch

## where

`browser.lib.sh` § `browser_get_tree_root` · found in self review `has-pruned-backcompat`

## verdict

answered by the approved vision, so never a true fork: `1.vision.yield.md` § the contract, row 2 —
"outside git, the physical cwd (F9)". the row stays on record so the wisher can still overrule it.
