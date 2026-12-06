import { spawnSync } from 'child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ConstraintError, MalfunctionError } from 'helpful-errors';

/**
 * .what = shared test utils for browser skill integration tests
 */

// test cache root (isolated from main .cache)
export const CACHE_ROOT = '.temp/.cache';

// skills directory (parent of .test/infra)
export const SKILLS_DIR = dirname(dirname(__dirname));

// clear BROWSER_WS_ENDPOINT so tests use their own session-based endpoints
// clear DISPLAY and WAYLAND_DISPLAY so a hint that names the start mode reads the same on
// every box (HEADLESS); a test that wants a display sets one via skillAt
const env = {
  BHROWSER_CACHE_ROOT: CACHE_ROOT,
  BROWSER_WS_ENDPOINT: '',
  DISPLAY: '',
  WAYLAND_DISPLAY: '',
};

/**
 * .what = get ws endpoint file path for session
 * .why = enables test code to locate browser endpoint for verification
 */
export const getWsEndpointFile = (session: string) =>
  `${CACHE_ROOT}/browser.${session}/ws-endpoint`;

// result of a command execution
export interface RhxResult {
  stdout: string;
  stderr: string;
  combined: string;
  exitCode: number;
}

/**
 * .what = run shell command and return combined output
 * .why = enables test code to invoke skills with isolated cache
 */
export const rhx = (cmd: string): string => {
  const result = rhxFull(cmd);
  return result.combined;
};

/**
 * .what = run shell command and return full result
 * .why = enables test assertions on stdout, stderr, and exit code separately
 */
export const rhxFull = (cmd: string): RhxResult => {
  const result = spawnSync('bash', ['-c', cmd], {
    encoding: 'utf-8',
    env: { ...process.env, ...env },
  });

  // spawn failed - infrastructure malfunction
  if (result.error)
    throw new MalfunctionError('spawn failed', {
      error: result.error.message,
      code: (result.error as NodeJS.ErrnoException).code,
      hint: 'check if bash and required commands are available',
    });

  const exitCode = result.status ?? 1;
  const output: RhxResult = {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    combined: `${result.stdout || ''}${result.stderr || ''}`,
    exitCode,
  };

  // exit 2 = constraint error (caller must fix)
  if (exitCode === 2) {
    throw new ConstraintError('skill constraint not met', {
      command: cmd,
      exitCode,
      stderr: result.stderr,
      stdout: result.stdout,
      hint: 'caller must fix the input or precondition',
    });
  }

  // exit 1 = malfunction (server must fix)
  if (exitCode !== 0) {
    throw new MalfunctionError('skill command failed', {
      command: cmd,
      exitCode,
      stderr: result.stderr,
      stdout: result.stdout,
      hint: 'check stderr for details or run command manually to debug',
    });
  }

  return output;
};

/**
 * .what = run shell command without error on non-zero exit
 * .why = enables test assertions on expected failures
 */
export const rhxNoThrow = (cmd: string): RhxResult => {
  const result = spawnSync('bash', ['-c', cmd], {
    encoding: 'utf-8',
    env: { ...process.env, ...env },
  });

  // spawn failed - infrastructure malfunction
  if (result.error)
    throw new MalfunctionError('spawn failed', {
      error: result.error.message,
      code: (result.error as NodeJS.ErrnoException).code,
      hint: 'check if bash and required commands are available',
    });

  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    combined: `${result.stdout || ''}${result.stderr || ''}`,
    exitCode: result.status ?? 1,
  };
};

/**
 * .what = stop browser session for test cleanup
 * .note = idempotent: safe to call when browser already stopped
 * .note = throws only on malfunction (exit 1), not on absence
 */
export const stopBrowser = (session = 'default') => {
  const result = rhxNoThrow(`rhx browser.stop --session ${session}`);
  // exit 0 = success (browser stopped or already absent)
  // exit 1 = malfunction (unexpected error)
  // .note = browser.stop never exits 2; it's idempotent by design
  if (result.exitCode === 1) {
    throw new MalfunctionError('stopBrowser failed', {
      session,
      exitCode: result.exitCode,
      stderr: result.stderr,
      hint: 'browser stop encountered unexpected error - check stderr for details',
    });
  }
};

/**
 * .what = get the index of the tab whose url browser.describe prints
 * .why = chromium's tab order may vary per run, so a test learns each index at run time
 * .note = describe prints `[N] title`, then the url on the next line (tree-indented)
 */
