/**
 * .what = shared utilities for browser operations
 * .why = enables code reuse across operations and import by external code
 */
import * as fs from 'fs';
import { BadRequestError, UnexpectedCodePathError } from 'helpful-errors';
import * as path from 'path';
import { chromium, type Page } from 'playwright';

import { asShellWord } from './asShellWord';

// type alias: connected browser instance
export type ConnectedBrowser = Awaited<
  ReturnType<typeof chromium.connectOverCDP>
>;

/**
 * .what = get all pages from browser's primary context
 * .why = browsers have multiple contexts; primary context holds user-visible tabs
 * .note = every tab index means a position in contexts()[0]; a second context (an
 *         incognito window, a playbook's newContext) is out of reach by design. the bash
 *         --url guard reads this same list through browser.tabs.ts, so the tab it verifies
 *         is the tab a capture reads
 * .note = typed by the shape it reads, so a unit test can hand it a plain two-context fake
 */
export const getPagesFromPrimaryContext = <TPage = Page>(input: {
  browser: { contexts: () => Array<{ pages: () => TPage[] }> };
}): TPage[] => input.browser.contexts()[0]?.pages() ?? [];

/**
 * .what = get absolute index for negative tab indices
 * .why = negative indices (e.g., -1 for last tab) are user-friendly but need normalization
 */
export const getAbsoluteTabIndex = (input: {
  tabIndex: number;
  pageCount: number;
}): number =>
  input.tabIndex < 0 ? input.pageCount + input.tabIndex : input.tabIndex;

/**
 * .what = get page at tab index (handles negative indices)
 * .why = unified tab lookup with support for python-style negative index
 */
export const getPageAtTabIndex = (input: {
  pages: Page[];
  tabIndex: number;
}): Page | undefined => {
  const absIndex = getAbsoluteTabIndex({
    tabIndex: input.tabIndex,
    pageCount: input.pages.length,
  });
  return input.pages[absIndex];
};

/**
 * .what = get the page at a tab, proven to hold the url the shell pinned
 * .why = the shell proves a tab over one connection; the act or capture runs over another.
 *        tab order is not open order, so a tab that opened in between could swap in; this
 *        check runs on the connection that acts, so no swap reaches the playbook or capture
 * .note = expectUrl null = no pin handed over (a direct module call); the index alone decides
 */
export const getPageForTab = (input: {
  browser: ConnectedBrowser;
  tabIndex: number;
  expectUrl: string | null;
  session: string;
}): Page => {
  const pages = getPagesFromPrimaryContext({ browser: input.browser });
  const page = getPageAtTabIndex({ pages, tabIndex: input.tabIndex });

  // guard: tab must exist at requested index
  if (!page)
    BadRequestError.throw(`tab ${input.tabIndex} not found`, {
      tabIndex: input.tabIndex,
      totalTabs: pages.length,
      session: input.session,
      hint: `list the tabs, then retry with an index it shows:\nrhx browser.describe --session ${asShellWord({ value: input.session })}`,
    });

  // guard: the tab must still hold the url the shell pinned
  if (input.expectUrl !== null && page.url() !== input.expectUrl)
    BadRequestError.throw('tab moved since its --url was verified', {
      tabIndex: input.tabIndex,
      expected: input.expectUrl,
      actual: page.url(),
      session: input.session,
      hint: `the tab list changed; list the tabs, then retry with the index it shows for your url:\nrhx browser.describe --session ${asShellWord({ value: input.session })}`,
    });

  return page;
};

/**
 * .what = extract first 3 trace lines from stack (filter to "at " lines only)
 * .why = provides concise stack context without excess output; filters out metadata json
 *        that helpful-errors injects into the stack
 */
export const asFirstThreeTraceLines = (input: { stack: string }): string[] => {
  const lines = input.stack.split('\n').map((line) => line.trim());
  const traceLines = lines.filter((line) => line.startsWith('at '));
  return traceLines.slice(0, 3);
};

