# S2 — the cdp port hashes tree and slug

## .said

> and why wouldn't it hash a port per tree+slug? that way there's never friction from collision

## .settled

the cdp port derives from a hash of the tree and the session slug, never the slug alone, so a session in one tree never collides with a same-named session in another. the tree is the real path of the dir the session runs from, since its records live there.

## .landed

| where | what |
|---|---|
| `browser.lib.sh` `browser_cdp_port` | md5 over `<pwd -P>:<session>` |
| `browser.display.integration.test.ts` `asCdpPortOfSession` | mirrors the new formula |
