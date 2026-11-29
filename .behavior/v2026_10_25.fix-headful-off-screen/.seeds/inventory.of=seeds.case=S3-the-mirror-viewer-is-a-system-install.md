# S3 — the mirror viewer is a system install

## .said

> maybe global would be better

> to prevent random binary intrusions

## .settled

the shown mirror uses only a viewer the host's package manager installed (`sudo apt-get install tigervnc-viewer`). the skill never downloads, caches, or runs a binary of its own, so no binary enters a host outside its package manager, and the viewer gets the host's security updates.

## .landed

| where | what |
|---|---|
| `browser.display.lib.sh` mirror tools check | unchanged: an absent viewer exits 2 with the system install as the fix |
| `vncviewer.fetch` | stays a repo-local test tool for the shared grove; never shipped in the role |
