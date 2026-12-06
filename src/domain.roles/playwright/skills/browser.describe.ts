/**
 * .what = describe tabs open in the persistent browser
 * .why = enables CLI invocation with proper error handle via tsx
 */
import type { Page } from 'playwright';

import { getFocusedPageIndex } from './browser.tabs';
import { asCdpPortFromWsEndpoint } from './lib/asCdpPortFromWsEndpoint';
import {
  type ConnectedBrowser,
  connectToBrowser,
  getCliArg,
  getPagesFromPrimaryContext,
  handleProcessBoundaryError,
  isExpectedContextError,
} from './lib/shared';

/**
 * .what = get page info with fallback for context errors
 * .why = gracefully handles destroyed/unavailable pages
 */
const getPageInfo = async (input: {
  page: Page;
}): Promise<{ title: string; url: string; available: boolean }> => {
  try {
    const title = await input.page.title();
    const url = input.page.url();
    return { title: title || '(no title)', url, available: true };
  } catch (err) {
    if (!isExpectedContextError({ error: err })) throw err;
    return {
      title: '(page unavailable)',
      url: '(context destroyed)',
      available: false,
    };
  }
};

/**
 * .what = get tree prefix for index
 * .why = formats tree structure with correct branch character
 */
const getTreePrefix = (input: {
  index: number;
  total: number;
}): { prefix: string; indent: string } => {
  const isLast = input.index === input.total - 1;
  return {
    prefix: isLast ? '   └─' : '   ├─',
    indent: isLast ? '      ' : '   │  ',
  };
};

/**
 * .what = format focused marker
 * .why = indicates which tab has focus in output
 */
const getFocusedMarker = (input: {
  index: number;
  focusedIndex: number;
}): string => (input.index === input.focusedIndex ? ' ← focused' : '');

/**
 * .what = emit the namespace lines (tree, session, port)
 * .why = communicator encapsulates console.log I/O shared by both headers
 */
const emitNamespaceLines = (input: {
  tree: string;
  session: string;
  port: string | null;
}): void => {
  console.log('   ├─ tree: ' + input.tree);
  console.log('   ├─ session: ' + input.session);
  console.log('   ├─ port: ' + (input.port ?? 'unknown'));
};

/**
 * .what = emit describe header output
 * .why = communicator encapsulates console.log I/O for describe header
 */
const emitDescribeHeader = (input: {
  tree: string;
  session: string;
  port: string | null;
  tabCount: number;
}): void => {
  console.log('🦎 rock solid');
  console.log('');
  console.log('📽️ browser.describe');
  emitNamespaceLines(input);
  console.log('   ├─ tabs: ' + input.tabCount);
  console.log('   │');
};

/**
 * .what = emit no contexts found output
 * .why = communicator encapsulates console.log I/O for empty state
 */
const emitNoContextsFound = (input: {
  tree: string;
  session: string;
  port: string | null;
}): void => {
  console.log('🦎 rock solid');
  console.log('');
  console.log('📽️ browser.describe');
  emitNamespaceLines(input);
  console.log('   │');
  console.log('   └─ no browser contexts found');
};

/**
 * .what = emit page entry lines
 * .why = communicator encapsulates console.log I/O for page output
 */
const emitPageEntry = (input: { lines: string[] }): void => {
  input.lines.forEach((line) => console.log(line));
};

/**
 * .what = format page entry for tree output
 * .why = creates formatted line(s) for a single tab
 */
const formatPageEntry = async (input: {
  page: Page;
  index: number;
  total: number;
  focusedIndex: number;
}): Promise<string[]> => {
  const { prefix, indent } = getTreePrefix({
    index: input.index,
    total: input.total,
  });
  const focusedMarker = getFocusedMarker({
    index: input.index,
    focusedIndex: input.focusedIndex,
  });
  const info = await getPageInfo({ page: input.page });
  return [
    prefix + ' [' + input.index + '] ' + info.title + focusedMarker,
    indent + info.url,
  ];
};

/**
 * .what = print all pages as tree
 * .why = outputs all tabs in lizard vibes tree format
 */
const printPagesAsTree = async (input: {
  pages: Page[];
  focusedIndex: number;
}): Promise<void> => {
  const total = input.pages.length;
  for (const [index, page] of input.pages.entries()) {
    const lines = await formatPageEntry({
      page,
      index,
      total,
      focusedIndex: input.focusedIndex,
    });
    emitPageEntry({ lines });
  }
};

/**
 * .what = describe tabs in browser
 * .why = core logic for tab enumeration
 */
export const describeTabs = async (input: {
  browser: ConnectedBrowser;
  tree: string;
  session: string;
  port: string | null;
}): Promise<{
  session: string;
  tabCount: number;
  focusedIndex: number;
} | null> => {
  const pages = getPagesFromPrimaryContext({ browser: input.browser });

  const namespace = {
    tree: input.tree,
    session: input.session,
    port: input.port,
  };

  if (pages.length === 0) {
    emitNoContextsFound(namespace);
    return null;
  }

  emitDescribeHeader({ ...namespace, tabCount: pages.length });

  const focusedIndex = await getFocusedPageIndex({ pages });
  await printPagesAsTree({ pages, focusedIndex });

  return {
    session: input.session,
    tabCount: pages.length,
    focusedIndex,
  };
};

/**
 * .what = run describe as CLI entry point
 * .why = enables invocation from shell scripts via tsx
 */
const runBrowserDescribe = async (args: {
  wsEndpoint: string;
  session: string;
  tree: string;
}): Promise<void> => {
  try {
    const browser = await connectToBrowser({ wsEndpoint: args.wsEndpoint });
    await describeTabs({
      browser,
      tree: args.tree,
      session: args.session,
      port: asCdpPortFromWsEndpoint({ wsEndpoint: args.wsEndpoint }),
    });
    await browser.close();
  } catch (e) {
    handleProcessBoundaryError({
      error: e,
      skillName: 'browser.describe',
      context: { session: args.session },
    });
  }
};

// CLI entry point: invoke when run directly via tsx
// usage: tsx browser.describe.ts --wsEndpoint WS_URL --session NAME
if (require.main === module) {
  const args = process.argv.slice(2);

  const wsEndpoint = getCliArg({ args, name: 'wsEndpoint' });
  const session = getCliArg({ args, name: 'session' });
  const tree = getCliArg({ args, name: 'tree' });

  if (!wsEndpoint || !session || !tree) {
    console.error(
      'usage: tsx browser.describe.ts --wsEndpoint WS_URL --session NAME --tree PATH',
    );
    process.exit(2);
  }

  void runBrowserDescribe({ wsEndpoint, session, tree });
}
