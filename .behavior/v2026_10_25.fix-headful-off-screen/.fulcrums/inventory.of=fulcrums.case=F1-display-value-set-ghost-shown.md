# F1 — `--display ghost|shown`, ghost the HEADFUL default

## .the fork

one flag, one value set, three needs (focus never stolen · old on-host window by opt-in · headful on a host with no screen).

| form | verdict | why |
|---|---|---|
| `--display ghost\|shown`, default ghost | **taken** | the commander's own words; ghost covers no-screen hosts and focus at once |
| `--display virtual\|host` (#27) | rejected | names the mechanism, not his experience; a second vocabulary beside ghost/shown |
| `--display :N` (#26) | rejected | the caller picks a free display number, sessions collide, the flag exposes Xvfb |
| `ghost\|shown\|:N` | rejected | two meanings on one flag — the wish forbids it |
| two flags (`--display` + `--x-display`) | rejected | the wish forbids it |

## .rework

clean: a value rename in one parser and its help text.

## .risk — low

the flag and both values are the wish's, not guesses: "ONE `--display` flag", "the names ghost and shown are his: use them as given", and ghost as the HEADFUL default ("headful by default renders on a display the human cannot see"). the guess is only the rejection of `:N`. if that is wrong, `:N` can be added later as a third value without a break for any caller of ghost or shown. a wrong guess costs a rework, no shipped harm.

## .confidence — 90%

the open 10%: whether an explicit display number is ever wanted (e.g. a shared Xvfb a human already watches). no evidence of that need; wet-over-dry says wait.

## .verdict

—
