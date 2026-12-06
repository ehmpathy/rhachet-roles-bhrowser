/**
 * .what = the one tab reader: every tab url, and which tab holds focus
 * .why = the bash --url guard, browser.describe, and every capture must name a tab by the
 *        same list; they all read it here, through getPagesFromPrimaryContext, so they agree
 *        by construction rather than by copies of one expression
 */
import {
  connectToBrowser,
  getCliArg,
  getPagesFromPrimaryContext,
  isExpectedContextError,
} from './lib/shared';

// .note = the shapes each read touches; a playwright Browser and Page fit them as-is
type TabPage = {
  url: () => string;
  evaluate: (fn: () => boolean) => Promise<boolean>;
};
type TabBrowser = { contexts: () => Array<{ pages: () => TabPage[] }> };

/**
 * .what = get every tab url, in tab order
 * .why = the --url guard checks candidates and rivals against this list
 */
export const getAllTabUrls = (input: { browser: TabBrowser }): string[] =>
  getPagesFromPrimaryContext({ browser: input.browser }).map((page) =>
    page.url(),
  );

/**
 * .what = check if a page has document focus
 * .why = a page whose context was destroyed mid-read reads as not focused, never a crash
 */
const isPageFocused = async (input: { page: TabPage }): Promise<boolean> => {
  try {
    return await input.page.evaluate(() => document.hasFocus());
  } catch (err) {
    if (!isExpectedContextError({ error: err })) throw err;
    return false;
  }
};

/**
 * .what = get the index of the first page with document focus, or -1 if none
 * .why = browser.describe marks it and `--focused` selects it; both read this one answer
 */
export const getFocusedPageIndex = async (input: {
  pages: TabPage[];
}): Promise<number> => {
  for (const [index, page] of input.pages.entries()) {
    if (await isPageFocused({ page })) return index;
  }
  return -1;
};

/**
 * .what = get the index of the focused tab, or -1 if none
 * .why = the browser-level entry for `--focused`, over the same tab list as getAllTabUrls
 */
export const getFocusedTabIndex = async (input: {
  browser: TabBrowser;
}): Promise<number> =>
  getFocusedPageIndex({
    pages: getPagesFromPrimaryContext({ browser: input.browser }),
  });

/**
 * .what = check if an error means the browser could not be reached
 * .why = an unreachable browser is the caller's to fix (start it), so it exits 2
 */
const isConnectionError = (input: { error: unknown }): boolean => {
  const msg =
    input.error instanceof Error ? input.error.message.toLowerCase() : '';
  return msg.includes('econnrefused') || msg.includes('connect');
};

/**
 * .what = emit a failed read in the lib's tree form, then exit with its semantic code
 * .why = the bash caller relays stderr as-is, so the cure must already be in it
 */
const emitReadFailure = (input: { error: unknown; session: string }): never => {
  const isConstraint = isConnectionError({ error: input.error });
  const message =
    input.error instanceof Error ? input.error.message : String(input.error);
  console.error(
    [
      '🦎 cold snap',
      '',
      (isConstraint ? '✋ ConstraintError' : '💥 MalfunctionError') +
        ': browser connection failed',
      '   context: ' + JSON.stringify({ message }),
      '   hint: verify browser is active via: rhx browser.describe --session ' +
        input.session,
    ].join('\n'),
  );
  process.exit(isConstraint ? 2 : 1);
};

/**
 * .what = run one read as a CLI and print its answer on stdout
 * .why = browser.lib.sh reads tabs through this, never through its own node body
 */
const runBrowserTabs = async (input: {
  read: 'urls' | 'focused';
  wsEndpoint: string;
  session: string;
}): Promise<void> => {
  try {
    const browser = await connectToBrowser({ wsEndpoint: input.wsEndpoint });
    const answer =
      input.read === 'urls'
        ? getAllTabUrls({ browser }).join('\n')
        : String(await getFocusedTabIndex({ browser }));
    process.stdout.write(answer);
    await browser.close();
  } catch (error) {
    emitReadFailure({ error, session: input.session });
  }
};

// cli entry point: invoke when run directly via tsx
// usage: tsx browser.tabs.ts urls|focused --wsEndpoint WS_URL --session NAME
if (require.main === module) {
  const args = process.argv.slice(2);
  const read = args[0];
  const wsEndpoint = getCliArg({ args, name: 'wsEndpoint' });
  const session = getCliArg({ args, name: 'session' });

  if ((read !== 'urls' && read !== 'focused') || !wsEndpoint || !session) {
    console.error(
      'usage: tsx browser.tabs.ts urls|focused --wsEndpoint WS_URL --session NAME',
    );
    process.exit(2);
  }

  void runBrowserTabs({ read, wsEndpoint, session });
}
