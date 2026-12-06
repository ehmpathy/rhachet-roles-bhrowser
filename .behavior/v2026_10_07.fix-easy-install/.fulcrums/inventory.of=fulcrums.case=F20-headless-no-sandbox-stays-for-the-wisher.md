# F20 · HEADLESS keeps `--no-sandbox` in this wish; the wisher rules before the researcher rollout

## the fork

every HEADLESS start passes `--no-sandbox` (on `main` before this route). peer review i008
(r010 #4, graded `[nitpick][urgent]`) asks the wisher to rule, since the researcher role will
browse the open web through this browser.

- **A** — keep it here; the sandbox fix ships as its own change (dream
  `v2026_10_13.fix.headless-sandbox-off-only-when-required.md`)
- **B** — fix it in this wish: sandbox on, off only for root or a box without unprivileged user
  namespaces

## taken: A, and why at the time

ubuntu 24.04 ci runners restrict unprivileged user namespaces, so a sandboxed default may break
every ci start; the wish did not open the launch flags; and the flag predates this route, so
this wish adds no new exposure.

## rework

clean — the fix is additive (a guard around one flag, plus a ✋ on `No usable sandbox!`). no
caller hardens against the flag.

## confidence: 75%, why low

the harm is real (a renderer exploit runs unsandboxed) and the researcher rollout this wish
enables widens it. the wisher may judge the rollout should wait on B.

## where

`browser.start.sh` `HEADLESS_FLAGS` · dream above

## verdict

open — for the wisher at the fulcrum council.
