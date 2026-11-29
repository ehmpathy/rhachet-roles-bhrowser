# F16 — the enrolled actor's dirs read red in local unit and lint: ignore them here, and reseed the cause to rhachet

## .the fork

5.3's full gates read red locally on two counts, both from rhachet's enrolled actor, not from this repo's source:
- unit: jest's `**/*.test.ts` entered `.agent/.actors/actor.via.repo=ambient/brain/.claude/plugins/.../tests/`; 6 of 7 suites there failed to import a `claude-code` submodule
- lint: depcheck reported one absent dependency, `claude-code`, from a file under `./.claude/plugins/...`

ci never holds those dirs (untracked), so ci read neither.

| option | verdict | why |
|---|---|---|
| ignore both dirs in `jest.unit.config.ts` (`testMatch` negations, beside `.yalc`) and `.depcheckrc.yml` (`ignorePatterns`); reseed the cause to rhachet's enroll and the declapract template | **taken** | two lines, safe and clean: neither dir is repo source, the same as `.yalc`. the gates read green now. the reseed carries the cause, so every enrolled repo gets the fix and a declapract upgrade keeps it |
| reseed only, and leave the local gates red | rejected | the 5.3 gate demands green; a red that every local run shows trains a reader to ignore red |
| reseed only, prove green with scoped runs | rejected | a scoped run proves the repo, but the stock commands still read red |

## .rework

clean: drop the four lines once the declapract template carries them.

## .risk — low

no credential, no prod write. ci unaffected either way.

## .confidence — 85%

the doubt: a `declapract upgrade` may revert both config files, and the red returns until the template carries the ignores. the dream names that.

## .where

`jest.unit.config.ts`, `.depcheckrc.yml`; `.dream/v2026_10_27.reseed.actor-dirs-scanned-by-repo-tools.md`, linked from `dreams/`.

## .verdict

—
