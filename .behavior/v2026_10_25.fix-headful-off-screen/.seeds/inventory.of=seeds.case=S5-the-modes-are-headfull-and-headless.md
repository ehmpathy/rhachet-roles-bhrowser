# S5 — the modes are headfull and headless

## .said

> and can we use --mode headfull instead of --mode HEADFUL

> headfull

> headless

> make em symmetric

## .settled

the `--mode` values are lowercase `headfull` and `headless`: same length, same `head` stem, so the pair reads as one. `headfull` is the canonical form, as given. the prior forms (`HEADFUL`, `HEADLESS`, `headful`) still parse, so no extant call breaks.

## .landed

| where | what |
|---|---|
| `get_mode_canonical` (`browser.display.lib.sh`) | casts any accepted form to `headfull` or `headless`; the `--mode` parse and the record read both use it |
| help, hints, refusals, briefs, tests, snapshots | `headfull` / `headless` throughout |
| `browser.start` case7 | the prior `HEADLESS` form still parses |
