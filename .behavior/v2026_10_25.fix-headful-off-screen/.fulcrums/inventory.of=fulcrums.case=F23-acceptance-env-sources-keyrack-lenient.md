# F23 — the acceptance env sources keyrack lenient, as the integration env does

## .the fork

the first acceptance test made the acceptance job run its env file for the first time. `jest.acceptance.env.ts` sourced keyrack `strict`, and the job exited 2: `ehmpathy.test.OPENROUTER_API_KEY` absent. that key is the review brain's, extended into `.agent/keyrack.yml` by an enrolled role; no acceptance test reads it.

- **A (taken)**: source `lenient`, as `jest.integration.env.ts` already does. a test that needs a key fails fast on its own, with a ConstraintError and hint
- **B**: a human adds `OPENROUTER_API_KEY` as a ci secret, so strict passes. it grants ci a paid key no test uses
- **C**: narrow the keyrack so the test env names only test keys. a change to how roles extend the keyrack: rhachet's contract, not this repo's

## .why A

it matches the repo's own integration env, needs no credential, and keeps every key a test needs fail-fast at the test.

## .rework

clean: one word in one file.

## .confidence — 85%

the doubt: `jest.acceptance.env.ts` may be a declapract-managed file; an upgrade could restore `strict`. if so, the cause belongs upstream (the env should not demand a role's dev-tool key), and a reseed is owed.

## .where

`jest.acceptance.env.ts`.

## .verdict

—
