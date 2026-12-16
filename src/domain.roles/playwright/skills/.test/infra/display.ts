import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ConstraintError, MalfunctionError } from 'helpful-errors';

import { asErrnoCode } from './asErrnoCode';
import { asSkillExecCmd } from './asSkillExecCmd';
import { CACHE_ROOT, SKILLS_DIR } from './browser';

/**
 * .what = shared test utils for the ghost/shown display design
 * .why = every display test must prove where a window lands, and must never
 *        reach the human's real screen; a fake host screen stands in for it
 */

// the bound every poll here takes by default: a process exits a beat after its signal
const WAIT_BOUND_MS_DEFAULT = 5_000;

// the display record a session's start writes
export interface DisplayRecord {
  mode: 'headfull' | 'headless';
  display: 'ghost' | 'shown' | 'none';
  chromiumPid: number | null;
  xvfb: { display: string; pid: number; auth: string } | null;
  mirror: { x11vncPid: number; viewerPid: number; port: number } | null;
}

/**
 * .what = read the display record for a session (null if absent)
 * .why = the record names each process a start or switch made; tests assert on those pids
 */
export const getDisplayRecord = (session: string): DisplayRecord | null => {
  const file = `${getSessionDir(session)}/display.json`;
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
};

/**
 * .what = get the session dir for a session
 * .why = one formula for the path the skills write to, so no test rebuilds it by hand
 */
export const getSessionDir = (session: string) =>
  `${CACHE_ROOT}/browser.${session}`;

/**
 * .what = remove a session dir
 * .why = a file from a prior run (a log, a record) could otherwise pass for this run's
 */
export const delSessionDir = (session: string): void =>
  fs.rmSync(getSessionDir(session), { recursive: true, force: true });

/**
 * .what = check whether a pid is alive
 * .why = proves a stop or switch took down exactly the processes it should, and no others
 * .note = a zombie (state Z) has exited and awaits its reaper, so it reads as dead
 */
export const isPidAlive = (pid: number | null | undefined): boolean => {
  if (!pid) return false;
  const statFile = `/proc/${pid}/stat`;
  if (!fs.existsSync(statFile)) return false;
  // .decode = /proc/pid/stat reads: pid (comm) state ...; state follows the last ')'
  const stat = fs.readFileSync(statFile, 'utf-8');
  const state = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
  return state !== 'Z';
};

/**
 * .what = get the pids of every live process whose command line holds a fragment
 * .why = proves a failed start left no orphan, even where the record that named it is gone
 */
export const getAllPidsWithCmdline = (input: { fragment: string }): number[] =>
  fs
    .readdirSync('/proc')
    .filter((entry) => /^\d+$/.test(entry))
    .map(Number)
    .filter((pid) => {
      const cmdline = (() => {
        // .note = a process may exit between the readdir and the read; it then holds no fragment
        try {
          return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8');
        } catch (error) {
          const code = asErrnoCode(error);
          if (code !== 'ENOENT' && code !== 'ESRCH') throw error;
          return '';
        }
      })();
      return cmdline.includes(input.fragment) && isPidAlive(pid);
    });

/**
 * .what = kill every live process whose command line holds a fragment
 * .why = a prior run cut short can leave a session's processes behind; a case that
 *        asserts "no orphan" must start from none, or it reads the prior run's leftovers
 */
export const delAllPidsWithCmdline = (input: { fragment: string }): void =>
  getAllPidsWithCmdline(input).forEach((pid) => {
    // .note = a process may exit between the scan and the kill; that is the goal state
    try {
      process.kill(pid, 'SIGKILL');
    } catch (error) {
      if (asErrnoCode(error) !== 'ESRCH') throw error;
    }
  });

/**
 * .what = require Xvfb on PATH, or fail loud
 * .why = a spawn of an absent binary emits an unhandled error event with no hint,
 *        so the fake host's own start checks first, for every caller
 */
const requireXvfb = (context: { env: NodeJS.ProcessEnv }): void => {
  const probe = spawnSync('bash', ['-c', 'command -v Xvfb'], {
    env: context.env,
  });

  // the probe itself could not run: the fault is the probe, not Xvfb
  if (probe.error)
    throw new MalfunctionError('the probe for Xvfb could not run', {
      error: probe.error.message,
      hint: 'is bash on PATH?',
    });

  // the probe ran and found no Xvfb
  if (probe.status !== 0)
    throw new ConstraintError(
      'Xvfb not found; the fake host screen cannot start',
      { hint: 'install it via: sudo apt-get install xvfb' },
    );
};

