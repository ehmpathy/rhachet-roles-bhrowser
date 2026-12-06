# F2 · `--url` becomes a contains match

## the fork

- **A** — keep exact match (code + comment `browser.lib.sh:610`); fix the help text to say "exact"
- **B** — make it a contains match; the help text is already right

## taken: B, and why

the wish names it "the `--url` contains-check rejects a match" — it treats contains as the
contract. every help line across seven skills says "verify tab URL contains pattern". exact match
makes callers copy a full url, end slash and all, for a guard whose job is "is this the right
tab", which a stable url fragment answers.

## rework

clean — one comparison in `browser_verify_tab_url`, plus its tests.

## confidence: 85%, why not higher

contains is looser: `--url 'example.com'` also passes on `evil.com/?r=example.com`. the guard
protects against a wrong-tab slip, not an adversary, so the looseness looks acceptable — but the
original author chose exact on purpose (the comment says so).

## where

case=7 · case=8 · yield § evaluation

## verdict

**ruled by the wisher, 2026-10-07: B, extended.** verbatim: *"yeah contains is good for --url; it
should just fialfast and list the candidates if ambiguous"*. what "ambiguous" means here is a new
best guess — see F8.
