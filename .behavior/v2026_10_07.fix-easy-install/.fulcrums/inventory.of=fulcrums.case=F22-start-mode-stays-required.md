# F22 · `browser.start --mode` stays required, with no default

## .the fork

the 5.3 ergonomics review scored `browser.start` against `def.ergonomic`'s "defaults match the
common case". a bare `rhx browser.start` refuses (`✋ --mode required`, both values listed,
exit 2). the cure can take three shapes:

- **A** — keep `--mode` required (pre-extant)
- **B** — default to HEADLESS
- **C** — default by the box: HEADFUL where a display is set, HEADLESS where none is

## .taken — A, and why

- there is no single common case: a human at a desk wants a window to watch; a clone wants none.
  `def.ergonomic` asks for a default only where one case dominates
- the refusal costs one paste: it names both values and their exact commands
- the wish's outcome — "or, where it cannot self-provision, one copy-paste command" — holds: the
  nudge after install names `rhx browser.start --mode HEADLESS` verbatim
- B or C changes a pre-extant public contract; the wish does not ask for it

## .rework — clean

one branch in `browser.start.sh`'s mode check: set `MODE` from the default instead of the
refusal. C reuses the display probe case6 already runs (`DISPLAY` / `WAYLAND_DISPLAY`).

## .confidence — 80%, and why it is not higher

C is attractive: a clone on a headless box would just start, and a human at a desk would get a
window. it may be what "a browser that just starts" means to the wisher.

## .where

`skills/browser.start.sh` (the `--mode required` branch); clamp `browser.start` help, case6.

## .verdict

best-guessed. open for the wisher.
