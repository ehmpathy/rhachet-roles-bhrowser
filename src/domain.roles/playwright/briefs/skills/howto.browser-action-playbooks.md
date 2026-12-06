# howto.browser-action-playbooks

## .what

a playbook is a TypeScript file that exports one `action`. `browser.action --play <file>` loads it
and runs it against the session's browser.

## .why

playbooks enable:
- reuse across code and robo
- version control and code review
- composition into larger workflows
- test in isolation

ad-hoc commands are disposable; playbooks are durable.

## .the contract

`browser.action` calls `action({ page, browser })` and prints what it returns:

```typescript
// login.play.ts
import type { Browser, Page } from 'playwright';

/**
 * .what = log in to the surf shop with the shop's test account
 * .why = later playbooks need an authenticated session
 */
export const action = async (input: { page: Page; browser: Browser }) => {
  // navigate to login page
  await input.page.goto('https://surf.example/login');

  // fill credentials, read at run time
  await input.page.fill('#email', process.env.SURF_SHOP_EMAIL ?? '');
  await input.page.fill('#password', process.env.SURF_SHOP_PASSWORD ?? '');

  // submit and wait for redirect
  await input.page.click('#submit');
  await input.page.waitForURL('**/dashboard');

  return { url: input.page.url() };
};
```

| rule | why |
|------|-----|
| export a named `action` | a default export, or any other name, fails with exit 2 |
| take one input, `{ page, browser }` | that is all `browser.action` passes; there is no data arg |
| return a plain object | it prints as the result |
| `import type` from `playwright` only | node looks up a playbook's imports from the consumer's repo; the role ships playwright, the consumer may not |

## .invoke from the skill

```bash
rhx browser.action --session $SESSION --play .play/login.play.ts
```

a relative `--play` path is read from the cwd.

## .data a playbook needs

`browser.action` passes no data. a playbook holds its own values, or reads them at run time:

- constants in the file, for a fixed target (`https://surf.example/login`)
- `process.env`, for secrets and per-run values — set them on the call:
  `SURF_SHOP_EMAIL=... rhx browser.action --play .play/login.play.ts`
- a json file beside the playbook, read with `fs`

## .reuse from code

export the logic as its own function with a data input; let `action` call it with the run-time
values. code calls the inner function directly:

```typescript
// login.play.ts
import type { Browser, Page } from 'playwright';

/**
 * .what = log in with the given credentials
 * .why = callable from code with any account; `action` binds the env account
 */
export const logIn = async (input: {
  page: Page;
  credentials: { email: string; password: string };
}) => {
  await input.page.goto('https://surf.example/login');
  await input.page.fill('#email', input.credentials.email);
  await input.page.fill('#password', input.credentials.password);
  await input.page.click('#submit');
  await input.page.waitForURL('**/dashboard');
  return { url: input.page.url() };
};

/**
 * .what = read the shop account from the env
 * .why = one place names the env keys
 */
export const getEnvCredentials = () => ({
  email: process.env.SURF_SHOP_EMAIL ?? '',
  password: process.env.SURF_SHOP_PASSWORD ?? '',
});

/**
 * .what = log in with the env account
 * .why = the entry `browser.action` runs
 */
export const action = async (input: { page: Page; browser: Browser }) =>
  logIn({ page: input.page, credentials: getEnvCredentials() });
```

## .failures

throw a plain `Error` with a message that names the cure. `browser.action` reports it as a
playbook defect (exit 2), with the playwright call log and a copy-paste retry:

```typescript
// no value import needed; the message carries the context
throw new Error(
  `#submit absent on ${input.page.url()}; snapshot the page, then fix the selector`,
);
```

a repo that declares `helpful-errors` itself may throw its classes; a playbook that must run in any
repo should not import it.

## .patterns

### navigation

```typescript
/**
 * .what = open the surf report and wait for the network to settle
 * .why = later actions need the page fully loaded
 */
export const action = async (input: { page: Page; browser: Browser }) => {
  await input.page.goto('https://surf.example/report');
  await input.page.waitForLoadState('networkidle');
  return { url: input.page.url() };
};
```

### data extraction

```typescript
/**
 * .what = read every board's name and price from the rental list
 * .why = typed rows for the caller, one run
 * .note = the $$eval callback runs in the browser, so it holds its own logic
 */
export const action = async (input: { page: Page; browser: Browser }) => {
  await input.page.goto('https://surf.example/rentals');
  const boards = await input.page.$$eval('.board', (els) =>
    els.map((el) => ({
      name: el.querySelector('.name')?.textContent ?? null,
      price: el.querySelector('.price')?.textContent ?? null,
    })),
  );
  return { boards };
};
```

### multi-step flow

```typescript
import { getEnvCredentials, logIn } from './login.play';

/**
 * .what = log in, then set the display name
 * .why = composes the login step with a preference update
 */
export const action = async (input: { page: Page; browser: Browser }) => {
  // step 1: log in, via the reusable step
  await logIn({ page: input.page, credentials: getEnvCredentials() });

  // step 2: open preferences
  await input.page.click('[data-nav="preferences"]');
  await input.page.waitForSelector('#preferences-form');

  // step 3: update the display name
  await input.page.fill('#display-name', process.env.SURF_DISPLAY_NAME ?? '');
  await input.page.click('#save');
  await input.page.waitForSelector('.toast-success');

  return { updated: true };
};
```

## .see also

- `howto.browser-byhand-work.md` — interactive browser work
- `rule.require.playbooks-over-adhoc.md` — why playbooks