/**
 * .what = format an error stack behind its label, each frame in one column
 * .why = a ragged stack reads as noise; every frame starts where the first one does
 * .note = e.g. lead `   stack: ` → `   stack: at a (…)` then `          at b (…)`
 */
export const formatErrorStack = (input: {
  stack: string;
  lead: string;
}): string => {
  const indent = ' '.repeat(input.lead.length);
  const traceLines = asFirstThreeTraceLines({ stack: input.stack });
  return input.lead + traceLines.join('\n' + indent);
};

/**
 * .what = get constructor name from unknown error
 * .why = isolates optional chain and cast from caller
 */
const asErrorConstructorName = (input: { error: unknown }): string => {
  // .note = cast required: unknown type has no constructor property in TS
  // .why = error classes in JS always have constructor.name; safe access via optional chain
  const maybeError = input.error as { constructor?: { name?: string } };
  return maybeError?.constructor?.name ?? '';
};

/**
 * .what = get the class name of the throw that started an error: its cause, else itself
 * .why = a malfunction header names the qualified class; the thrown class (e.g. a playbook's
 *        UnexpectedCodePathError, or the TypeError a wrap carries as cause) must still reach the human
 */
const asErrorClassOfOrigin = (input: { error: unknown }): string => {
  const cause =
    isError(input.error) && 'cause' in input.error
      ? input.error.cause
      : undefined;
  return asErrorConstructorName({
    error: isError(cause) ? cause : input.error,
  });
};

/**
 * .what = check if error is an expected HelpfulError type
 * .why = distinguishes known error types for handler vs unexpected throws
 */
export const isExpectedHelpfulErrorType = (input: {
  error: unknown;
}): boolean => {
  const expectedTypes = [
    'BadRequestError',
    'ConstraintError',
    'MalfunctionError',
    'UnexpectedCodePathError',
  ];
  return expectedTypes.includes(asErrorConstructorName({ error: input.error }));
};

/**
 * .what = determine semantic exit code from error type
 * .why = exit 2 = constraint (caller must fix), exit 1 = malfunction (server must fix)
 */
export const determineExitCodeForError = (input: {
  error: unknown;
}): number => {
  // check error class first: BadRequestError = caller must fix = exit 2
  if (input.error instanceof BadRequestError) return 2;

  // fallback: string match for common constraint errors
  const msg = isError(input.error) ? input.error.message.toLowerCase() : '';
  if (msg.includes('connection refused') || msg.includes('connect')) return 2;
  if (msg.includes('enoent') || msg.includes('eacces')) return 2;

  // all other errors are malfunctions = exit 1
  return 1;
};

/**
 * .what = type guard for Error objects
 * .why = enables safe property access without `as` casts
 */
const isError = (value: unknown): value is Error => value instanceof Error;

/**
 * .what = type guard for HelpfulError objects (with metadata and hint)
 * .why = enables safe access to helpful-errors extended properties
 */
const isHelpfulError = (
  value: unknown,
): value is Error & { metadata?: unknown; hint?: string } =>
  isError(value) && ('metadata' in value || 'hint' in value);

/**
 * .what = format error with full context for output
 * .why = combines error message with metadata and hints for observability
 */
export const formatErrorWithContext = (input: { error: unknown }): string => {
  if (!isError(input.error)) return String(input.error);
  const err = input.error;
  // .note = deliberate mutation: collects parts for join; idiomatic array construction
  const parts = [err.message];
  if (isHelpfulError(input.error)) {
    if (input.error.metadata)
      parts.push('context: ' + JSON.stringify(input.error.metadata));
    if (input.error.hint) parts.push('hint: ' + input.error.hint);
  }
  return parts.join(' | ');
};

/**
 * .what = extract clean error message (first line only, without embedded JSON)
 * .why = helpful-errors embeds metadata JSON in message property; we handle metadata separately
 */
const asCleanErrorMessage = (input: { message: string }): string => {
  // take first line only (helpful-errors adds JSON after newline)
  const firstLine = input.message.split('\n')[0] ?? input.message;
  return firstLine.trim();
};

