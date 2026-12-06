## 📽️ playwright

- **level**: workflow, browser automation
- **focus**: compose repeatable playbooks — clicks, fills, navigates, workflows
- **maximizes**: reliable, maintainable browser automation playbooks

used to craft automation playbooks that drive browsers through complex workflows.

### first run

```sh
rhx browser.install                 # once per box: chromium for the role's pinned playwright
rhx browser.start --mode HEADLESS   # then start; it names browser.install if chromium is absent
```

- the role carries its own playwright; your repo needs no playwright dep, under npm or pnpm
- `browser.install` fills the **playwright** cache, `~/.cache/ms-playwright` (or `PLAYWRIGHT_BROWSERS_PATH`).
  the **puppeteer** cache, `~/.cache/puppeteer`, is a different cache for a different tool — a chromium
  there does not serve this role
- chromium that downloads fine yet cannot launch lacks os libraries: `rhx browser.install --with-os-deps` (asks for sudo)

### one browser per git tree

each git tree gets its own browser, with no flag: state lives at `<tree root>/.cache/browser.$session/`,
and peer worktrees of one repo never share a browser. within one tree, pass `--session` for peer browsers.

the profile lives per tree too, so a fresh worktree starts logged out. log in once in that tree; its
profile keeps the login from then on.

`browser.session set --from` copies a saved `storageState.json` into this tree's session dir. it does
not log in the tree's browser: a playbook loads the file into a context of its own, via
`browser.newContext({ storageState })`. that login lives inside that one playbook run only; its
context closes with the playbook, so `browser.describe` and `browser.snapshot` never see it.

### upgrade from 0.1.x

a 0.1.x browser started from the tree root holds this tree's profile. a plain `browser.start` reports it
active; `browser.start --refresh` or `browser.stop` reaps it, per tree:

```sh
rhx browser.start --refresh   # in each tree whose 0.1.x browser still runs
```

a 0.1.x browser started from a subdir keeps its state there, out of reach of this release. stop it by
its pid (`ps -ef | grep -- '--user-data-dir=.cache/browser.'`); a blanket `pkill` would also stop the
0.1.x browsers other trees still use.
