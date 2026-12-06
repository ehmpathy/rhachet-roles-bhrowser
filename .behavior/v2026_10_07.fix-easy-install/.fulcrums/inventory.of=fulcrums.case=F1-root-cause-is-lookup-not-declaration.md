# F1 · root cause is the skill's package lookup, not an undeclared dep

## the fork

- **A** — do as #4 asks: declare `playwright` as a runtime dep of the role
- **B** — the dep is already declared; fix where the skills look for it

## taken: B, and why

`npm view rhachet-roles-bhrowser@0.1.0 dependencies` → `playwright: '1.60.0'`. the dep shipped in
719b29d. consumers still fail because the skills look playwright up from the **consumer's cwd**:
`npx playwright …` (browser.start.sh:179) and inline `node -e "require('playwright')"`
(browser.lib.sh:124, 403, 493, 553, 624). under pnpm a transitive dep is not hoisted into the
consumer's `node_modules`, so neither finds the role's copy. this repo shows the same shape:
`node_modules/playwright-core` is absent; it lives only under `node_modules/.pnpm/`.

## rework

clean — if the wisher still wants A as a belt-and-braces step, it is already done; no code to undo.

## confidence: 92%, why not higher

not yet reproduced end-to-end in a fresh pnpm consumer; the claim rests on node's module lookup
rules plus the #12 repro. execution must prove it with a hermetic consumer test.

## where

`1.vision.yield.md` § the root cause · case=2

## verdict

(awaited — fulcrum council)