/**
 * .what = drop the `<Class>Error: ` prefix that helpful-errors writes at the head of a message
 * .why = a qualified header names its own class; the thrown class would read twice
 */
const asMessageWithoutClassPrefix = (input: { message: string }): string =>
  input.message.replace(/^[A-Za-z]+Error: /, '');

/**
 * .what = format error for tree output
 * .why = provides lizard vibes tree-structured error display
 */
export const formatErrorForTree = (input: { error: unknown }): string => {
  if (!isError(input.error)) {
    return '   └─ error: ' + String(input.error);
  }
  const err = input.error;
  // .note = deliberate mutation: collects parts for join; idiomatic array construction
  const cleanMessage = asCleanErrorMessage({ message: err.message });
  const parts = ['   ├─ error: ' + cleanMessage];
  if (isHelpfulError(input.error)) {
    if (input.error.metadata)
      parts.push('   ├─ context: ' + JSON.stringify(input.error.metadata));
    if (input.error.hint) parts.push('   ├─ hint: ' + input.error.hint);
  }
  const stack = asErrorStackOfOrigin({ error: err });
  if (!stack) {
    parts.push('   └─ (no stack trace)');
    return parts.join('\n');
  }
  parts.push(formatErrorStack({ stack, lead: '   └─ stack: ' }));
  return parts.join('\n');
};

/**
 * .what = get a helpful error's metadata as the human reads it: no hint, no cause
 * .why = the hint renders on its own line and the cause renders as the stack, so neither
 *        belongs inside the context json
 */
const asConstraintContext = (input: {
  error: unknown;
}): Record<string, unknown> | null => {
  if (!isHelpfulError(input.error)) return null;
  const metadata = input.error.metadata;
  if (!metadata || typeof metadata !== 'object') return null;
  const entries = Object.entries(metadata).filter(
    ([key]) => key !== 'hint' && key !== 'cause',
  );
  if (entries.length === 0) return null;
  return Object.fromEntries(entries);
};

/**
 * .what = get a helpful error's hint, from its own field or its metadata
 * .why = helpful-errors carries a hint either way; the human reads one hint line
 */
const asConstraintHint = (input: { error: unknown }): string | null => {
  if (!isHelpfulError(input.error)) return null;
  if (input.error.hint) return input.error.hint;
  const metadata = input.error.metadata;
  if (!metadata || typeof metadata !== 'object' || !('hint' in metadata))
    return null;
  return typeof metadata.hint === 'string' ? metadata.hint : null;
};

/**
 * .what = emit a caller-must-fix error the way every bash refusal reads
 * .why = one shape for every ✋ a human meets: header, context, hint (its command on its
 *        own line), and a stack only when the throw began in the caller's own code
 * .note = shape:
 *           🦎 cold snap
 *
 *           ✋ ConstraintError: <message>
 *              context: <json, without hint or cause>
 *              hint: <first hint line>
 *                <each further hint line, e.g. the copy-paste retry>
 *              stack: <frames of the cause, e.g. the playbook line that threw>
 */
export const emitConstraintError = (input: { error: unknown }): void => {
  const message = isError(input.error)
    ? asMessageWithoutClassPrefix({
        message: asCleanErrorMessage({ message: input.error.message }),
      })
    : String(input.error);
  console.error('🦎 cold snap');
  console.error('');
  console.error(`✋ ConstraintError: ${message}`);

  // context: what the guard saw
  const context = asConstraintContext({ error: input.error });
  if (context) console.error('   context: ' + JSON.stringify(context));

  // hint: the cure, with any copy-paste command on its own line
  const hint = asConstraintHint({ error: input.error });
  const [hintHead, ...hintRest] = hint ? hint.split('\n') : [];
  if (hintHead) console.error('   hint: ' + hintHead);
  for (const line of hintRest) console.error('     ' + line);

  // stack: only when the throw began in the caller's code (a cause), so its frames name it
  const cause =
    isError(input.error) && 'cause' in input.error
      ? input.error.cause
      : undefined;
  if (isError(cause) && cause.stack)
    console.error(formatErrorStack({ stack: cause.stack, lead: '   stack: ' }));
};

