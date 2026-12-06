# inventory.of=fulcrums

axis: `case` — occurrences, declared as they arise.

| case | title | rework | status | confidence |
|------|-------|--------|--------|------------|
| F1 | root cause is the skill's package lookup, not an undeclared dep | clean | best-guessed | 92% |
| F2 | `--url` becomes a contains match, not an exact match | clean | ruled: contains, + fail fast on ambiguity | 100% |
| F3 | the lookup fix spans every skill (inline `require`, `npx tsx`), not only `browser.start` | clean | ruled: every skill | 100% |
| F4 | chromium path comes from `chromium.executablePath()`, not a cache scan | clean | best-guessed | 88% |
| F5 | absent os libraries: name the cure, never auto-run it | clean | ruled: detect now | 100% |
| F6 | cross-repo cdp port collision: flag + dream, do not fix in this wish | clean | ruled: reversed — fix here, per tree (F9) | 100% |
| F7 | `browser.start` never installs chromium; it nudges to `browser.install` | clean | ruled | 99% |
| F8 | `--url` is ambiguous when more than one open tab contains it | clean | ruled | 100% |
| F9 | browser namespace = (git tree root, session), auto-detected; port walks past a foreign holder | clean | ruled | 100% |
| F10 | a namespace owns a browser via its profile holder (`SingletonLock` pid + its cmdline), not via its state file | clean | best-guessed | 90% |
| F11 | `tsx` moves to runtime `dependencies` (q9), since playbooks need a loader at run time | clean | best-guessed | 85% |
| F12 | the always-on `--updateSnapshot` in `package.json` test scripts is deferred to its template, not fixed here | dirty | best-guessed | 90% |
| F13 | outside a git tree, the cwd is the namespace root (not a fail-fast); a broken repo fails loud | clean | answered by the approved vision (contract row 2) | 95% |
| F14 | the ERR trap is the loud backstop for an unguarded command failure | clean | open — disputed in peer review i001 | 90% |
| F15 | a failed chromium download is a malfunction (exit 1), not a constraint | clean | open — disputed in peer review i001 | 88% |
| F16 | peer claims refuted by cited evidence (i001) | clean | open — disputed in peer review i001 | 92% |
| F17 | peer review i004 items deferred as dirty or unsafe, each with a dream | clean | open | 85% |
| F18 | `--url` passes the ambiguity guard when it is the tab's full url, or when rivals share that url (narrows F8) | clean | open — for the wisher | 80% |
| F19 | a profile lock from another host needs `--refresh`; one from this host clears itself | clean | best-guessed | 85% |
| F20 | HEADLESS keeps `--no-sandbox` in this wish; the sandbox fix ships apart | clean | open — for the wisher | 75% |
| F21 | `browser.action` with 2+ tabs open requires `--url`; a lone tab runs bare | clean | best-guessed | 80% |
| F22 | `browser.start --mode` stays required; no HEADLESS or display-aware default | clean | best-guessed — open for the wisher | 80% |
| F23 | 5.3 i001 nitpicks held as designed (storage key, playwright await names, url headers, candidates leaf) | clean | open — for the council | 85% |
| F24 | refusal bodies (flat vs tree) converge on one layout in their own wish; ts side moved to the flat majority now | dirty | open — for the wisher | 80% |
| F25 | 5.3 i002 nitpicks held as designed (pack scope, chromium revision, path labels, tab/port masks, none vs unknown) | clean | open — for the council | 85% |

gaps: none known. entries: one file per row, `inventory.of=fulcrums.case=F$n-$slug.md`.
