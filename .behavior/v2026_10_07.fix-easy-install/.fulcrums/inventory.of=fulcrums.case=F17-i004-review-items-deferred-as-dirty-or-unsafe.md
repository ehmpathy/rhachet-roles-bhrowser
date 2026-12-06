# F17 — peer review i004 items deferred as dirty or unsafe

## .the fork

peer review i004 (behavior-intent r010, arch-defects r011) raised 22 points. each was either
fixed in this round or deferred. this entry records the deferrals, since each is a judgment of
ripple cost the wisher may overrule.

## .taken, and why at the time

fixed in this round (safe + clean): `--url` exact match and same-url twins, the playbook
run-time error class, the cache hint, the `CACHE_DIR` cut, the network errno in the install
context, the require-stack cause line, env over js splice, SIGTERM before SIGKILL, the stop
lock, the session `.gitignore`, the readme upgrade note, `RHACHET_VERSION` + pinned pnpm in
the acceptance walk, the `--url` help text, three dead lib functions.

deferred, each with a dream:

| item | verdict | dream |
|------|---------|-------|
| cross-tree cdp port race | dirty — replaces the F9/F10 port model, needs a chromium spike | `dreams/v2026_10_13.fix.cdp-port-zero-closes-cross-tree-race.md` |
| `--no-sandbox` on every HEADLESS start (pre-extant) | unsafe — ubuntu 24.04 ci restricts userns; a sandboxed default may break ci | `dreams/v2026_10_13.fix.headless-sandbox-off-only-when-required.md` |
| one tab reader in ts; tab selection twice; five spawn copies | dirty — rewrites the tab path every snapshot skill shares | `dreams/v2026_10_13.refactor.one-tab-reader-in-ts.md` |
| eight untested paths (npm consumer, worktree add, lost state, …) | large — eight cases, two full installs; no defect known | `dreams/v2026_10_13.test.install-and-namespace-coverage-gaps.md` |
| ldd at install end, launch log bound, brief paths, start hint order | wide — opens briefs and the start contract the vision settled | `dreams/v2026_10_13.fix.install-and-docs-polish.md` |

## .rework

clean for each row: each dream is additive, and no caller hardens against the current shape.
the port-0 change is the largest; it deletes code rather than add a contract.

## .confidence, and why it is low

85%. the sandbox call rests on a recalled fact about ubuntu 24.04 apparmor userns limits, not a
ci run here; the coverage deferral rests on "no defect known", which is what tests exist to find.

## .where

`browser.start.sh`, `browser.lib.sh`, `browser.snapshot*.sh`, `.test/infra/browser.ts`,
`briefs/`.

## .verdict

open — for the fulcrum council.
