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
# the human starts it shown
rhx browser.start --session byhand --mode HEADFUL --display shown

# or the human shows a ghost already open, from their own terminal
rhx browser.display set --session byhand --to shown

# send it back off their screen when done: the human closes the window, or anyone runs this
rhx browser.display set --session byhand --to ghost
```

a window on the human's screen is their call. a clone starts ghost and asks the human to run `set --to shown` in a terminal of their own. the ask passes the start output's `to show it` line verbatim: it carries `cd <dir> &&`, since a session's state lives in the dir it started in, and the human's terminal is rarely there. `set --to shown` refuses a caller with no terminal; `start --display shown` does not check, so a clone must never run it.

the ask is one command. when done, the human closes the window (that hides it) and tells the clone; the clone runs `set --to ghost`, so the record agrees.

on a host with no screen (a grove), the human's terminal there has none either, so `set --to shown` cannot work: say so in the ask, never hand the human a command that cannot work (an untested option is ssh -X from their desktop).

## .workflow

### 1. start headful browser, then hand it to the human

```bash
# robot starts a ghost
browser.start --session byhand --mode HEADFUL

# robot asks the human to run, from their own terminal:
#   cd <the dir it started in> && rhx browser.display set --session byhand --to shown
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

# robot asks; human runs, from their own terminal:
#   cd <the dir it started in> && rhx browser.display set --session captcha --to shown
# human solves captcha, completes login, closes the window, and tells the robot; the robot hides it:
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

# robot asks; human shows it from their own terminal and verifies the form:
#   cd <the dir it started in> && rhx browser.display set --session verify --to shown

# robot submits
browser.action --session verify --play submit-form.play.ts
```

### exploratory research

```bash
# human explores site structure; the human starts it shown, from their own terminal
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