export const asTabIndexByUrl = (input: { describe: string; url: string }) => {
  const tabs = [...input.describe.matchAll(/\[(\d+)\][^\n]*\n[\s│]*(\S+)/g)];
  const tab = tabs.find((found) => found[2] === input.url);
  if (!tab)
    throw new MalfunctionError('no tab holds the expected url', {
      url: input.url,
      describe: input.describe,
    });
  return Number(tab[1]);
};

// regex constants for snapshot stabilization
// .decode = ANSI escape codes: ESC[ followed by params and 'm' for color/style
const ANSI_ESCAPE_PATTERN = /\x1b\[[0-9;]*m/g;
// .decode = ws endpoint: ws://localhost:PORT/devtools/browser/UUID
const WS_ENDPOINT_PATTERN = /ws:\/\/localhost:\d+\/devtools\/browser\/[a-f0-9-]+/g;
// .decode = port label: "port: 12345"
const PORT_LABEL_PATTERN = /port: \d+/g;
// .decode = port in json context: "port":12345
const PORT_JSON_PATTERN = /"port":\d+/g;
// .decode = compact ISO timestamp: YYYYMMDDTHHmmssZ
const ISOTIME_PATTERN = /\d{8}T\d{6}Z/g;
// .decode = test cache path prefix
const TEMP_CACHE_PATTERN = /\.temp\/\.cache\//g;
// .decode = snapshot file path with session and timestamp
const SNAPSHOT_PATH_PATTERN = /\.cache\/browser\.([\w-]+)\/snapshot\.[^/\s]+/g;
// .decode = absolute path to repo: /home/user/.../repo-name/
const ABSOLUTE_PATH_PATTERN = /\/home\/[^/]+\/[^\s:]+\//g;
// .decode = genTempDir physical dir: /tmp/test-fns/$repo/.temp/$timestamp.$slug.$hash
const TEST_FNS_TEMP_PATTERN = /\/tmp\/test-fns\/[^/\s"]+\/\.temp\/[^/\s"]+/g;
// .decode = genTempDir logical dir under the repo: $REPO/.temp/$timestamp.$slug.$hash
//           (the test cache, $REPO/.temp/.cache/, keeps its name)
const REPO_TEMP_DIR_PATTERN = /\$REPO\/\.temp\/(?!\.cache\/)[^/\s"]+/g;
// .decode = a stack frame in the role's own source: $REPO/browser.action.ts:114:24
//           (a playbook frame, *.play.ts, keeps its line: it names where the caller's code threw)
const ROLE_FRAME_LINE_PATTERN = /(\$REPO\/(?:lib\/)?[\w.]+(?<!\.play)\.ts):\d+:\d+/g;
// .decode = git tree root label: "tree: /abs/path/to/tree"
const TREE_LABEL_PATTERN = /tree: \S+/g;
// .decode = tree root in json context: "tree":"/abs/path/to/tree"
const TREE_JSON_PATTERN = /"tree":"[^"]+"/g;

// named transformers for snapshot stabilization
const stripAnsiCodes = (s: string) => s.replace(ANSI_ESCAPE_PATTERN, '');
const redactWsEndpoint = (s: string) =>
  s.replace(WS_ENDPOINT_PATTERN, 'ws://localhost:PORT/devtools/browser/UUID');
const redactPort = (s: string) =>
  s
    .replace(PORT_LABEL_PATTERN, 'port: PORT')
    .replace(PORT_JSON_PATTERN, '"port":PORT');
const redactIsotime = (s: string) => s.replace(ISOTIME_PATTERN, 'ISOTIME');
const normalizeTempCachePath = (s: string) =>
  s.replace(TEMP_CACHE_PATTERN, '.cache/');
const redactSnapshotPath = (s: string) =>
  s.replace(SNAPSHOT_PATH_PATTERN, '.cache/browser.$1/snapshot.ISOTIME.tabN');
const redactAbsolutePath = (s: string) =>
  s.replace(ABSOLUTE_PATH_PATTERN, '$REPO/');
const redactTreeRoot = (s: string) => {
  // every path under the printed tree root (e.g. a state file) reads relative to $TREE
  const treeRoot =
    s.match(/^[\s│├└─]*tree: (\S+)/m)?.[1] ??
    s.match(/"tree":"([^"]+)"/)?.[1] ??
    null;
  // .note = strip an end slash, so the split matches whether or not the label carries one
  const treeRootBare = treeRoot?.replace(/\/+$/, '') ?? null;
  const rootRedacted = treeRootBare
    ? s.split(treeRootBare + '/').join('$TREE/')
    : s;
  return rootRedacted
    .replace(TREE_LABEL_PATTERN, 'tree: $TREE')
    .replace(TREE_JSON_PATTERN, '"tree":"$TREE"');
};

