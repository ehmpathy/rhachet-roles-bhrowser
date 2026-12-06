# F19 · a profile lock from another host needs `--refresh`; one from this host clears itself

## the fork

chromium writes `profile/SingletonLock` as a symlink to `<host>-<pid>`. when no live chromium
holds it, `browser.start` died at launch with no cure named (peer review i008, r010 #1).

- **A** — clear every stale lock on a plain start
- **B** — clear an own-host stale lock on a plain start; refuse a foreign-host lock with a ✋ that
  names `--refresh`, and clear it under `--refresh`
- **C** — refuse every stale lock; always ask for `--refresh`

## taken: B, and why at the time

on this host the pid is checkable: no live holder means the lock is stale, so a clear is safe.
a foreign host's pid cannot be checked from here — a shared home over nfs may hold a live
chromium on that host. a clear there could corrupt a profile another box still writes. B asks a
caller to vouch once, with one copy-paste command, only where this box cannot know.

## rework

clean — one branch in `browser.start.sh` (`clear_stale_profile_lock`). clamps:
`browser.start` case7 [t0]–[t2]. A drops the branch; C drops the own-host clear.

## confidence: 85%, why low

the common foreign-host case is likely a container rerun on a mounted cache, where the lock is
always stale and B costs one extra command. the nfs case that justifies the refusal is rarer.

## where

`browser.start.sh` · `case=_` S20, S21

## verdict

open — best-guessed.
