# F8 · `--url` is "ambiguous" when more than one open tab contains it

## the fork

the wisher said `--url` should "failfast and list the candidates if ambiguous". what makes it
ambiguous?

- **A** — more than one open tab contains the `--url` fragment, even when `--tab` names one of
  them. fail fast, list every tab that contains it (index + url)
- **B** — only when `--tab` is omitted and `--url` would have to pick the tab
- **C** — A, but pass when `--tab` names one of the matches

## taken: A, and why

`--url` is a guard: "this tab is the page I mean". a fragment that matches two tabs (two nature
articles open at once) cannot prove which one the caller meant — a pass would let a citation land
on the wrong article. the cure is cheap: pass a longer fragment. and the candidate list serves the
mismatch case too: when `--tab` does not contain the fragment, the error lists the tabs that do.

B was rejected: `--url` today is verification only, never a selector (`browser.lib.sh:118`).
C was rejected: it passes exactly the case where the guard cannot tell.

## rework

clean — one count over the tab urls the check already reads.

## confidence: 70%, why low

"ambiguous" is one word; the wisher may have meant B. A is stricter, so a caller with two
same-site tabs must type a longer fragment than before.

## where

case=7 [t4] · case=8 · `case=_` U5, U6

## verdict

**ruled by the wisher, 2026-10-08: A.** the wisher answered *"yes"* and quoted this fulcrum's
choice: more than one open tab contains the fragment → fail fast, even when `--tab` names a match.
