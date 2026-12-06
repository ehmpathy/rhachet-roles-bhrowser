/**
 * .what = execute browser playbook action
 * .why = enables playbook execution via CLI with proper error handle
 */
import { BadRequestError } from 'helpful-errors';

import { asPlaybookLoadCause } from './lib/asPlaybookLoadCause';
import { asPlaybookLoadHint } from './lib/asPlaybookLoadHint';
import { asPlaybookRunCause } from './lib/asPlaybookRunCause';
import { asShellWord } from './lib/asShellWord';
import {
  type ConnectedBrowser,
  connectToBrowser,
  getCliArg,
  getPageForTab,
  type getPagesFromPrimaryContext,
  handleProcessBoundaryError,
  isExpectedHelpfulErrorType,
} from './lib/shared';

/**
 * .what = emit action progress output
 * .why = communicator encapsulates console.log I/O for action progress
 */
const emitActionProgress = (input: {
  urlBefore: string;
  urlAfter: string;
  result: unknown;
}): void => {
  console.log('   ├─ url before: ' + input.urlBefore);
  console.log('   ├─ url after: ' + input.urlAfter);
  if (input.result) {
    console.log('   ├─ result: ' + JSON.stringify(input.result));
  }
  console.log('   └─ done');
};

/**
 * .what = render the retry command for a playbook, quoted as one paste-able line
 * .why = a playbook path or session name with a space or a quote must not split the retry
 */
const asPlaybookRetryCommand = (input: {
  playbook: string;
  session: string;
}): string => {
  const sessionFlag =
    input.session === 'default'
      ? ''
      : ' --session ' + asShellWord({ value: input.session });
  return (
    'rhx browser.action --play ' +
    asShellWord({ value: input.playbook }) +
    sessionFlag
  );
};

/**
 * .what = classify an error the playbook's action threw
 * .why = a plain throw from a playbook (a selector miss, a goto timeout) is the caller's
 *        defect, never bhrowser's; it must not read as "this should not happen"
 * .note = a helpful error the playbook threw on purpose keeps its own class + exit code
 */
const asPlaybookRunError = (input: {
  error: unknown;
  playbook: string;
  session: string;
}): unknown => {
  if (isExpectedHelpfulErrorType({ error: input.error })) return input.error;
  return new BadRequestError('playbook threw at run time', {
    play: input.playbook,
    thrown: asPlaybookRunCause({ error: input.error }),
    cause: input.error instanceof Error ? input.error : undefined,
    hint:
      'the defect is in the playbook or the page it drove, not in bhrowser. fix it, then retry:\n' +
      asPlaybookRetryCommand({
        playbook: input.playbook,
        session: input.session,
      }),
  });
};

/**
 * .what = execute playbook action on browser tab
 * .why = isolated function for test and composition
 */
export const executeAction = async (input: {
  browser: ConnectedBrowser;
  tabIndex: number;
  expectUrl: string | null;
  playbook: string;
  session: string;
  action: (input: {
    page: Awaited<ReturnType<typeof getPagesFromPrimaryContext>>[number];
    browser: ConnectedBrowser;
  }) => Promise<unknown>;
}): Promise<{
  success: boolean;
  urlBefore: string;
  urlAfter: string;
  result?: unknown;
}> => {
  const { browser, tabIndex, session, action } = input;

  // the tab must exist and still hold the url the shell proved; checked on this connection,
  // where the playbook acts, so a tab that opened since the proof cannot swap in
  const page = getPageForTab({
    browser,
    tabIndex,
    expectUrl: input.expectUrl,
    session,
  });

  const urlBefore = page.url();
  const result = await action({ page, browser }).catch((error: unknown) => {
    throw asPlaybookRunError({ error, playbook: input.playbook, session });
  });
  const urlAfter = page.url();

  emitActionProgress({ urlBefore, urlAfter, result });

  return { success: true, urlBefore, urlAfter, result };
};

