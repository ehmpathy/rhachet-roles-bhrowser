# F2 — how a live chrome moves between ghost and shown

## .the constraint

chromium binds to one X display at launch and cannot move to another while it lives. so "no restart, same cdp endpoint, same tabs" means chrome stays where it was born; only what his screen shows can change.

## .the options

| option | ghost | shown | keeps pid + cdp? | verdict |
|---|---|---|---|---|
| **A. mirror** | chrome on a per-session Xvfb | a window on his screen that mirrors that Xvfb, opened and closed on demand | yes, always | **best guess** |
| **B. native-at-start + mirror** | as A | `--display shown` at start = native host window (old behavior, no Xvfb); a ghost-born session turns shown via a mirror | yes for ghost-born; a native-born shown cannot turn ghost (exit 2) | strong peer |
| C. restart + profile restore | relaunch on Xvfb | relaunch on host | **no** — new pid, new endpoint, page state lost | rejected (I4) |
| D. chrome on his display, hidden | minimize / move off-screen via cdp `Browser.setWindowBounds` | restore bounds | yes | rejected (I1): a new tab or window still maps on his screen and can take focus — the #27 defect |
| E. xpra seamless from birth | chrome under an xpra server | `xpra attach` draws each chrome window natively on his screen | yes | strong peer of A; heavier dep, best fidelity (native windows, clipboard) |

## .A vs B — the wish pulls both ways

- A honors "turn a shown back to ghost, at any time" for every session; one mechanism. but its `--display shown` opt-in is a mirror, not "the old on-host window", and it needs Xvfb even for shown
- B honors "an explicit opt-in keeps the old on-host window" and "absent Xvfb → the host opt-in" literally. but a session born shown can never turn ghost, so `get` returns `shown` for two kinds of session with different powers

## .a consequence to weigh

under A, `browser.start --display shown` is sugar for a ghost start plus `browser.display set --to shown`; the start flag carries no power the switch lacks. under B, it carries the one power the switch cannot give (a native window). so A makes the wish's start-time opt-in redundant; B makes it essential.

a second cost of A: the old on-host window drew on the host gpu; under A every HEADFUL session, `shown` included, renders on Xvfb in software. a site that checks for a real gpu (webgl, canvas fingerprint) rejects a shown session too, so no tier reaches it. B keeps a gpu path for `shown`; this is the strongest case for B.

## .rework

dirty: the choice fixes the state model, the dependency set on his host, and what `shown` means in every later stone. after release it also fixes what `--display shown` does in a published skill (`rhachet-roles-bhrowser` is on npm; `aether-auctions/svc-aether-auctions` and a rhachet-roles-rhight crew tree patch 0.1.0), so a reversal then is a break for callers and the byhand briefs.

## .taken path

A: chrome always renders on its per-session Xvfb; `shown` is a mirror window onto it, opened and closed live; `--display shown` at start is a ghost start plus an immediate mirror.

## .risk — low

the guess touches no credential and no prod write. its costs are rework, recorded above. the mirror's credential hazard is F3's, and F3's invariant (owner-bound mirror only) holds it.

## .confidence — 55%

A by a small margin: one mechanism, every session switchable. low because it reinterprets one clause of the wish, and because it rests on a mirror tool I could not prove here (the probe was denied; see `appendix/probe.virtual-display.sh`).

## .verdict

best-guessed (director, 2026-10-26: risk regraded to low on the one scale; A stands as the taken path)
