# F7 · `browser.start` never installs chromium; it nudges to `browser.install`

## the fork

- **A** — `browser.start` composes `browser.install` when chromium is absent (one command, an
  unprompted ~150mb download)
- **B** — `browser.start` fails fast when chromium is absent and prints the one copy-paste command,
  `rhx browser.install`

## taken: B, by the wisher

the vision first took A (q3, "no manual install step"). the wisher reversed it. verbatim: *"no,
browser.start should not install, it should nudge to use the browser install skill intead."*

the wish's outcome allows this branch: "a live browser with no manual install step — **or**,
where it cannot self-provision, one copy-paste command that does". the wisher picks the second
branch for every case. gains: no silent large download inside a command named "start", no
network or disk failure inside `browser.start`, one provisioner with one owner.

## rework

clean — `browser.start` loses the provision path; the S·C axis moves wholly to sub-space I.

## confidence: 99%, why

a direct wisher verdict. the 1% is the exit code: absent chromium reads as caller-fixable
(`✋ ConstraintError`, exit 2) — the caller runs one command, then retries.

## where

case=1 · case=3 · case=4 · case=10 · `case=_` S4–S7 · yield § contract

## verdict

**ruled by the wisher, 2026-10-07: B.**
