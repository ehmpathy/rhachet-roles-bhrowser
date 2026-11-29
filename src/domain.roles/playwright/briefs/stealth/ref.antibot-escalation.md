# ref.antibot-escalation

## .what

antibot systems escalate detection based on behavioral signals. counter with a tiered approach that matches escalation intensity.

## .tiers

| tier | detection | countermeasure |
|------|-----------|----------------|
| 1 | webdriver flag, headless UA | stealth plugin patches |
| 2 | behavioral fingerprint | headful browser + real viewport |
| 3 | captcha challenge | human fallback session |

## .tier 1: stealth plugin

basic patches hide automation signals:

```typescript
// playwright-extra with stealth plugin
import { chromium } from 'playwright-extra';
import stealth from 'puppeteer-extra-plugin-stealth';

chromium.use(stealth());
const browser = await chromium.launch();
```

patches applied:
- `navigator.webdriver = false`
- removes `HeadlessChrome` from user-agent
- normalizes chrome object signatures
- fixes webgl renderer strings

## .tier 2: headful mode

when stealth plugin fails:

```bash
# start headful browser: a ghost, off every screen, on its own virtual display
browser.start --session $SESSION --mode HEADFUL

# real viewport, real mouse movements, real window (on the virtual display)
# no human screen needed, so it runs on a grove or in ci too
```

headful enables:
- a real browser window, with no `HeadlessChrome` traits
- visible checkbox clicks (recaptcha v2)

caveat: the ghost renders on Xvfb, in software (no gpu). its webgl and canvas fingerprints read as a software renderer, which some antibot checks flag. a shown session mirrors that same Xvfb, so tier 3 renders in software too: no tier here gives a real gpu. a site that demands one is out of reach; tell the human, never hand them a session it will reject.

## .tier 3: human fallback

for sites that require human verification:

```bash
# 1. start a headful session, as a ghost
browser.start --session captcha-session --mode HEADFUL

#    then ask the human to show it, from a terminal of their own; pass the start
#    output's `to show it` line verbatim, since it names the dir the session lives in:
#    cd <the dir it started in> && rhx browser.display set --session captcha-session --to shown

# 2. human completes captcha, logs in, closes the window, and tells the robot; the robot hides it:
browser.display set --session captcha-session --to ghost

# 3. save auth state
browser.session get --session captcha-session --into ./auth-state.json

# 4. stop headful browser
browser.stop --session captcha-session

# 5. start headless with saved auth
browser.start --session headless-work --mode HEADLESS
browser.session set --session headless-work --from ./auth-state.json

# human solved once, headless reuses auth
```

## .detection signals

| signal | tier 1 fix | tier 2 fix |
|--------|------------|------------|
| `navigator.webdriver` | stealth plugin | headful |
| `HeadlessChrome` in UA | stealth plugin | headful |
| canvas fingerprint | webgl patches | — (a headful session renders in software; no tier gives a real gpu) |
| mouse movements | synthetic events | real mouse |
| captcha checkbox | — | real click |
| behavioral time pattern | add delays | human-like time |

## .escalation flow

```
attempt with tier 1 (stealth)
  │
  ├─ success → continue
  │
  └─ blocked → escalate to tier 2 (headful)
        │
        ├─ success → continue
        │
        └─ captcha → escalate to tier 3 (human)
              │
              └─ save session → switch to headless
```

## .session persistence

critical: save auth state after human verification so headless can reuse it:

```typescript
// after human completes login/captcha
const storageState = await context.storageState();
await writeFile('./auth-state.json', JSON.stringify(storageState));

// later, in headless session
const context = await browser.newContext({
  storageState: './auth-state.json',
});
// cookies, localStorage, sessionStorage all restored
```

## .see also

- `auth/howto.cross-session-auth.md` — session persistence patterns
- `browser.session.sh` — session import/export skill