/**
 * .what = fold playwright's download stream into one marker line
 * .why = the role's own lines (and rhx's run header) are stable; the installer's progress bars
 *        and host lines vary per run, so they collapse to `[installer stream]` for a snapshot
 */
export const asInstallStreamFolded = (input: { output: string }): string => {
  const isRoleLine = (line: string): boolean =>
    line === '' ||
    line.startsWith('🪨') ||
    line.startsWith('🦎') ||
    line.startsWith('📽️') ||
    line.startsWith('   ├─') ||
    line.startsWith('   └─');
  return input.output
    .split('\n')
    .map((line) => (isRoleLine(line) ? line : '   │  [installer stream]'))
    .filter((line, index, lines) => line !== lines[index - 1])
    .join('\n');
};

/**
 * .what = redact dynamic values in output for stable snapshots
 * .why = timestamps, ports, UUIDs, paths change between runs
 */
export const asStableSnapshot = (output: string) => {
  // a json value that is the repo root itself names the checkout dir, which differs per clone
  // .note = after the tree redaction, which must read the tree root unredacted
  // a cache path under the repo root keeps its shape (session dir, snapshot dir), so a reviewer
  // sees where output lands; the generic absolute-path cut below would keep only the file name
  const stripped = redactTreeRoot(stripAnsiCodes(output))
    .split(`"${process.cwd()}"`)
    .join('"$CWD"')
    .split(`${process.cwd()}/.temp/.cache/`)
    .join('$REPO/.temp/.cache/')
    .split(`${process.cwd()}/.cache/`)
    .join('$REPO/.cache/')
    .split(`${process.cwd()}/.temp/`)
    .join('$REPO/.temp/')
    .replace(REPO_TEMP_DIR_PATTERN, '$TEMP')
    .split(`${homedir()}/.cache/`)
    .join('$HOME/.cache/');
  const wsRedacted = redactWsEndpoint(stripped);
  const portRedacted = redactPort(wsRedacted);
  const timeRedacted = redactIsotime(portRedacted);
  const pathNormalized = normalizeTempCachePath(timeRedacted);
  const snapshotRedacted = redactSnapshotPath(pathNormalized);
  const absolutePathRedacted = redactAbsolutePath(snapshotRedacted);
  // a role frame's line moves with every edit to the role's source; its file name is the signal
  return absolutePathRedacted
    .replace(TEST_FNS_TEMP_PATTERN, '$TEMP')
    .replace(ROLE_FRAME_LINE_PATTERN, '$1:LINE');
};

/**
 * .what = redact tab indexes in skill output, and put each list of tabs in url order
 * .why = chromium's tab order may vary per run, so a pinned index or a pinned line order
 *        would flake; the list content is what a snapshot must hold
 * .note = a list is a run of candidate lines (`│  ├─ tab N: <url>`) or of retry lines
 *         (`rhx browser.…`); each run is sorted by its text, and candidate glyphs re-drawn
 */
export const asTabOrderStable = (output: string): string => {
  const redacted = output
    .replace(/(tab:? |--tab )\d+/g, '$1N')
    .replace(/("tabIndex":)\d+/g, '$1N');
  const isCandidateLine = (line: string) =>
    /^\s+│ {2}[├└]─ tab N: /.test(line);
  const isRetryLine = (line: string) => /^\s+rhx browser\./.test(line);
  const asKindOf = (line: string) => {
    if (isCandidateLine(line)) return 'candidate';
    if (isRetryLine(line)) return 'retry';
    return null;
  };
  const runs = redacted.split('\n').reduce<string[][]>((acc, line) => {
    const prior = acc[acc.length - 1];
    const kind = asKindOf(line);
    if (prior && kind && asKindOf(prior[0] ?? '') === kind)
      return [...acc.slice(0, -1), [...prior, line]];
    return [...acc, [line]];
  }, []);
  const asGlyphless = (line: string) => line.replace(/[├└]─/, '');
  return runs
    .map((run) => {
      if (!asKindOf(run[0] ?? '')) return run;
      const sorted = [...run].sort((a, b) =>
        asGlyphless(a).localeCompare(asGlyphless(b)),
      );
      if (!isCandidateLine(run[0] ?? '')) return sorted;
      return sorted.map((line, index) =>
        line.replace(/[├└]─/, index === sorted.length - 1 ? '└─' : '├─'),
      );
    })
    .flat()
    .join('\n');
};