/**
 * .what = emit a must-fix-in-code error the way every bash malfunction reads
 * .why = the twin of emitConstraintError: one shape for every 💥 a human meets — header,
 *        context, hint on its own line, and the stack of the throw that started it
 * .note = shape:
 *           🦎 cold snap
 *
 *           💥 MalfunctionError: <message>
 *              context: <json, without hint or cause>
 *              hint: <first hint line>
 *                <each further hint line>
 *              stack: <frames of the origin throw>
 */
export const emitMalfunctionError = (input: { error: unknown }): void => {
  const message = isError(input.error)
    ? asMessageWithoutClassPrefix({
        message: asCleanErrorMessage({ message: input.error.message }),
      })
    : String(input.error);
  console.error('🦎 cold snap');
  console.error('');
  console.error(`💥 MalfunctionError: ${message}`);

  // thrown: the class of the throw that started it, when the header's class does not already say it
  const thrownClass = asErrorClassOfOrigin({ error: input.error });
  if (thrownClass && thrownClass !== 'MalfunctionError')
    console.error(`   thrown: ${thrownClass}`);

  // context: what the code saw when it threw
  const context = asConstraintContext({ error: input.error });
  if (context) console.error('   context: ' + JSON.stringify(context));

  // hint: the next move, with any copy-paste command on its own line
  const hint = asConstraintHint({ error: input.error });
  const [hintHead, ...hintRest] = hint ? hint.split('\n') : [];
  if (hintHead) console.error('   hint: ' + hintHead);
  for (const line of hintRest) console.error('     ' + line);

  // stack: the throw that started it, so a reader lands on the line at fault
  const stack = isError(input.error)
    ? asErrorStackOfOrigin({ error: input.error })
    : undefined;
  if (stack) console.error(formatErrorStack({ stack, lead: '   stack: ' }));
};

/**
 * .what = emit an expected error at a capture's process boundary
 * .why = a standalone capture has no caller to print a header, so a caller-must-fix error
 *        opens with `✋ ConstraintError:` itself; a composite child is a tree item under its
 *        parent's header
 * .note = constraint only: a capture that fails to capture already printed its own standalone
 *         header before it threw its MalfunctionError, so a second one would double it
 */
export const emitExpectedBoundaryError = (input: {
  error: unknown;
  standalone: boolean;
}): void => {
  const isConstraint = determineExitCodeForError({ error: input.error }) === 2;
  if (input.standalone && isConstraint) {
    emitConstraintError({ error: input.error });
    return;
  }
  console.error(formatErrorForTree({ error: input.error }));
};

/**
 * .what = get the stack of the throw that started it: the cause's, else the error's own
 * .why = a wrapper error's frames name the code that wrapped it (bhrowser), while the
 *        cause's frames name the code that threw (e.g. the caller's playbook)
 */
export const asErrorStackOfOrigin = (input: {
  error: Error;
}): string | undefined => {
  const cause = 'cause' in input.error ? input.error.cause : undefined;
  if (isError(cause) && cause.stack) return cause.stack;
  return input.error.stack;
};

/**
 * .what = safely extract error message from unknown value
 * .why = enables pattern match on error messages without unsafe casts
 */
const getErrorMessage = (input: { error: unknown }): string =>
  isError(input.error) ? input.error.message.toLowerCase() : '';

/**
 * .what = check if error is expected filesystem error
 * .why = distinguishes recoverable fs errors from unexpected throws
 */
export const isExpectedFsError = (input: { error: unknown }): boolean => {
  const msg = getErrorMessage({ error: input.error });
  return (
    msg.includes('enoent') ||
    msg.includes('eacces') ||
    msg.includes('permission')
  );
};

/**
 * .what = check if error is expected context/evaluation error
 * .why = page context errors are common after navigation; handle gracefully
 */
export const isExpectedContextError = (input: { error: unknown }): boolean => {
  const msg = getErrorMessage({ error: input.error });
  return (
    msg.includes('context') ||
    msg.includes('destroyed') ||
    msg.includes('target closed') ||
    msg.includes('execution context') ||
    msg.includes('navigation')
  );
};