/**
 * .what = start an Xvfb that stands in for the human's screen
 * .why = shown tests need a screen to draw on; this one is the test's own,
 *        so no test ever draws a window onto a real screen
 * .note = context.env is the env the Xvfb probe and spawn see; a test of the no-Xvfb seat
 *         injects a PATH without it
 */
export const genFakeHostScreen = async (
  context: { env: NodeJS.ProcessEnv } = { env: process.env },
): Promise<{
  display: string;
  stop: () => void;
}> => {
  requireXvfb(context);
  const fdFile = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'fake-host-')),
    'displayfd',
  );
  const fd = fs.openSync(fdFile, 'w');
  const child = spawn(
    'Xvfb',
    ['-displayfd', '3', '-nolisten', 'tcp', '-screen', '0', '1280x800x24'],
    {
      stdio: ['ignore', 'ignore', 'ignore', fd],
      detached: true,
      env: context.env,
    },
  );
  fs.closeSync(fd);
  child.unref();
  const stop = (): void => {
    if (!child.pid) return;
    // .note = a host node saw exit is done; a second SIGTERM could hit a recycled pid
    if (child.exitCode !== null || child.signalCode !== null) return;
    // .note = a host that exited before node saw it is the goal too; its stop must not
    //         mask the error that a caller raises after it
    try {
      process.kill(child.pid, 'SIGTERM');
    } catch (error) {
      if (asErrnoCode(error) !== 'ESRCH') throw error;
    }
  };
  const displayNumber = await getPolledUntil({
    read: () => fs.readFileSync(fdFile, 'utf-8').trim(),
    fits: (text) => text.length > 0,
    withinMs: WAIT_BOUND_MS_DEFAULT,
  });

  // a host that never named its display is stopped here, since no caller gets its handle
  if (!displayNumber) {
    stop();
    throw new MalfunctionError('fake host screen did not start', {
      withinMs: WAIT_BOUND_MS_DEFAULT,
      hint: 'Xvfb is on PATH but named no display within the bound; run Xvfb -displayfd 1 by hand to see why',
    });
  }
  return { display: `:${displayNumber}`, stop };
};

/**
 * .what = list the names of the top-level windows mapped on an X display
 * .why = proves whether a window landed on a screen
 */
export const getMappedWindowNames = (input: {
  display: string;
  auth: string | null;
}): string[] => {
  const result = spawnSync('xwininfo', ['-root', '-children'], {
    encoding: 'utf-8',
    env: {
      ...process.env,
      DISPLAY: input.display,
      ...(input.auth ? { XAUTHORITY: input.auth } : {}),
    },
  });
  if (result.status !== 0)
    throw new MalfunctionError('xwininfo failed', {
      display: input.display,
      stderr: result.stderr,
    });
  // .decode = each child line reads: 0x1a00001 "name": ("class" "Class") WxH+X+Y +X+Y
  //           or, for an unnamed window: 0x1a00001 (has no name): () WxH+X+Y +X+Y
  return result.stdout
    .split('\n')
    .filter((line) => /^\s+0x[0-9a-f]+ /.test(line))
    .map((line) => line.replace(/^\s+0x[0-9a-f]+ ("([^"]*)"|\(has no name\)).*$/, '$2'));
};

/**
 * .what = wait until an X display's mapped window count fits a check (bounded)
 * .why = a viewer maps its window a beat after its vnc handshake
 */
export const getMappedWindowNamesWhen = async (input: {
  display: string;
  auth: string | null;
  fits: (names: string[]) => boolean;
}): Promise<string[]> =>
  getPolledUntil({
    read: () => getMappedWindowNames(input),
    fits: input.fits,
    withinMs: WAIT_BOUND_MS_DEFAULT,
  });

/**
 * .what = re-read a value every 100ms until it fits, bounded at withinMs; return the last read
 * .why = the one poll that every wait here shares; the caller asserts on what it returns,
 *        so a value that never fits still shows up in the failed assertion
 */
const getPolledUntil = async <T>(input: {
  read: () => T;
  fits: (value: T) => boolean;
  withinMs: number;
}): Promise<T> => {
  for (const _ of Array.from({ length: Math.ceil(input.withinMs / 100) })) {
    const value = input.read();
    if (input.fits(value)) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  return input.read();
};

/**
 * .what = wait until a check holds (bounded at 5s, or withinMs); fail loud if it never does
 * .why = a signaled process exits a beat after the signal; a test that reads
 *        state before then reads a race, not the skill
 * .note = a wait on a launch's progress (a chromium lookup, then a spawn) passes a wider
 *         withinMs: under a full suite's load, that work alone can outrun 5s
 */
export const waitUntil = async (
  fits: () => boolean,
  options: { withinMs: number } = { withinMs: WAIT_BOUND_MS_DEFAULT },
): Promise<void> => {
  const held = await getPolledUntil({
    read: fits,
    fits: (value) => value,
    withinMs: options.withinMs,
  });
  if (!held)
    throw new MalfunctionError('waitUntil: the check never held in time', {
      withinMs: options.withinMs,
    });
};

/**
 * .what = build a PATH dir that holds every command on PATH except the named ones
 * .why = proves the fail-loud path for an absent tool, with no change to the host
 */
export const genPathWithout = (input: { absent: string[] }): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'path-without-'));
  const dirsOnPath = (process.env.PATH ?? '').split(':').filter(Boolean);
  for (const dirOnPath of dirsOnPath) {
    if (!fs.existsSync(dirOnPath)) continue;
    for (const name of fs.readdirSync(dirOnPath)) {
      if (input.absent.includes(name)) continue;
      const target = path.join(dirOnPath, name);
      const link = path.join(dir, name);
      if (fs.existsSync(link)) continue;
      fs.symlinkSync(target, link);
    }
  }
  return dir;
};

