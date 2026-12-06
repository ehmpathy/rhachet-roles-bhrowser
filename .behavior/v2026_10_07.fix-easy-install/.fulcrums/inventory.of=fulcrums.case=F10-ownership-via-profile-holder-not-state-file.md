# F10 · a namespace owns a browser via its profile holder, not via its state file

## the fork

F9 ruled the walk and the state file. it left the ownership proof as a guess: *"a port belongs to
a tree iff that tree's state file names it"*, with recovery via cdp
`Browser.getBrowserCommandLine`. how does a skill prove a live browser is this namespace's?

- **A** — the state file names the port; recovery asks each walked port for its command line over cdp
- **B** — the profile holder: chromium's `SingletonLock` in `<namespace>/profile/` names the
  holder pid; that pid's own `/proc/$pid/cmdline` must carry `--user-data-dir=<this profile>`;
  its `--remote-debugging-port=N` is the port, and N must answer cdp
- **C** — chromium's `DevToolsActivePort` file in the profile

## taken: B, and why

- C was built first and failed: chromium writes no `DevToolsActivePort` for a fixed
  `--remote-debugging-port`. a second `browser.start` then saw no live browser and reaped it
  (lifecycle case2 caught it)
- A trusts a file that can go stale or vanish, and its recovery walks up to 100 ports over http
- B reads only local, kernel-backed facts. it survives a lost state file, needs no port scan, and
  the same pid drives `browser.stop` and the orphan reap in `browser.start`
- the port is read unanchored from the cmdline: chromium rewrites its process title, so its args
  may arrive space-joined, not NUL-split

## rework

clean — `browser_get_owned_port` and `browser_get_profile_holder_pid` in `browser.lib.sh`; no
caller shape changes.

## confidence: 90%, why not higher

- linux-only (`/proc`). macOS has no `/proc/$pid/cmdline`; the role targets linux clones and ci
  today, but a mac human would lose ownership detection
- a pid reused by an unrelated process is refused by the cmdline check, but a reused pid that is
  itself a chromium on the same profile path is indistinguishable — and is, in effect, ours

## where

`browser.lib.sh` § `browser_get_owned_port` · `browser.start.sh` § `check_for_active_browser`,
`reap_profile_holder` · `browser.stop.sh` · clamp: `browser.lifecycle` case2,
`browser.namespace` case1 t1

## verdict

best-guessed by the driver; not yet ruled.
