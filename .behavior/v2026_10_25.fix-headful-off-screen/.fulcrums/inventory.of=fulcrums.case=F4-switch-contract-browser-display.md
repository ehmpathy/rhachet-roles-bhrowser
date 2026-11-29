# F4 — the switch contract: `rhx browser.display get|set --to`

## .the fork

| form | verdict | why |
|---|---|---|
| `rhx browser.display get --session S` · `rhx browser.display set --session S --to ghost\|shown` | **taken** | one noun shared with `browser.start --display`; mirrors `browser.session get\|set\|del` |
| `rhx browser.show` / `rhx browser.ghost` | rejected | two skills for one state; no read |
| `rhx browser.start --display shown` on a live session | rejected | start would mean two things (launch vs switch) |

## .rework

clean before release: a skill name and a flag name. after release, a rename breaks each caller (clones, briefs, consumer repos), since the names are my invention in a published package, not the wish's words. the merge waits on the commander review, which is where a wrong name is cheapest to catch.

## .risk — low

the names touch no credential and no prod write. their cost if wrong is rework, recorded above.

## .confidence — 75%

`--to` vs `--display` for the set value is a coin; `--to` reads better after `set`.

## .verdict

best-guessed (risk regraded to low on the director's one scale, 2026-10-26)
