# rule.require.snapshot-latest-tab

## .what

when you diagnose issues, snapshot the latest (most recently opened) tab first. find it by its
url, never by its index.

## .why

- navigation often opens new tabs
- popups and oauth flows spawn tabs
- the action that failed likely happened in the newest tab
- `--focused` gets the human-focused tab, but automation may be in another

## .tab index is not open order

`--tab N` is a position in the browser's tab list. that list is not open order: a new tab need
not land last, and `-1` names the last position, not the newest tab. so the newest tab is the
one whose url you expect, read from `browser.describe`. `--url` then proves you hold it.

## .pattern

```bash
# first: see all tabs, and spot the one whose url the failed step led to
browser.describe --session $SESSION
# output shows: tab 0 (callback page), tab 1 (original site), tab 2 (oauth popup)

# snapshot the newest tab by the index describe printed for its url
# --url names a path only that tab holds; a bare domain fails as ambiguous once a second tab of the site opens
browser.snapshot --session $SESSION --tab 0 --url 'expected-url.com/auth/callback'

# if that's not the issue, work backwards through the flow
browser.snapshot --session $SESSION --tab 2 --url 'oauth-provider.com/authorize'
```

a `--url` that misses names every tab that holds the fragment, so a wrong index costs one retry.

## .common scenarios

### oauth flow

```
user clicks "login with google"
  │
  ├─ original site (awaited)
  └─ google oauth (active)
       │
       └─ callback page (final result)
```

snapshot the callback page first — that's where the result is.

### file download

```
user clicks "download"
  │
  ├─ original page
  └─ download initiated (may close)
```

### popup blocked

```
action opens popup
  │
  └─ popup blocked notification
       (no new tab created)
```

## .antipattern

```bash
# 🚫 trust an index to mean "newest"
browser.snapshot --session $SESSION --tab -1 --url 'example.com'
# -1 is the last list position; the popup may sit at tab 0
```

## .enforcement

diagnose navigation issue without check of latest tab = blocker

## .see also

- `browser.describe.sh` — list all tabs with their urls
- `rule.require.snapshot-before-debug.md` — snapshot first
