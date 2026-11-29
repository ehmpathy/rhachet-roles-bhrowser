# seeds — fix-headful-off-screen

| case | settled | landed |
|---|---|---|
| S1-a-clone-may-turn-its-ghost-shown | any clone may run `set --as shown`; clones work ghosts and show the human only when they need to; rules F7 | tty gate removed |
| S2-the-cdp-port-hashes-tree-and-slug | the cdp port hashes the tree plus the session slug, so two trees never collide | `browser_cdp_port` over `<pwd -P>:<session>` |
| S3-the-mirror-viewer-is-a-system-install | the mirror uses only a package-manager viewer; the skill never fetches a binary | mirror tools check unchanged |
| S4-the-display-flag-is-as | `--as ghost\|shown` on start and on the switch; `--display` and `--to` retired, refused by name | parsers, refusals, help, briefs, tests |
| S5-the-modes-are-headfull-and-headless | `--mode headfull\|headless`, lowercase and symmetric; prior forms still parse | `get_mode_canonical` at parse and record read |
