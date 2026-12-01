## what

every job of a repo upgraded to declapract-typescript-ehmpathy@0.51.2 warns: "Node.js 20 is deprecated. The following actions target Node.js 20 but are being forced to run on Node.js 24".

the pins the template ships, seen on ehmpathy/rhachet-roles-bhrowser#55 (test run 46565962089, on every job):
- `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (v4)
- `actions/cache@0057852bfaa89a56745cba8c7296529d2fc39830` (v4), and `actions/cache/restore` at the same sha
- `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020` (v4)

`actions/checkout@` alone appears at 95 sites across the practices.

## why it matters

today github forces these onto Node.js 24, and the jobs pass. once github removes the Node.js 20 runtime, every job of every consumer fails at its first step: https://github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners/

## the shape of the fix

- bump each pin to the release that targets Node.js 24, still pinned to a full-length sha (as #599 requires)
- one place to bump, so the next runtime change is one edit, not 95
- clamp: a check that fails when a practice pins an action whose `action.yml` declares `using: node20`
