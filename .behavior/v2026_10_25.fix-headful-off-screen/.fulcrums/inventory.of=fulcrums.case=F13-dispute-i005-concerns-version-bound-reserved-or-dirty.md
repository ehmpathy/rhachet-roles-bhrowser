# F13 — dispute 5.1 i005 concerns that are version-bound, reserved elsewhere, or dirty

## .the fork

the 5.1 i005 round (r2, r10, r11) raised 25 points. most were real and are fixed in place, each with a test: the briefs' shown start, the already-active hint, the interrupt trap, stop by ownership, curl bounds, session-dir pid guards, the live shown read, the dbus door, the `set` failure paths, an `rhx` smoke, a readme line, a proof-3 checklist. the rest ask for a call this stone does not own, a guard against a tool version this repo pins, or a refactor too wide to ride along.

| option | verdict | why |
|---|---|---|
| dispute each, with where its call lives | **taken** | each is owned by 5.3, the commit, the dream, or a pinned tool version |
| concede and do them here | rejected | the refactors touch every browser skill; the proofs need the commander's grant; the version guards trade a loud failure for a guess |

## .the concerns, with where each call lives

| concern | the ask | where its call lives |
|---|---|---|
| r10 #8a | mirror readiness greps x11vnc's per-client log phrase; another x11vnc version would fail every shown start | the phrase is x11vnc 0.9.16's, the version debian and ubuntu ship and ci installs. a version that drops it fails **loud**: exit 1, the x11vnc log tail, and a rollback, never a silent hang. a looser match (any client line) would pass a client that has not yet authenticated |
| r10 #8b | `rollback_shown_start` and `stop_launch` leave `mirror.passwd` behind | **refuted**: both call `browser_display_stop_mirror`, which runs `rm -f "$MIRROR_PASSWD_FILE"` (`browser.display.lib.sh:361`) |
| r10 #8c | `x11vnc -storepasswd "$password"` puts the password in argv for a few ms | x11vnc offers no stdin form for `-storepasswd`; to write the vnc des file by hand adds a crypto codec to this repo. the exposure is milliseconds, to a local user, of a password that only opens a `-localhost` port bound to the owner's session; the file it writes is 600 |
| r10 #8d | a root host has no `--no-sandbox`; the hint would say `install-deps` | no host the wish names runs as root (the grove forbids sudo; his desktop runs as him). `--no-sandbox` weakens every session to serve a host not in scope. a root launch still fails loud, with chromium's log tail, which names the sandbox |
| r10 #9 · r11 settings | the deleted tracked `.claude/settings.json`, `package.json`, lock, keyrack split | the commander's first ask (repair the boot install) owns them. no stone has asked for a commit; at commit time each file is staged by name, and the `.claude/settings.json` deletion (an enroll artifact) stays out. the yield records the rule |
| r10 #10 | proofs 1–3 owed; grove identity open | the 5.3 verification stone owns them. proofs 2 and 3 need the commander's grant on his desktop; the yield carries a proof-3 checklist |
| r11 A | lib ops `exit`, so callers pass `hint=` and `rollback=` | **dirty**: the same return-1 reshape is owed by every `browser_*` op across the skills; caught in the dream as part of the zero-diff piece |
| r11 B | `stop_launch` as "stop chromium, then teardown" | **dirty** for the same reason; the dream holds it under D1. its cited divergence (`mirror.passwd`) does not exist, see r10 #8b |

## .rework

clean for every row but r11 A/B, which are dirty (every browser skill) and caught as `dreams/v2026_10_26.fix.browser-skills-session-teardown-and-error-helper.md`, now split into a zero-diff piece and an output-diff piece.

## .risk — low

no credential, no prod write.

## .confidence — 80%

the version and root rows rest on the hosts the wish names; a host outside that set would change them. the scope row rests on my read that the install repair is the commander's, not on a word from him about the pr split.

## .verdict

—
