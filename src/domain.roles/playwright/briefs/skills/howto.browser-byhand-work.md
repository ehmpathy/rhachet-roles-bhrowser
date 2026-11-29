# howto.browser-byhand-work

## .what

use headful browser for interactive work that requires human intervention.

## .why

some tasks require human:
- captcha challenges
- visual verification
- exploratory navigation
- complex authentication

headful mode lets human and robot collaborate.

## .ghost or shown

a headful browser is in one of two states:

| state | where it renders | when |
|---|---|---|
| `ghost` (the default) | a per-session virtual display; on no screen; never takes focus | robot-only work |
| `shown` | a window on the human's screen | the human must see or act |

byhand work needs `shown`. start it shown, or show a live ghost with no restart and no lost page:

```bash
# a clone shows a ghost already open, when it needs the human
rhx browser.display set --session byhand --to shown

# and sends it back off their screen when done
rhx browser.display set --session byhand --to ghost
```

a clone works a ghost off every screen, and shows it only when it needs the human: a captcha, a login, a look. it runs `set --to shown` from its own shell (no terminal of the human's is needed), tells the human what to do in the window, and runs `set --to ghost` once they are done. if the human closes the window by hand, that hides it too; `set --to ghost` then agrees with the record.

a clone starts ghost, never `--display shown`: a window that opens before the human is asked takes them by surprise.

`set --to shown` needs an X screen (DISPLAY) on the host the session runs on, plus `x11vnc` and `tigervnc-viewer`, installed by the host's owner via the package manager. on a host with no screen (a grove), it exits 2: say so to the human, never promise a window that cannot open (an untested option is ssh -X from their desktop).

the cdp port hashes the tree and the session, so a session name in one dir never collides with the same name in another; run each skill from the dir the session started in, or via the `cd <dir> &&` prefix its start output prints.

## .workflow

### 1. start headful browser, then hand it to the human

```bash
# robot starts a ghost
browser.start --session byhand --mode HEADFUL

# robot shows it on the human's screen, and tells them what to do there
browser.display set --session byhand --to shown
```

### 2. human navigates

human uses the visible browser window to:
- complete captcha
- authenticate
- find target content
- verify visual state

### 3. robot observes

```bash
# see current state
browser.describe --session byhand

# snapshot what human sees
browser.snapshot --session byhand --focused
```

### 4. robot continues

```bash
# execute playbook on human-prepared state
browser.action --session byhand --play ./extract-data.play.ts
```

### 5. export auth for headless

```bash
# save session for later headless use
browser.session get --session byhand --into ./auth-state.json

# stop headful
browser.stop --session byhand

# start headless with saved auth
browser.start --session robot --mode HEADLESS
browser.session set --session robot --from ./auth-state.json
```

## .common use cases

### captcha handoff

```bash
# robot opens page, as a ghost
browser.start --session captcha --mode HEADFUL
browser.action --session captcha --play goto-login.play.ts

# robot shows it, and asks the human to solve the captcha and log in
browser.display set --session captcha --to shown
# the human tells the robot once done; the robot hides it
browser.display set --session captcha --to ghost

# robot continues with auth
browser.action --session captcha --play scrape-data.play.ts
browser.session get --session captcha --into ./auth.json
browser.stop --session captcha
```

### visual verification

```bash
# robot does work, as a ghost
browser.start --session verify --mode HEADFUL
browser.action --session verify --play fill-form.play.ts

# robot shows it, and asks the human to verify the form
browser.display set --session verify --to shown

# robot hides it, then submits
browser.display set --session verify --to ghost
browser.action --session verify --play submit-form.play.ts
```

### exploratory research

```bash
# human explores site structure; the human starts it shown, in their own session
rhx browser.start --session explore --mode HEADFUL --display shown

# human navigates around

# robot snapshots notable states
browser.snapshot --session explore --focused

# robot extracts selectors for future playbooks
cat .cache/browser.explore/snapshot.*/snapshot.html | grep -i "data-testid"
```

## .tips

### keep terminal visible

run browser commands in a terminal the human can see. this enables:
- human to monitor robot's intent
- human to interrupt if needed
- collaboration on next steps

### snapshot before handoff

```bash
# robot snapshots before human acts
browser.snapshot --session byhand --focused

# human acts

# robot snapshots after human acts
browser.snapshot --session byhand --focused

# compare to see what human did
diff snapshot.before.html snapshot.after.html
```

### timeout awareness

headful browsers stay alive indefinitely:

```bash
# no automatic timeout
browser.start --session byhand --mode HEADFUL

# human can take as long as needed

# explicit stop when done
browser.stop --session byhand
```

## .see also

- `howto.browser-action-playbooks.md` — playbook format
- `auth/howto.cross-session-auth.md` — session export/import
- `stealth/ref.antibot-escalation.md` — when to use headful
