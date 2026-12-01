# F1 · exclude rhachet's subtree from dpdm

## the fork

`test:lint:cycles` fails on 7 cycles, all inside `rhachet@1.55.0` or packages only rhachet pulls in.
- A: one `.dpdmrc.yaml` entry `'\.pnpm/rhachet@'`, comment cites each cycle and the upstream issue (rhachet#729, open)
- B: declare rhachet a `peerDependency` too, same exclude
- C: no exclude; wait on an upstream rhachet release before this upgrade merges
- D: copy `rhachet-roles-ghlitch`, which excludes `domain-objects` + `helpful-errors` wholesale

## taken: A, why

- `rhachet` is declared only in `devDependencies`; `.dpdmrc.yaml`'s own policy allows one entry per third-party devDep with a cited cycle
- the regex is anchored to rhachet's pnpm dir, so our own prod pins (`helpful-errors@1.7.5`, `domain-objects@0.34.0`) stay checked. D would hide them: forbidden by `rule.forbid.dpdm-exclude-change`
- C stalls an upgrade on a repo we do not drive here
- B is a separate package-manifest question, out of upgrade scope

## rework: clean

drop one yaml entry once rhachet ships the fix. no ripple.

## confidence: 85%, why not higher

`src/` imports rhachet at runtime (`Role` construction), so a reviewer could argue rhachet is a de facto prod dep and the exclude hides a cycle a consumer meets. counter: this package never installs rhachet for a consumer; the consumer's own rhachet is the one that runs.

## where

`.dpdmrc.yaml` · upstream: https://github.com/ehmpathy/rhachet/issues/729 (open; it reports the same weave cycle and asks consumers to drop their `rhachet@` exclude once fixed, so A is the shape the upstream issue expects)

## verdict

open, for the human
