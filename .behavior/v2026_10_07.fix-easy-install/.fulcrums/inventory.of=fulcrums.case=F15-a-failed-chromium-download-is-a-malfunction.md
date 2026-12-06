# F15 — a failed chromium download is a malfunction (exit 1), not a constraint

## .the fork

- **A (taken)** — `browser.install`'s download failure: `💥 MalfunctionError: chromium download
  failed`, exit 1, hint names network / proxy first, then `rhx browser.install`
- **B** — classify per error text: some network failures → `✋ ConstraintError`, exit 2
- the filesystem cases are already split out: unwritable or full cache → `✋ ConstraintError`, exit 2

## .taken, and why at the time

A. `rule.require.exit-code-semantics` lists **network timeout** and **unexpected api response**
under malfunction (exit 1: "may be transient, retry might help"), and bad input / absent config
under constraint (exit 2). a download that cannot reach the host is the network case by name.

- the caller has no input to fix: the command was correct
- a retry may well succeed (flaky link, host blip), which is exit 1's exact promise
- the hint still names the network / proxy first, so a box behind a broken proxy learns its cure

B would parse playwright's free-text download errors (DNS, proxy, TLS, reset) into two classes — a
brittle map onto a third party's message text, for a split the rule already settles.

## .rework

clean. B is one more `grep` branch above the download-failure block.

## .confidence — 88%

low part: a box with a permanently wrong proxy is caller-fixable, and exit 1 tells an automated
caller "retry". the hint covers a human; an automation would retry in vain.

## .where

`src/domain.roles/playwright/skills/browser.install.sh` (download-failure block) · proven by
`browser.install` case3b · cited by: mech-failhides i001 blocker.5

## .verdict

open — for the council.
