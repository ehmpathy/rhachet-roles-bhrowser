# F23 — 5.3 i001 nitpicks held as designed

## .the fork

per nitpick: change the surface, or hold it. a nitpick is held when its fix would rename a pinned
contract string or a playwright term, or would lose the proof the current shape gives.

## .taken — hold, per concern

| reviewer · concern | the ask | why it holds |
|---|---|---|
| ergo-snapshot-visual-blemishes · nitpick.1 | rename the storage key `unavailable` to `reason` / `unavailableReason` | it is a json key a caller reads. a rename breaks any reader of the key, for a style gain. `unavailable` names the absent read in one word, beside the two store names |
| ergo-snapshot-visual-blemishes · nitpick.2 | rename the `--await` states | they are playwright's own `waitForLoadState` names, passed straight through. a wrapper vocabulary would make a playwright reader translate every value. the reviewer itself offers "accept the playwright canonical names" |
| ergo-snapshot-visual-blemishes · nitpick.3 | make the mismatch and ambiguity headers share a shape | the two headers name two different failures: the selected tab misses, or too many tabs hit. the mismatch text is pinned in 13 places (4 tests, 4 snapshot files, the clean-box acceptance walk), so a reword ripples across contract text that earlier stones settled |
| ergo-snapshot-visual-blemishes · nitpick.8 | print `└─ candidates: none` as a leaf | `└─` would be wrong: a `└─ hint` always follows the candidates line (`browser.lib.sh` 949-965, 991-993, 1052-1053). `├─ key: value` is a leaf and bare `├─ key` is a branch, which is the convention every tree in this role uses (`├─ tab: 0`, `├─ --url: …`) |
| mech-test-intent · nitpick.1 | the session snapshot redacts the cookie count | **no longer held — repaired.** case4 now seeds a known cookie pair (clear, then add) before the save, so the snapshot pins `cookies: 2` with no redaction, and a then asserts the file holds exactly `csrf=xyz789`, `session_token=abc123`. green on three runs |
| mech-test-intent · nitpick.2 | the describe unit test uses a fake browser, not chromium | **no longer held — repaired.** the zero-pages case moved to `browser.describe.zero-pages.integration.test.ts` on a real `chromium.launch()`, and the `Pick<ConnectedBrowser, 'contexts'>` input type is reverted to `ConnectedBrowser`. a then asserts the real scene holds no pages; the output keeps every line of the old unit snapshot and gains the per-tree `tree:` and `port: unknown` lines |

## .rework

clean. each row is independent: a rename, a reword, or a test swap.

## .confidence — 85%

lowest row: nitpick.3. a council that wants symmetric headers costs one string plus a resnap of
4 snapshot files.

## .where

the files cited per row.

## .verdict

open — for the council.
