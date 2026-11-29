# F5 — the display state record

## .the fork

| form | verdict | why |
|---|---|---|
| `$SESSION_DIR/display.json` — `{ display, xvfb: { num, pid, madeBy }, mirror: { pid } \| null }` | **taken** | stop and get read one file; stop kills only pids this session made (I3) |
| `$SESSION_DIR/display.mode` (#27) | rejected | one word cannot hold the Xvfb pid and the mirror pid that stop must kill |
| no record; find processes by display number | rejected | could kill an Xvfb another session or a human owns |

## .rework

clean: a file shape internal to the skills.

## .risk — low

`display.json` lives in `$SESSION_DIR` under `.cache/` and is read only by the skills themselves; no caller or other repo reads it. a wrong shape costs a rework of internal code. the chosen form is the one that protects data: stop kills only pids this session recorded, never an Xvfb found by display number (the rejected form, which could kill another owner's process).

## .confidence — 80%

## .verdict

—
