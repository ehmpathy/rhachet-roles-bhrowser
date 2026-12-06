# F3 · the lookup fix spans every skill

## the fork

- **A** — fix only `browser.start` (the seeds name it)
- **B** — fix every place a skill reaches for playwright or tsx from the consumer's cwd

## taken: B, and why

the wish's outcome is "a browser that just starts" **and** a researcher that then cites through
it. the five inline `require('playwright')` calls in `browser.lib.sh` and every `npx tsx` call
share F1's defect: they look up from cwd. fix `browser.start` alone and the clone gets a live
browser, then dies on its first `browser.snapshot`. also: `tsx` is a **devDependency** of the
role, so `npx tsx` in a consumer without tsx fails the same way under pnpm.

## rework

clean — the fix is one helper (look up from the skill's real dir) applied at each call site.

## confidence: 80%, why not higher

it widens the diff past the five seeds. whether `tsx` should move to `dependencies` or the skills
should ship compiled `.js` is a blueprint call this vision does not settle.

## where

yield § the root cause · yield § open questions

## verdict

**ruled by the wisher, 2026-10-07: B.** verbatim: *"yes, apply the fix to all."*