/**
 * .what = check if error is expected screenshot/context error
 * .why = screenshot failures from context or time issues should not crash
 */
export const isExpectedScreenshotError = (input: {
  error: unknown;
}): boolean => {
  const msg = getErrorMessage({ error: input.error });
  return (
    msg.includes('context') ||
    msg.includes('destroyed') ||
    msg.includes('target closed') ||
    msg.includes('navigation') ||
    msg.includes('timeout') ||
    msg.includes('screenshot')
  );
};

/**
 * .what = emit success output for standalone mode
 * .why = provides lizard vibes feedback when skill runs directly
 */
export const emitStandaloneSuccess = (input: {
  skillName: string;
  outputFile: string;
}): void => {
  console.log('🦎 toasty');
  console.log('');
  console.log('📽️ ' + input.skillName);
  console.log('   └─ ' + input.outputFile);
};

/**
 * .what = emit success output for sub-skill mode
 * .why = provides tree-structured feedback when skill runs as part of composite
 */
export const emitSubskillSuccess = (input: { artifactName: string }): void => {
  console.log('   ├─ ✓ ' + input.artifactName);
};

/**
 * .what = emit error output for standalone mode
 * .why = provides lizard vibes error feedback when skill runs directly
 */
export const emitStandaloneError = (input: {
  skillName: string;
  errorInfo: string;
}): void => {
  console.error('🦎 cold snap');
  console.error('');
  console.error('📽️ ' + input.skillName);
  console.error('   └─ ⚠ unavailable: ' + input.errorInfo);
};

/**
 * .what = emit error output for sub-skill mode
 * .why = provides tree-structured error feedback when skill runs as part of composite
 */
export const emitSubskillError = (input: {
  artifactName: string;
  errorInfo: string;
}): void => {
  console.error(
    '   ├─ 🦎 ' +
      input.artifactName +
      ' (unavailable: ' +
      input.errorInfo +
      ')',
  );
};

/**
 * .what = connect to browser via cdp
 * .why = establishes connection to browser for automation
 */
export const connectToBrowser = async (input: {
  wsEndpoint: string;
}): Promise<ConnectedBrowser> => {
  return chromium.connectOverCDP(input.wsEndpoint);
};

/**
 * .what = ensure output directory exists
 * .why = creates parent directories before file write to prevent ENOENT
 */
export const ensureOutputDir = (input: { outputPath: string }): void => {
  const outputDir = path.dirname(input.outputPath);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
};

/**
 * .what = safely extract message from error
 * .why = enables error message access without as cast
 */
export const getErrorMessageSafe = (input: { error: unknown }): string =>
  isError(input.error) ? input.error.message : String(input.error);

/**
 * .what = safely extract stack from error
 * .why = enables error stack access without as cast
 */
export const getErrorStackSafe = (input: {
  error: unknown;
}): string | undefined =>
  isError(input.error) ? input.error.stack : undefined;

export interface SnapshotRunnerInput<T> {
  wsEndpoint: string;
  tabIndex: number;
  expectUrl: string | null;
  session: string;
  outputFile: string;
  standalone: boolean;
  skillName: string;
  snapshotFn: (input: {
    browser: ConnectedBrowser;
    tabIndex: number;
    outputFile: string;
    standalone: boolean;
  }) => Promise<T & { success: boolean }>;
}

/**
 * .what = run snapshot function with standard CLI wrapper
 * .why = eliminates duplication across snapshot CLI entry points
 */