/**
 * .what = build a dir that holds one fake command, for the front of a PATH
 * .why = proves a failure path of a tool (Xvfb, the vnc viewer) with no change to the host
 */
export const genFakeCommandDir = (input: {
  name: string;
  body: string[];
}): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `fake-${input.name}-`));
  const bin = path.join(dir, input.name);
  fs.writeFileSync(bin, ['#!/usr/bin/env bash', ...input.body, ''].join('\n'));
  fs.chmodSync(bin, 0o755);
  return dir;
};

/**
 * .what = read a live process's command line, from /proc, as one space-joined text
 * .why = proves which flags a launch handed to chromium
 * .note = chrome rewrites its process title into one space-joined string (and over its
 *         env region), so the text form is the one stable shape to assert on
 */
export const getProcCmdline = (pid: number): string =>
  fs.readFileSync(`/proc/${pid}/cmdline`, 'utf-8').split('\0').join(' ');

/**
 * .what = build a HOME whose playwright cache holds a fake chromium
 * .why = proves the launch-failure paths (#25) with no change to the real install
 */
export const genFakeChromiumHome = (input: { body: string[] }): string => {
  const dryRun = spawnSync(
    'npx',
    ['playwright', 'install', 'chromium', '--dry-run'],
    { encoding: 'utf-8' },
  );
  // .decode = dry-run prints the install dir, e.g. ~/.cache/ms-playwright/chromium-1187
  const version = (dryRun.stdout ?? '').match(/chromium-\d+/)?.[0];
  if (!version)
    throw new MalfunctionError('playwright dry-run named no chromium version', {
      stdout: dryRun.stdout,
      stderr: dryRun.stderr,
    });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-chromium-home-'));
  const binDir = path.join(
    home,
    '.cache',
    'ms-playwright',
    version,
    'chrome-linux',
  );
  fs.mkdirSync(binDir, { recursive: true });
  const bin = path.join(binDir, 'chrome');
  fs.writeFileSync(bin, ['#!/usr/bin/env bash', ...input.body, ''].join('\n'));
  fs.chmodSync(bin, 0o755);
  return home;
};

/**
 * .what = run a raw shell command under a pseudo terminal, as a human at their own terminal would
 * .why = proves a skill behaves the same from a human's own terminal as from a clone's shell
 */
