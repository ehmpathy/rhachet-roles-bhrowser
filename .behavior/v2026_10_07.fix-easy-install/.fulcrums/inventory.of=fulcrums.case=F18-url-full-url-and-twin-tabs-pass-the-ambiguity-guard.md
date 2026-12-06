# F18 · `--url` passes the ambiguity guard when it is the tab's full url, or when rivals share that url

## the fork

F8 ruled A: more than one open tab contains `--url` → fail fast, even when `--tab` names a match.
the literal form of A refuses two calls that name exactly one page:

- `--url` is the selected tab's **full url**, and another tab's url extends it
  (`…/surf-spots` vs `…/surf-spots-north`)
- every tab that contains `--url` holds the **same url** as the selected tab (two copies of one page)

the ambiguity hint's own retry is the selected tab's full url. so under literal A, the prefix case
loops: the hint prints a retry that fails the same way, a forbidden cell (X2).

- **A, literal** — refuse both. the hint must then name a fragment no other tab holds, which may not
  exist (a full url that is a prefix of another has no longer unique form)
- **A, refined** — pass both: an exact full-url match names one page; same-url twins are one page.
  every other multi-match still fails fast

## taken: A, refined, and why at the time

F8's motive is *"the guard cannot prove which tab the caller meant"*. a full url names one page,
and twin tabs hold one page, so a citation cannot land on the wrong article in either case. the
refinement keeps the motive and removes the loop the literal form forces.

## rework

clean — two accept branches in `browser_verify_tab_url` (`browser.lib.sh`), clamped by
`browser.snapshot` case3c t0, t1. a revert deletes them and the clamps, and the ambiguity hint
must then print a different retry than the full url.

## confidence: 80%, why low

the wisher ruled F8 in the words *"even when `--tab` names a match"*; this narrows that verdict
without a question to the wisher. it matches the wisher's motive, yet the driver narrowed a ruled call.

## where

`browser.lib.sh` `browser_verify_tab_url` · `case=_` U8, U9, X8 · case=12 [t2], [t3]

## verdict

open — for the wisher at the fulcrum council.