/**
 * .what = close the `🦎 run playbook` tree the shell opened, before an error block prints
 * .why = the shell prints the run header before this module loads; a halt must end that
 *        tree with a leaf, so the error block below reads as its own message, not a stray branch
 */
const emitRunTreeHalted = (): void => {
  console.log('   └─ ✗ halted; the error follows');
  console.log('');
};

/**
 * .what = emit the playbook-load constraint error and exit 2
 * .why = a playbook that cannot load is the caller's defect, never bhrowser's
 * .note = exits here on purpose, not via handleProcessBoundaryError: that boundary
 *         classifies unknown throws, while a load failure is already classified, and its
 *         hint must carry the playbook path + session for a copy-paste retry
 */
const emitPlaybookLoadErrorAndExit = (input: {
  playbook: string;
  session: string;
  cause: string;
}): never => {
  const context = JSON.stringify({ play: input.playbook, cause: input.cause });
  emitRunTreeHalted();
  console.error('🦎 cold snap');
  console.error('');
  console.error('✋ ConstraintError: playbook could not be loaded');
  console.error('   context: ' + context);
  for (const line of asPlaybookLoadHint({ cause: input.cause }))
    console.error(line);
  console.error(
    '     ' +
      asPlaybookRetryCommand({
        playbook: input.playbook,
        session: input.session,
      }),
  );
  process.exit(2);
};

/**
 * .what = run action as CLI entry point
 * .why = enables invocation from shell scripts via the role's own tsx
 */
const runBrowserAction = async (args: {
  wsEndpoint: string;
  tabIndex: number;
  expectUrl: string | null;
  playbook: string;
  session: string;
}): Promise<void> => {
  // load the playbook; any load failure is the caller's to fix
  const loaded = await import(args.playbook).then(
    (module) => ({ module, error: null }),
    (error: unknown) => ({ module: null, error }),
  );
  if (!loaded.module)
    return emitPlaybookLoadErrorAndExit({
      playbook: args.playbook,
      session: args.session,
      cause: asPlaybookLoadCause({ error: loaded.error }),
    });

  try {
    const playbookModule = loaded.module;
    if (typeof playbookModule.action !== 'function') {
      BadRequestError.throw('playbook must export an action function', {
        playbook: args.playbook,
        exports: Object.keys(playbookModule),
        hint: 'export const action = async ({ page, browser }) => { ... }',
      });
    }

    const browser = await connectToBrowser({ wsEndpoint: args.wsEndpoint });
    await executeAction({
      browser,
      tabIndex: args.tabIndex,
      expectUrl: args.expectUrl,
      playbook: args.playbook,
      session: args.session,
      action: playbookModule.action,
    });
    await browser.close();
  } catch (e) {
    emitRunTreeHalted();
    handleProcessBoundaryError({
      error: e,
      skillName: 'browser.action',
      context: {
        playbook: args.playbook,
        tabIndex: args.tabIndex,
        session: args.session,
      },
    });
  }
};

// CLI entry point: invoke when run directly via the role's own tsx
// usage: tsx browser.action.ts --wsEndpoint WS_URL --tabIndex N [--expectUrl URL] --playbook PATH --session NAME
if (require.main === module) {
  const args = process.argv.slice(2);
  const wsEndpoint = getCliArg({ args, name: 'wsEndpoint' });
  const tabIndex = getCliArg({ args, name: 'tabIndex' });
  const expectUrl = getCliArg({ args, name: 'expectUrl' }) ?? null;
  const playbook = getCliArg({ args, name: 'playbook' });
  const session = getCliArg({ args, name: 'session' });

  if (!wsEndpoint || tabIndex === undefined || !playbook || !session) {
    console.error(
      'usage: tsx browser.action.ts --wsEndpoint WS_URL --tabIndex N --playbook PATH --session NAME',
    );
    process.exit(2);
  }

  void runBrowserAction({
    wsEndpoint,
    tabIndex: parseInt(tabIndex, 10),
    expectUrl,
    playbook,
    session,
  });
}