/**
 * .what = run skill shell executable directly (for testing unlinked skills)
 * .why = rhx requires skills to be linked; direct execution allows testing
 */

// run skill executable directly, capture stdout and stderr
export const skill = (cmd: string): string => {
  const result = skillFull(cmd);
  return result.combined;
};

// run skill executable and return full result
export const skillFull = (cmd: string): RhxResult => {
  // transform 'browser.foo ...' to 'bash $SKILLS_DIR/browser.foo.sh ...'
  const execCmd = cmd.replace(
    /^(browser\.\S+)/,
    `bash ${SKILLS_DIR}/$1.sh`,
  );
  const result = spawnSync('bash', ['-c', execCmd], {
    encoding: 'utf-8',
    env: { ...process.env, ...env },
  });

  // spawn failed - infrastructure malfunction
  if (result.error)
    throw new MalfunctionError('spawn failed', {
      error: result.error.message,
      code: (result.error as NodeJS.ErrnoException).code,
      hint: 'check if bash and required commands are available',
    });

  const exitCode = result.status ?? 1;
  const output: RhxResult = {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    combined: `${result.stdout || ''}${result.stderr || ''}`,
    exitCode,
  };

  // exit 2 = constraint error (caller must fix)
  if (exitCode === 2) {
    throw new ConstraintError('skill constraint not met', {
      command: cmd,
      exitCode,
      stderr: result.stderr,
      stdout: result.stdout,
      hint: 'caller must fix the input or precondition',
    });
  }

  // exit 1 = malfunction (server must fix)
  if (exitCode !== 0) {
    throw new MalfunctionError('skill executable failed', {
      command: cmd,
      exitCode,
      stderr: result.stderr,
      stdout: result.stdout,
      hint: 'check stderr for details or run skill directly to debug',
    });
  }

  return output;
};

/**
 * .what = run a skill executable from a chosen cwd, with env overrides, no throw
 * .why = the per-tree namespace, a relative --play path, and a clean chromium cache
 *        each depend on where the skill runs and what env it sees
 * .note = BHROWSER_CACHE_ROOT defaults to the absolute test cache, so a foreign cwd still
 *         finds the test browsers; pass BHROWSER_CACHE_ROOT: '' to fall back to <tree root>/.cache
 */
export const skillAt = (input: {
  cmd: string;
  cwd: string;
  env: Record<string, string>;
}): RhxResult => {
  const execCmd = input.cmd.replace(
    /^(browser\.\S+)/,
    `bash ${SKILLS_DIR}/$1.sh`,
  );
  const result = spawnSync('bash', ['-c', execCmd], {
    encoding: 'utf-8',
    cwd: input.cwd,
    env: {
      ...process.env,
      ...env,
      BHROWSER_CACHE_ROOT: join(process.cwd(), CACHE_ROOT),
      ...input.env,
    },
  });

  // spawn failed - infrastructure malfunction
  if (result.error)
    throw new MalfunctionError('spawn failed', {
      error: result.error.message,
      code: (result.error as NodeJS.ErrnoException).code,
      hint: 'check if bash and required commands are available',
    });

  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    combined: `${result.stdout || ''}${result.stderr || ''}`,
    exitCode: result.status ?? 1,
  };
};

// run skill executable without error on non-zero exit
export const skillNoThrow = (cmd: string): RhxResult => {
  const execCmd = cmd.replace(
    /^(browser\.\S+)/,
    `bash ${SKILLS_DIR}/$1.sh`,
  );
  const result = spawnSync('bash', ['-c', execCmd], {
    encoding: 'utf-8',
    env: { ...process.env, ...env },
  });

  // spawn failed - infrastructure malfunction
  if (result.error)
    throw new MalfunctionError('spawn failed', {
      error: result.error.message,
      code: (result.error as NodeJS.ErrnoException).code,
      hint: 'check if bash and required commands are available',
    });

  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    combined: `${result.stdout || ''}${result.stderr || ''}`,
    exitCode: result.status ?? 1,
  };
};
