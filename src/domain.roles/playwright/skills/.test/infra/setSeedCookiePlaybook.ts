import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * .what = sets a playbook file that leaves the browser with exactly one known cookie
 * .why = a fresh chromium opens google's new tab page, which may set a google cookie
 *        by network race; the playbook navigates off that page first, then clears
 *        every cookie and adds one known seed, so an export has a fixed count to prove
 * .note = the playbook returns the cookie count it left, so a caller can verify the seed
 */
export const setSeedCookiePlaybook = (input: { playbookPath: string }) => {
  mkdirSync(dirname(input.playbookPath), { recursive: true });
  writeFileSync(
    input.playbookPath,
    `
import type { Page, Browser } from 'playwright';
export const action = async (input: { page: Page; browser: Browser }) => {
  // leave the new tab page, so it sets no cookie after this point
  await input.page.goto('about:blank');
  const context = input.page.context();
  await context.clearCookies();
  await context.addCookies([{ name: 'seed', value: 'known', domain: 'example.com', path: '/' }]);
  const cookies = await context.cookies();
  return { cookies: cookies.length };
};
`.trim(),
  );
};