export const runSnapshotWithCli = async <T>(
  input: SnapshotRunnerInput<T>,
): Promise<void> => {
  try {
    const browser = await connectToBrowser({ wsEndpoint: input.wsEndpoint });

    // prove the pinned tab on the connection that captures, before any capture
    getPageForTab({
      browser,
      tabIndex: input.tabIndex,
      expectUrl: input.expectUrl,
      session: input.session,
    });

    const result = await input.snapshotFn({
      browser,
      tabIndex: input.tabIndex,
      outputFile: input.outputFile,
      standalone: input.standalone,
    });
    await browser.close();

    if (!result.success) {
      process.exit(2);
    }
  } catch (e) {
    /**
     * .note = process boundary handler (CLI entry point)
     * .why = .wrap isn't appropriate here because we must exit with codes, not rethrow.
     *        at process boundaries, errors terminate in exit codes for shell callers.
     */
    if (isExpectedHelpfulErrorType({ error: e })) {
      emitExpectedBoundaryError({ error: e, standalone: input.standalone });
      process.exit(determineExitCodeForError({ error: e }));
    }

    // unexpected error: wrap for visibility and exit 1
    const wrapped = new UnexpectedCodePathError(
      'unexpected error in ' + input.skillName,
      {
        tabIndex: input.tabIndex,
        outputFile: input.outputFile,
        originalMessage: getErrorMessageSafe({ error: e }),
        originalStack: getErrorStackSafe({ error: e }),
        hint: 'this should not happen - check originalStack for root cause',
      },
    );
    console.error(formatErrorForTree({ error: wrapped }));
    process.exit(1);
  }
};

/**
 * .what = parse CLI argument by name from argv array
 * .why = eliminates decode-friction from indexOf + positional access pattern
 */
export const getCliArg = (input: {
  args: string[];
  name: string;
}): string | undefined => {
  const flagIndex = input.args.indexOf(`--${input.name}`);
  if (flagIndex < 0) return undefined;
  return input.args[flagIndex + 1];
};

/**
 * .what = check if CLI flag is present in argv array
 * .why = eliminates decode-friction from includes pattern
 */
export const hasCliFlag = (input: { args: string[]; name: string }): boolean =>
  input.args.includes(`--${input.name}`);

/**
 * .what = handle error at process boundary (CLI entry point)
 * .why = eliminates duplicated error handler across CLI orchestrators
 * .note = process boundaries must exit with codes, not rethrow
 */
export const handleProcessBoundaryError = (input: {
  error: unknown;
  skillName: string;
  context: Record<string, unknown>;
}): never => {
  // expected errors: log and exit with semantic code; ✋ for the caller, 💥 for the code
  if (isExpectedHelpfulErrorType({ error: input.error })) {
    const exitCode = determineExitCodeForError({ error: input.error });
    if (exitCode === 2) emitConstraintError({ error: input.error });
    if (exitCode !== 2) emitMalfunctionError({ error: input.error });
    process.exit(exitCode);
  }

  // unexpected error: wrap for visibility and exit 1; its stack is the origin throw's
  const wrapped = new UnexpectedCodePathError(
    'unexpected error in ' + input.skillName,
    {
      ...input.context,
      originalMessage: getErrorMessageSafe({ error: input.error }),
      cause: isError(input.error) ? input.error : undefined,
      hint: 'this should not happen; the stack names the line that threw',
    },
  );
  emitMalfunctionError({ error: wrapped });
  process.exit(1);
};

/**
 * .what = emit snapshot result based on standalone mode
 * .why = eliminates duplicated if/else standalone emit pattern
 */
export const emitSnapshotResultSuccess = (input: {
  standalone: boolean;
  skillName: string;
  artifactName: string;
  outputFile: string;
}): void => {
  if (input.standalone)
    emitStandaloneSuccess({
      skillName: input.skillName,
      outputFile: input.outputFile,
    });
  if (!input.standalone)
    emitSubskillSuccess({ artifactName: input.artifactName });
};

/**
 * .what = emit snapshot error based on standalone mode
 * .why = eliminates duplicated if/else standalone emit pattern
 */
export const emitSnapshotResultError = (input: {
  standalone: boolean;
  skillName: string;
  artifactName: string;
  errorInfo: string;
}): void => {
  if (input.standalone)
    emitStandaloneError({
      skillName: input.skillName,
      errorInfo: input.errorInfo,
    });
  if (!input.standalone)
    emitSubskillError({
      artifactName: input.artifactName,
      errorInfo: input.errorInfo,
    });
};
