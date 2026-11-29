import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { ConstraintError, MalfunctionError } from 'helpful-errors';

import { asSkillExecCmd } from './asSkillExecCmd';
import { execBashCommand } from './execBashCommand';

/**
 * .what = shared test utils for browser skill integration tests
 */

// test cache root (isolated from main .cache)
export const CACHE_ROOT = '.temp/.cache';

// skills directory (parent of .test/infra)
export const SKILLS_DIR = dirname(dirname(__dirname));

/**
 * .what = the env every skill test runs under
 * .why = BROWSER_WS_ENDPOINT='' sends each test to its own session's endpoint;
 *        DISPLAY='' and WAYLAND_DISPLAY='' keep every test off the human's real screen
 *        (a test that needs a screen fakes one, via display.ts genFakeHostScreen)
 */
const env = {
  CACHE_ROOT,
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
 * .what = return a command's result, or throw by its exit code
 * .why = exit 2 = the caller must fix (ConstraintError); any other non-zero = a malfunction
 */
const getResultOrThrow = (input: { cmd: string; result: RhxResult }) => {
  // exit 2 = constraint error (caller must fix)
  if (input.result.exitCode === 2)
    throw new ConstraintError('skill constraint not met', {
      command: input.cmd,
      exitCode: input.result.exitCode,
      stderr: input.result.stderr,
      stdout: input.result.stdout,
      hint: 'caller must fix the input or precondition',
    });

  // any other non-zero exit = malfunction (server must fix)
  if (input.result.exitCode !== 0)
    throw new MalfunctionError('skill command failed', {
      command: input.cmd,
      exitCode: input.result.exitCode,
      stderr: input.result.stderr,
      stdout: input.result.stdout,
      hint: 'check stderr for details or run the command by hand to debug',
    });

  return input.result;
};

/**
 * .what = run shell command and return combined output
 * .why = enables test code to invoke skills with isolated cache
 */
export const rhx = (cmd: string): string => rhxFull(cmd).combined;

/**
 * .what = run shell command and return full result; throws on any non-zero exit
 * .why = enables test assertions on stdout, stderr, and exit code separately
 */
export const rhxFull = (cmd: string): RhxResult =>
  getResultOrThrow({
    cmd,
    result: execBashCommand({ cmd, env: { ...process.env, ...env } }),
  });

/**
 * .what = run shell command without error on non-zero exit
 * .why = enables test assertions on expected failures
 */
export const rhxNoThrow = (cmd: string): RhxResult =>
  execBashCommand({ cmd, env: { ...process.env, ...env } });

/**
 * .what = stop browser session for test cleanup
 * .why = each suite starts from no browser and leaves none behind
 * .note = idempotent: safe to call when browser already stopped
 * .note = throws on any non-zero exit: an absent browser exits 0, so any other code is a real failure
 */
export const stopBrowser = (session = 'default') => {
  const result = rhxNoThrow(`rhx browser.stop --session '${session}'`);
  if (result.exitCode !== 0) {
    throw new MalfunctionError('stopBrowser failed', {
      session,
      exitCode: result.exitCode,
      stderr: result.stderr,
      hint: 'browser stop encountered unexpected error - check stderr for details',
    });
  }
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
// .decode = port in a fuser arg: 12345/tcp
const PORT_TCP_PATTERN = /\b\d+\/tcp\b/g;
// .decode = compact ISO timestamp: YYYYMMDDTHHmmssZ
const ISOTIME_PATTERN = /\d{8}T\d{6}Z/g;
// .decode = test cache path prefix
const TEMP_CACHE_PATTERN = /\.temp\/\.cache\//g;
// .decode = snapshot file path with session and timestamp
const SNAPSHOT_PATH_PATTERN = /\.cache\/browser\.([\w-]+)\/snapshot\.[^/\s]+/g;
// .decode = an absolute path under the repo root, up to its last dir: <repo>/.../
// .note = anchored on the repo root (the jest cwd), so it holds on any host's home layout
const ABSOLUTE_PATH_PATTERN = new RegExp(
  `${process.cwd().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[^\\s:]*/`,
  'g',
);
// .decode = the bare repo root, as a `cd <dir> &&` prefix prints it
const REPO_ROOT_PATTERN = new RegExp(
  process.cwd().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  'g',
);

// named transformers for snapshot stabilization
const stripAnsiCodes = (s: string) => s.replace(ANSI_ESCAPE_PATTERN, '');
const redactWsEndpoint = (s: string) =>
  s.replace(WS_ENDPOINT_PATTERN, 'ws://localhost:PORT/devtools/browser/UUID');
const redactPort = (s: string) =>
  s
    .replace(PORT_LABEL_PATTERN, 'port: PORT')
    .replace(PORT_JSON_PATTERN, '"port":PORT')
    .replace(PORT_TCP_PATTERN, 'PORT/tcp');
const redactIsotime = (s: string) => s.replace(ISOTIME_PATTERN, 'ISOTIME');
const normalizeTempCachePath = (s: string) =>
  s.replace(TEMP_CACHE_PATTERN, '.cache/');
const redactSnapshotPath = (s: string) =>
  s.replace(SNAPSHOT_PATH_PATTERN, '.cache/browser.$1/snapshot.ISOTIME.tabN');
const redactAbsolutePath = (s: string) =>
  s.replace(ABSOLUTE_PATH_PATTERN, '$REPO/');
const redactRepoRoot = (s: string) => s.replace(REPO_ROOT_PATTERN, '$REPO');

/**
 * .what = redact dynamic values in output for stable snapshots
 * .why = timestamps, ports, UUIDs, and paths change between runs
 */
export const asStableSnapshot = (output: string) => {
  const stripped = stripAnsiCodes(output);
  const wsRedacted = redactWsEndpoint(stripped);
  const portRedacted = redactPort(wsRedacted);
  const timeRedacted = redactIsotime(portRedacted);
  const pathNormalized = normalizeTempCachePath(timeRedacted);
  const snapshotRedacted = redactSnapshotPath(pathNormalized);
  const absolutePathRedacted = redactAbsolutePath(snapshotRedacted);
  return redactRepoRoot(absolutePathRedacted);
};

/**
 * .what = run skill shell executable directly, return combined stdout and stderr
 * .why = rhx requires skills to be linked; a direct run lets a test reach an unlinked skill
 */
export const skill = (cmd: string): string => skillFull(cmd).combined;

/**
 * .what = run skill shell executable directly, return the full result
 * .why = enables assertions on stdout, stderr, and exit code; throws on any non-zero exit
 */
export const skillFull = (cmd: string): RhxResult =>
  getResultOrThrow({
    cmd,
    result: execBashCommand({
      cmd: asSkillExecCmd({ cmd, skillsDir: SKILLS_DIR }),
      env: { ...process.env, ...env },
    }),
  });

/**
 * .what = run skill shell executable directly, with no throw on a non-zero exit
 * .why = enables assertions on expected failures
 * .note = envOverride may set only a fake screen (DISPLAY, or a fake WAYLAND_DISPLAY name
 *         that no compositor serves), a narrowed PATH, or a fake HOME; the isolation keys
 *         (CACHE_ROOT, BROWSER_WS_ENDPOINT) stay fixed
 */
export const skillNoThrow = (
  cmd: string,
  envOverride: {
    DISPLAY?: string;
    WAYLAND_DISPLAY?: string;
    PATH?: string;
    HOME?: string;
  } = {},
): RhxResult =>
  execBashCommand({
    cmd: asSkillExecCmd({ cmd, skillsDir: SKILLS_DIR }),
    env: { ...process.env, ...env, ...envOverride },
  });

/**
 * .what = run a skill shell executable in the background; settle once it exits
 * .why = lets a test act on a session while its start is still under way
 * .note = same isolation keys as skillNoThrow
 */
export const skillInBackground = (
  cmd: string,
  envOverride: { DISPLAY?: string; PATH?: string; HOME?: string } = {},
): { done: Promise<RhxResult> } => {
  const child = spawn('bash', ['-c', asSkillExecCmd({ cmd, skillsDir: SKILLS_DIR })], {
    env: { ...process.env, ...env, ...envOverride },
  });
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
  child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
  const done = new Promise<RhxResult>((settle) =>
    child.on('close', (code) => {
      const stdout = Buffer.concat(stdoutChunks).toString('utf-8');
      const stderr = Buffer.concat(stderrChunks).toString('utf-8');
      settle({
        exitCode: code ?? 1,
        stdout,
        stderr,
        combined: stdout + stderr,
      });
    }),
  );
  return { done };
};