export const shellInTty = (
  cmd: string,
  envOverride: { DISPLAY?: string; PATH?: string; HOME?: string },
): { output: string; exitCode: number } => {
  const result = spawnSync(
    'script',
    ['-qec', cmd, '/dev/null'],
    {
      encoding: 'utf-8',
      env: {
        ...process.env,
        CACHE_ROOT,
        BROWSER_WS_ENDPOINT: '',
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
        ...envOverride,
      },
      // .why = spawnSync blocks the event loop, so only this bound can end a hung skill
      timeout: 300_000,
    },
  );
  if (result.error)
    throw new MalfunctionError('script spawn failed', {
      error: result.error.message,
      hint: 'is util-linux script installed?',
    });
  return { output: result.stdout ?? '', exitCode: result.status ?? 1 };
};

/**
 * .what = run a skill's .sh under a pseudo terminal
 * .why = the direct path, with the test's cache root
 */
export const skillInTty = (
  cmd: string,
  envOverride: { DISPLAY?: string; PATH?: string; HOME?: string } = {},
): { output: string; exitCode: number } =>
  shellInTty(asSkillExecCmd({ cmd, skillsDir: SKILLS_DIR }), envOverride);

/**
 * .what = run an `rhx ...` command under a pseudo terminal
 * .why = proves the tty reaches the skill through rhx, the path a human's own terminal takes
 */
export const rhxInTty = (
  cmd: string,
  envOverride: { DISPLAY?: string; PATH?: string; HOME?: string } = {},
): { output: string; exitCode: number } => shellInTty(cmd, envOverride);

// a viewer fetched with no sudo, via `rhx vncviewer.fetch`
const VIEWER_FETCHED_BIN = path.join(process.cwd(), '.temp/vncviewer/bin');

/**
 * .what = get the PATH that shown tests run with: a fetched viewer first, then the host's
 * .why = a shared grove forbids sudo, so a viewer may live in .temp rather than /usr/bin
 */
export const getPathWithMirrorTools = (): string =>
  [VIEWER_FETCHED_BIN, process.env.PATH ?? ''].join(':');

/**
 * .what = require the mirror tools on the shown-test PATH, or fail loud
 * .why = a shown test that cannot draw the mirror must fail, never skip
 */
export const requireMirrorTools = (): void => {
  const pathForTests = getPathWithMirrorTools();
  const absent = ['x11vnc', 'xtigervncviewer|vncviewer'].filter(
    (names) =>
      !names
        .split('|')
        .some(
          (name) =>
            spawnSync('bash', ['-c', `command -v ${name}`], {
              env: { ...process.env, PATH: pathForTests },
            }).status === 0,
        ),
  );
  if (absent.length > 0)
    throw new ConstraintError('mirror tools absent; shown tests cannot run', {
      absent,
      hint: 'install them via: sudo apt-get install x11vnc tigervnc-viewer; or, with no sudo: rhx vncviewer.fetch',
    });
};

/**
 * .what = list the urls of a session's page tabs, read over its cdp port
 * .why = proves the pages survive a switch
 */
export const getTabUrls = async (input: {
  cdpPort: number;
}): Promise<string[]> => {
  const response = await fetch(`http://localhost:${input.cdpPort}/json/list`);
  if (!response.ok)
    throw new MalfunctionError('cdp refused to list its tabs', {
      cdpPort: input.cdpPort,
      status: response.status,
    });
  // .note = cast at an external boundary: chromium's /json/list returns untyped json;
  //         removal path = a typed cdp client (e.g. playwright's) if this grows past two fields
  const targets = (await response.json()) as { type: string; url: string }[];
  return targets
    .filter((target) => target.type === 'page')
    .map((target) => target.url)
    .sort();
};

/**
 * .what = open a new tab on a url, over a session's cdp port
 * .why = gives a session pages whose survival across a switch the test can check
 */
export const setTabOpened = async (input: {
  cdpPort: number;
  url: string;
}): Promise<void> => {
  const response = await fetch(
    `http://localhost:${input.cdpPort}/json/new?${encodeURIComponent(input.url)}`,
    { method: 'PUT' },
  );
  if (!response.ok)
    throw new MalfunctionError('cdp refused to open a tab', {
      cdpPort: input.cdpPort,
      url: input.url,
      status: response.status,
    });
};

/**
 * .what = read a file's permission bits as an octal text, e.g. '600'
 * .why = proves the mirror password and xvfb cookie are owner-only
 */
export const getFileMode = (file: string): string =>
  (fs.statSync(file).mode & 0o777).toString(8);
