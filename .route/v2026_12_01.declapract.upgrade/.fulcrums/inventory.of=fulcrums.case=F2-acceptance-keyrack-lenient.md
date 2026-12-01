# F2 · acceptance keyrack: lenient, against the template's strict

## the fork

the template's `jest.acceptance.prepare.ts` sources keyrack `strict`; the run stops on `OPENROUTER_API_KEY`, a reviewer-skill key no bhrowser suite reads.
- A: `mode: 'lenient'` here, reason in a comment; template fix already asked upstream (declapract-typescript-ehmpathy #880, #872, #850, all open)
- B: keep strict; ask a human to fill `OPENROUTER_API_KEY` for `ehmpath/test`
- C: drop the role extends from `.agent/keyrack.yml`

## taken: A, why

- main ran lenient on purpose, with a recorded reason; the template change dropped the reason, not the need
- integration already sources lenient (`useKeyrack` default); A makes the two suites agree
- B fills a secret only to satisfy a check, and every new role key repeats the ask
- C breaks the role skills that need those keys

## rework: clean

one argument on one line. declapract may restore `strict` on the next upgrade, which is why the upstream fix matters.

## confidence: 88%, why not higher

raised from 80%: three open upstream issues name this same gap, and #880 records that `helpful-errors` took this same local fix on 0.51.1. so the call matches the org's own diagnosis. the residual doubt follows

strict fails fast on a locked keyrack; lenient defers that to the first test that reads a key. for bhrowser no test reads one today, so the loss is small, but the template author chose strict deliberately.

## where

`jest.acceptance.prepare.ts:46-50`

## verdict

open, for the human
