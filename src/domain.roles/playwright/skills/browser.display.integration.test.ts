import { createHash } from 'crypto';
import * as fs from 'fs';
import { MalfunctionError } from 'helpful-errors';
import {
  genTempDir,
  getError,
  given,
  then,
  useBeforeAll,
  useThen,
  when,
} from 'test-fns';

import {
  asStableSnapshot,
  getWsEndpointFile,
  rhxNoThrow,
  SKILLS_DIR,
  skillInBackground,
  skillNoThrow,
  stopBrowser,
} from './.test/infra/browser';
import {
  delAllPidsWithCmdline,
  delSessionDir,
  genFakeChromiumHome,
  genFakeCommandDir,
  genFakeHostScreen,
  genPathWithout,
  getAllPidsWithCmdline,
  getDisplayRecord,
  getFileMode,
  getMappedWindowNames,
  getMappedWindowNamesWhen,
  getPathWithMirrorTools,
  getProcCmdline,
  getSessionDir,
  getTabUrls,
  isPidAlive,
  requireMirrorTools,
  rhxInTty,
  setTabOpened,
  skillInTty,
  waitUntil,
} from './.test/infra/display';

// .decode = xvfb display label in output: "xvfb: stopped :NN"
const XVFB_DISPLAY_PATTERN = /:\d+/g;
const asStableDisplaySnapshot = (output: string) =>
  asStableSnapshot(output).replace(XVFB_DISPLAY_PATTERN, ':N');

// .decode = the skill's port formula: 9222 + (first 4 hex of md5("<tree>:<session>")) % 778
// .note = the tree is the real path of the dir the skill runs from: the jest cwd
const asCdpPortOfSession = (session: string) =>
  9222 +
  (parseInt(
    createHash('md5')
      .update(`${fs.realpathSync(process.cwd())}:${session}`)
      .digest('hex')
      .slice(0, 4),
    16,
  ) %
    778);

/**
 * .what = find a session name whose cdp port equals the given session's
 * .why = two names on one port is how one session's act could reach another's browser
 */
const getSessionNameOnSamePort = (input: {
  session: string;
  prefix: string;
}): string => {
  const port = asCdpPortOfSession(input.session);
  const found = Array.from(
    { length: 100_000 },
    (_, i) => `${input.prefix}${i}`,
  ).find((name) => asCdpPortOfSession(name) === port);
  if (!found)
    throw new MalfunctionError('no session name found on the same port', {
      session: input.session,
      hint: 'widen the search range',
    });
  return found;
};

describe('browser.display', () => {
  given(
    '[case1] a headfull start with no --as, on a host with no screen',
    () => {
      const session = 'display-case1';

      // a fresh session dir, so no file from a prior run can pass for this one
      beforeAll(() => {
        stopBrowser(session);
        delSessionDir(session);
      });
      afterAll(() => stopBrowser(session));

      when('[t0] browser.start --mode headfull is invoked', () => {
        const result = useBeforeAll(async () =>
          skillNoThrow(`browser.start --mode headfull --session ${session}`),
        );

        then('it exits 0 and the cdp endpoint answers', () => {
          expect(result.stderr).toEqual('');
          expect(result.exitCode).toEqual(0);
          expect(fs.existsSync(getWsEndpointFile(session))).toBe(true);
        });

        then('its output names the ghost state and the way to show it', () => {
          expect(result.stdout).toContain('display: ghost (off every screen)');
          expect(result.stdout).toContain(
            `to show it: cd ${process.cwd()} && rhx browser.display set --session ${session} --as shown`,
          );
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        });

        then(
          'chrome renders on the per-session Xvfb, never on a host screen',
          () => {
            const record = getDisplayRecord(session)!;
            expect(record.mode).toEqual('headfull');
            expect(record.display).toEqual('ghost');
            expect(record.mirror).toBeNull();
            expect(isPidAlive(record.xvfb!.pid)).toBe(true);
            expect(isPidAlive(record.chromiumPid)).toBe(true);
          },
        );

        then('the ghost display holds the chrome window', () => {
          const record = getDisplayRecord(session)!;
          const names = getMappedWindowNames({
            display: record.xvfb!.display,
            auth: record.xvfb!.auth,
          });
          expect(names.length).toBeGreaterThan(0);
        });

        then(
          'the ghost display refuses a client without the session cookie',
          () => {
            const record = getDisplayRecord(session)!;
            const error = getError(() =>
              getMappedWindowNames({
                display: record.xvfb!.display,
                auth: null,
              }),
            );
            expect(error.message).toContain('xwininfo failed');
            expect(error.message).toContain('Authorization required');
          },
        );

        then('chromium output lands in chromium.log', () => {
          const log = fs.readFileSync(
            `${getSessionDir(session)}/chromium.log`,
            'utf-8',
          );
          // .decode = chromium prints "DevTools <verb> on ws://..." once cdp is up
          expect(log).toMatch(/DevTools \w+ on ws:\/\//);
        });
      });

      when('[t1] browser.display get is invoked', () => {
        then('it reports display: ghost', () => {
          const result = skillNoThrow(
            `browser.display get --session ${session}`,
          );
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('display: ghost (off every screen)');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        });
      });

      when('[t2] browser.stop is invoked', () => {
        then('it stops the browser and the Xvfb this start made', () => {
          const record = getDisplayRecord(session)!;
          const result = skillNoThrow(`browser.stop --session ${session}`);
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('mirror: none');
          expect(result.stdout).toContain('xvfb: stopped (:');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          expect(isPidAlive(record.xvfb!.pid)).toBe(false);
          expect(isPidAlive(record.chromiumPid)).toBe(false);
          expect(getDisplayRecord(session)).toBeNull();
        });
      });
    },
  );

  given('[case2] an invalid --as value', () => {
    const session = 'display-case2';

    beforeAll(() => {
      stopBrowser(session);
      delSessionDir(session);
    });
    afterAll(() => stopBrowser(session));

    when('[t0] headfull with --as virtual', () => {
      then('it exits 2 with the valid set, before any process starts', () => {
        const result = skillNoThrow(
          `browser.start --mode headfull --as virtual --session ${session}`,
        );
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain('ConstraintError: invalid --as');
        expect(result.stderr).toContain('"valid":["ghost","shown"]');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        expect(fs.existsSync(getSessionDir(session))).toBe(false);
      });
    });

    when('[t1] headless with --as virtual', () => {
      then('it exits 2 too: headless validates the flag', () => {
        const result = skillNoThrow(
          `browser.start --mode headless --as virtual --session ${session}`,
        );
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain('ConstraintError: invalid --as');
        expect(fs.existsSync(getSessionDir(session))).toBe(false);
      });
    });

    when('[t2] --as with no value, then another flag', () => {
      then(
        'it exits 2 and names the flag that lacks a value; the next flag is never swallowed',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session} --as --refresh`,
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain(
            'ConstraintError: --as needs a value',
          );
          expect(result.stderr).toContain('"given":"--refresh"');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(session))).toBe(false);
        },
      );
    });

    when('[t10] browser.start --display shown (the retired flag)', () => {
      then(
        'it exits 2 and names --as, before any process; never a silent ghost',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --display shown --session ${session}`,
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain(
            'ConstraintError: --display is not a flag this skill reads',
          );
          expect(result.stderr).toContain(
            'rhx browser.start --mode headfull --as shown',
          );
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(session))).toBe(false);
        },
      );
    });

    when('[t3] browser.display get --session with no value', () => {
      then('it exits 2 and names --session, not an unbound variable', () => {
        const result = skillNoThrow('browser.display get --session');
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain(
          'ConstraintError: --session needs a value',
        );
        expect(result.stderr).not.toContain('MalfunctionError');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });

    // every browser skill parses flags via browser.lib.sh, so each gets the same guard
    [
      { cmd: 'browser.describe --session', flag: '--session' },
      { cmd: 'browser.action --play', flag: '--play' },
      { cmd: 'browser.session get --session', flag: '--session' },
      { cmd: 'browser.snapshot screen --tab', flag: '--tab' },
      { cmd: 'browser.start --mode', flag: '--mode' },
      { cmd: 'browser.stop --session', flag: '--session' },
    ].forEach(({ cmd, flag }, index) =>
      when(`[t${4 + index}] ${cmd} with no value`, () => {
        then(`it exits 2 and names ${flag}, not an unbound variable`, () => {
          const result = skillNoThrow(cmd);
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain(
            `ConstraintError: ${flag} needs a value`,
          );
          expect(result.stderr).not.toContain('MalfunctionError');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        });
      }),
    );
  });

  given('[case3] headless with a valid --as', () => {
    const session = 'display-case3';

    beforeAll(() => stopBrowser(session));
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headless --as shown', () => {
      then('it validates, then ignores the flag: no Xvfb, no mirror', () => {
        const result = skillNoThrow(
          `browser.start --mode headless --as shown --session ${session}`,
        );
        expect(result.stderr).toEqual('');
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain(
          'display: none (headless draws no window)',
        );
        expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        const record = getDisplayRecord(session)!;
        expect(record.display).toEqual('none');
        expect(record.xvfb).toBeNull();
        expect(record.mirror).toBeNull();
      });
    });

    when('[t1] browser.display get', () => {
      then('it reports display: none', () => {
        const result = skillNoThrow(`browser.display get --session ${session}`);
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('display: none');
        expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t2] browser.display set --as ghost', () => {
      then('it exits 2: a headless browser has no window', () => {
        const result = skillNoThrow(
          `browser.display set --session ${session} --as ghost`,
        );
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain('headless browser has no window');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });

    when('[t3] browser.stop is invoked', () => {
      then('it stops the browser and touches no Xvfb or mirror', () => {
        const result = skillNoThrow(`browser.stop --session ${session}`);
        expect(result.stderr).toEqual('');
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('browser: stopped');
        expect(result.stdout).toContain('mirror: none');
        expect(result.stdout).toContain('xvfb: none');
        expect(getDisplayRecord(session)).toBeNull();
      });
    });
  });

  given('[case4] a host without Xvfb', () => {
    const session = 'display-case4';
    const pathWithoutXvfb = useBeforeAll(async () => ({
      dir: genPathWithout({ absent: ['Xvfb'] }),
    }));

    beforeAll(() => delSessionDir(session));
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull', () => {
      then(
        'it exits 2 with the install hint, before any process starts',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session}`,
            { PATH: pathWithoutXvfb.dir },
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain('ConstraintError: Xvfb not found');
          expect(result.stderr).toContain('sudo apt-get install xvfb');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(session))).toBe(false);
        },
      );
    });
  });

  given('[case44] a host with Xvfb but without xauth', () => {
    const session = 'display-case44';
    const pathWithoutXauth = useBeforeAll(async () => ({
      dir: genPathWithout({ absent: ['xauth'] }),
    }));
    const pathWithoutBoth = useBeforeAll(async () => ({
      dir: genPathWithout({ absent: ['Xvfb', 'xauth'] }),
    }));

    beforeAll(() => delSessionDir(session));
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull', () => {
      then(
        'it exits 2 and names xauth, never Xvfb, before any process starts',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session}`,
            { PATH: pathWithoutXauth.dir },
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain('ConstraintError: xauth not found');
          expect(result.stderr).not.toContain('Xvfb not found');
          expect(result.stderr).toContain('sudo apt-get install xauth');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(session))).toBe(false);
        },
      );
    });

    when('[t1] browser.start --mode headfull, with Xvfb absent too', () => {
      then(
        'it exits 2 and names both tools, with one install line for both',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session}`,
            { PATH: pathWithoutBoth.dir },
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain(
            'ConstraintError: Xvfb and xauth not found',
          );
          expect(result.stderr).toContain('sudo apt-get install xvfb xauth');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(session))).toBe(false);
        },
      );
    });
  });

  given('[case5] --as shown on a host with no screen', () => {
    const session = 'display-case5';

    beforeAll(() => delSessionDir(session));
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull --as shown', () => {
      then(
        'it exits 2 with the ghost start to paste, before any process',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --as shown --session ${session}`,
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain(
            'ConstraintError: no screen to show the browser on',
          );
          expect(result.stderr).toContain(
            `start a ghost, which needs none: rhx browser.start --mode headfull --session ${session}`,
          );
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(session))).toBe(false);
        },
      );
    });

    when('[t1] the same, with only WAYLAND_DISPLAY set (no X screen)', () => {
      then(
        'it exits 2 before any process: the viewer needs an X screen',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --as shown --session ${session}`,
            { WAYLAND_DISPLAY: 'wayland-fake' },
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain(
            'ConstraintError: no screen to show the browser on',
          );
          expect(result.stderr).toContain('"WAYLAND_DISPLAY":"wayland-fake"');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(session))).toBe(false);
        },
      );
    });
  });

  given(
    '[case6] two ghost sessions at once, beside a screen stop must not touch',
    () => {
      const sessionA = 'display-case6a';
      const sessionB = 'display-case6b';
      const fakeHost = useBeforeAll(async () => genFakeHostScreen());

      beforeAll(() => {
        stopBrowser(sessionA);
        stopBrowser(sessionB);
      });
      afterAll(() => {
        stopBrowser(sessionA);
        stopBrowser(sessionB);
        fakeHost.stop();
      });

      when('[t0] both start, then A stops', () => {
        then('A stops only its own Xvfb; B and the host screen live on', () => {
          skillNoThrow(`browser.start --mode headfull --session ${sessionA}`, {
            DISPLAY: fakeHost.display,
          });
          skillNoThrow(`browser.start --mode headfull --session ${sessionB}`, {
            DISPLAY: fakeHost.display,
          });
          const recordA = getDisplayRecord(sessionA)!;
          const recordB = getDisplayRecord(sessionB)!;
          expect(recordA.xvfb!.display).not.toEqual(recordB.xvfb!.display);
          expect(recordA.xvfb!.display).not.toEqual(fakeHost.display);

          // a ghost start maps no window on the host screen
          expect(
            getMappedWindowNames({ display: fakeHost.display, auth: null }),
          ).toEqual([]);

          const result = skillNoThrow(`browser.stop --session ${sessionA}`, {
            DISPLAY: fakeHost.display,
          });
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('xvfb: stopped');
          expect(isPidAlive(recordA.xvfb!.pid)).toBe(false);
          expect(isPidAlive(recordB.xvfb!.pid)).toBe(true);
          expect(isPidAlive(recordB.chromiumPid)).toBe(true);
          expect(
            getMappedWindowNames({ display: fakeHost.display, auth: null }),
          ).toEqual([]);
        });
      });
    },
  );

  given('[case7] --refresh on a ghost session', () => {
    const session = 'display-case7';

    beforeAll(() => stopBrowser(session));
    afterAll(() => stopBrowser(session));

    when('[t0] start, then start --refresh', () => {
      then('the old Xvfb stops and a fresh one takes its place', () => {
        skillNoThrow(`browser.start --mode headfull --session ${session}`);
        const before = getDisplayRecord(session)!;
        const result = skillNoThrow(
          `browser.start --mode headfull --session ${session} --refresh`,
        );
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('display: ghost (off every screen)');
        expect(result.stdout).toContain(
          'refresh: prior browser and its display stopped',
        );
        expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        const after = getDisplayRecord(session)!;
        expect(isPidAlive(before.xvfb!.pid)).toBe(false);
        expect(isPidAlive(after.xvfb!.pid)).toBe(true);
        expect(after.xvfb!.pid).not.toEqual(before.xvfb!.pid);
      });
    });
  });

  given('[case8] a clone with no tty turns a ghost session shown', () => {
    const session = 'display-case8';
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      stopBrowser(session);
      return genFakeHostScreen();
    });
    const envOnHost = () => ({
      DISPLAY: fakeHost.display,
      PATH: getPathWithMirrorTools(),
    });

    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when('[t0] browser.display set --as shown, with no tty', () => {
      then(
        'it shows the session on the host screen; no tty is asked for',
        async () => {
          skillNoThrow(`browser.start --mode headfull --session ${session}`);
          const chromiumPid = getDisplayRecord(session)!.chromiumPid;
          const result = skillNoThrow(
            `browser.display set --session ${session} --as shown`,
            envOnHost(),
          );
          // .note = output first: on a failure, jest then prints the skill's own message
          expect(result.stdout).toContain('display: shown (on your screen)');
          expect(result.exitCode).toEqual(0);
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          expect(getDisplayRecord(session)!.mirror).not.toBeNull();
          expect(getDisplayRecord(session)!.chromiumPid).toEqual(chromiumPid);
          const hostWindows = await getMappedWindowNamesWhen({
            display: fakeHost.display,
            auth: null,
            fits: (names) => names.length > 0,
          });
          expect(
            hostWindows.some((name) => name.includes(`browser:${session}`)),
          ).toBe(true);
        },
      );
    });

    when('[t1] browser.display set --as ghost, with no tty', () => {
      then('it takes the session off the host screen', async () => {
        const result = skillNoThrow(
          `browser.display set --session ${session} --as ghost`,
          envOnHost(),
        );
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('🦎 back to the shade');
        expect(result.stdout).toContain('display: ghost');
        expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        expect(getDisplayRecord(session)!.mirror).toBeNull();
        const hostWindows = await getMappedWindowNamesWhen({
          display: fakeHost.display,
          auth: null,
          fits: (names) => names.length === 0,
        });
        expect(hostWindows).toEqual([]);
      });
    });

    when('[t2] browser.display set --as virtual', () => {
      then(
        'it exits 2, names the flag it was given, and lists the valid set',
        () => {
          const result = skillInTty(
            `browser.display set --session ${session} --as virtual`,
          );
          expect(result.exitCode).toEqual(2);
          expect(result.output).toContain('ConstraintError: invalid --as');
          expect(result.output).toContain('"valid":["ghost","shown"]');
          expect(asStableSnapshot(result.output)).toMatchSnapshot();
        },
      );
    });

    when('[t3] browser.display set with no --as', () => {
      then('it exits 2, names --as as absent, and lists the valid set', () => {
        const result = skillNoThrow(`browser.display set --session ${session}`);
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain('ConstraintError: --as needs a value');
        expect(result.stderr).not.toContain('"given"');
        expect(result.stderr).toContain('"valid":["ghost","shown"]');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });

    when(
      '[t4] browser.display set --to shown (a flag it does not read)',
      () => {
        then(
          'it exits 2 and names the flag it was given, never an absent --as',
          () => {
            const result = skillNoThrow(
              `browser.display set --session ${session} --to shown`,
            );
            expect(result.exitCode).toEqual(2);
            expect(result.stderr).toContain(
              'ConstraintError: --to is not a flag this skill reads',
            );
            expect(result.stderr).not.toContain('--as needs a value');
            expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          },
        );
      },
    );
  });

  given('[case9] no browser for the session', () => {
    when('[t0] browser.display get', () => {
      then('it exits 2 with the start hint', () => {
        const result = skillNoThrow(
          'browser.display get --session display-case9-absent',
        );
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain('no browser found');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case10] chromium dies at launch (#25)', () => {
    const session = 'display-case10';
    const fakeHome = useBeforeAll(async () => ({
      dir: genFakeChromiumHome({
        body: [
          'echo "chrome: libnss3.so: cannot open shared object file" >&2',
          'exit 127',
        ],
      }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      delAllPidsWithCmdline({ fragment: `browser.${session}/` });
    });
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull', () => {
      const result = useBeforeAll(async () =>
        skillNoThrow(`browser.start --mode headfull --session ${session}`, {
          HOME: fakeHome.dir,
        }),
      );

      then('it exits 1 with the log path and the log tail', () => {
        expect(result.exitCode).toEqual(1);
        expect(result.stderr).toContain(
          'MalfunctionError: chromium cdp port never opened',
        );
        expect(result.stderr).toContain(`browser.${session}/chromium.log`);
        expect(result.stderr).toContain('"chromium":"exited at launch"');
        expect(result.stderr).toContain('libnss3.so');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });

      then('it leaves no Xvfb behind', () => {
        expect(getDisplayRecord(session)).toBeNull();
        expect(fs.existsSync(`${getSessionDir(session)}/xvfb.xauth`)).toBe(
          false,
        );
        expect(
          getAllPidsWithCmdline({ fragment: `browser.${session}/xvfb.xauth` }),
        ).toEqual([]);
      });
    });

    when('[t1] browser.start --mode headless', () => {
      const result = useBeforeAll(async () =>
        skillNoThrow(`browser.start --mode headless --session ${session}`, {
          HOME: fakeHome.dir,
        }),
      );

      then(
        'it exits 1 with the same cause, log path, and log tail as headfull',
        () => {
          expect(result.exitCode).toEqual(1);
          expect(result.stderr).toContain(
            'MalfunctionError: chromium cdp port never opened',
          );
          expect(result.stderr).toContain('"mode":"headless"');
          expect(result.stderr).toContain('"chromium":"exited at launch"');
          expect(result.stderr).toContain(`browser.${session}/chromium.log`);
          expect(result.stderr).toContain('libnss3.so');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        },
      );

      then('it leaves no endpoint and no record', () => {
        expect(fs.existsSync(getWsEndpointFile(session))).toBe(false);
        expect(getDisplayRecord(session)).toBeNull();
      });
    });
  });

  given('[case43] the host denies chromium its sandbox (#25)', () => {
    const session = 'display-case43';
    // .note = the head of the line a real chromium prints where apparmor restricts unprivileged user namespaces
    const fakeHome = useBeforeAll(async () => ({
      dir: genFakeChromiumHome({
        body: [
          'echo "[1:1:FATAL:zygote_host_impl_linux.cc(128)] No usable sandbox!" >&2',
          'exit 133',
        ],
      }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      delAllPidsWithCmdline({ fragment: `browser.${session}/` });
    });
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull', () => {
      const result = useBeforeAll(async () =>
        skillNoThrow(`browser.start --mode headfull --session ${session}`, {
          HOME: fakeHome.dir,
        }),
      );

      then('it names the sandbox as the cause and the host fix', () => {
        expect(result.exitCode).toEqual(1);
        expect(result.stderr).toContain('"chromium":"exited at launch"');
        expect(result.stderr).toContain('No usable sandbox');
        expect(result.stderr).toContain(
          "hint: this host denies chromium's sandbox",
        );
        expect(result.stderr).toContain(
          'kernel.apparmor_restrict_unprivileged_userns=0',
        );
        expect(result.stderr).not.toContain('install-deps');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });

      then('it leaves no Xvfb behind', () => {
        expect(getDisplayRecord(session)).toBeNull();
        expect(
          getAllPidsWithCmdline({ fragment: `browser.${session}/xvfb.xauth` }),
        ).toEqual([]);
      });
    });
  });

  given('[case11] chromium hangs and never opens its cdp port', () => {
    const session = 'display-case11';
    const fakeHome = useBeforeAll(async () => ({
      dir: genFakeChromiumHome({
        body: ['echo "chrome: stuck before cdp" >&2', 'exec sleep 120'],
      }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      delAllPidsWithCmdline({ fragment: `browser.${session}/` });
    });
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull', () => {
      then('it exits 1 within its bound and names the hang', () => {
        const result = skillNoThrow(
          `browser.start --mode headfull --session ${session}`,
          { HOME: fakeHome.dir },
        );
        expect(result.exitCode).toEqual(1);
        expect(result.stderr).toContain(
          'MalfunctionError: chromium cdp port never opened',
        );
        expect(result.stderr).toContain('"chromium":"still alive"');
        expect(result.stderr).toContain('stuck before cdp');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        expect(getDisplayRecord(session)).toBeNull();
        expect(
          getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
        ).toEqual([]);
      });
    });
  });

  given(
    '[case19] chromium answers on its cdp port, but with no ws endpoint',
    () => {
      const session = 'display-case19';
      // .note = a fake chrome that serves /json/version with no webSocketDebuggerUrl;
      //         bash stays the parent, so a stop of its pid also stops the server
      const fakeHome = useBeforeAll(async () => ({
        dir: genFakeChromiumHome({
          body: [
            'for arg in "$@"; do case "$arg" in --remote-debugging-port=*) port="${arg#*=}";; esac; done',
            'dir=$(mktemp -d); mkdir -p "$dir/json"; echo \'{"Browser":"fake"}\' > "$dir/json/version"',
            'python3 -m http.server "$port" --bind 127.0.0.1 --directory "$dir" > /dev/null 2>&1 & child=$!',
            "trap 'kill $child; exit 0' TERM",
            'wait $child',
          ],
        }),
      }));

      beforeAll(() => {
        stopBrowser(session);
        delAllPidsWithCmdline({ fragment: `browser.${session}/` });
      });
      afterAll(() => stopBrowser(session));

      when('[t0] browser.start --mode headfull', () => {
        const result = useBeforeAll(async () =>
          skillNoThrow(`browser.start --mode headfull --session ${session}`, {
            HOME: fakeHome.dir,
          }),
        );

        then('it exits 1 and names the absent ws endpoint', () => {
          expect(result.exitCode).toEqual(1);
          expect(result.stderr).toContain(
            'MalfunctionError: cdp port opened, but gave no ws endpoint',
          );
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        });

        then('it leaves no chromium, no Xvfb, and no record behind', () => {
          expect(getDisplayRecord(session)).toBeNull();
          expect(
            getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
          ).toEqual([]);
        });
      });
    },
  );

  given(
    '[case12] a live ghost turned shown, then ghost again (proof 3, on a fake screen)',
    () => {
      const session = 'display-case12';
      const fakeHost = useBeforeAll(async () => {
        requireMirrorTools();
        return genFakeHostScreen();
      });
      const envHuman = () => ({
        DISPLAY: fakeHost.display,
        PATH: getPathWithMirrorTools(),
      });
      const getHostWindowsWhen = (state: 'shown' | 'ghost') =>
        getMappedWindowNamesWhen({
          display: fakeHost.display,
          auth: null,
          fits: (names) =>
            state === 'shown' ? names.length > 0 : names.length === 0,
        });
      const before = useBeforeAll(async () => {
        stopBrowser(session);
        const started = skillNoThrow(
          `browser.start --mode headfull --session ${session}`,
          envHuman(),
        );
        if (started.exitCode !== 0)
          throw new MalfunctionError('the setup start failed', {
            session,
            exitCode: started.exitCode,
            stderr: started.stderr,
            hint: 'a plain ghost start should succeed here; read the stderr above',
          });
        const wsEndpoint = fs.readFileSync(getWsEndpointFile(session), 'utf-8');
        const cdpPort = Number(wsEndpoint.match(/localhost:(\d+)\//)![1]);
        await setTabOpened({
          cdpPort,
          url: 'data:text/html,<title>b</title>b',
        });
        const record = getDisplayRecord(session)!;
        return {
          wsEndpoint,
          cdpPort,
          chromiumPid: record.chromiumPid,
          tabs: await getTabUrls({ cdpPort }),
        };
      });

      afterAll(() => {
        stopBrowser(session);
        fakeHost.stop();
      });

      // the facts that must hold across every switch
      const expectSameBrowser = async () => {
        expect(fs.readFileSync(getWsEndpointFile(session), 'utf-8')).toEqual(
          before.wsEndpoint,
        );
        expect(getDisplayRecord(session)!.chromiumPid).toEqual(
          before.chromiumPid,
        );
        expect(isPidAlive(before.chromiumPid)).toBe(true);
        expect(await getTabUrls({ cdpPort: before.cdpPort })).toEqual(
          before.tabs,
        );
      };

      when('[t0] the human reads the state', () => {
        then(
          'get reports display: ghost, and their screen holds no window',
          () => {
            expect(before.tabs.length).toEqual(2);
            const result = skillNoThrow(
              `browser.display get --session ${session}`,
              envHuman(),
            );
            expect(result.stdout).toContain('display: ghost');
            expect(
              getMappedWindowNames({ display: fakeHost.display, auth: null }),
            ).toEqual([]);
          },
        );
      });

      when('[t1] the human turns it shown, from their terminal', () => {
        then(
          'a window onto the session appears on their screen; same browser, same tabs',
          async () => {
            const result = skillInTty(
              `browser.display set --session ${session} --as shown`,
              envHuman(),
            );
            // .note = output first: on a failure, jest then prints the skill's own message
            expect(result.output).toContain('display: shown (on your screen)');
            expect(result.exitCode).toEqual(0);
            expect(
              asStableDisplaySnapshot(result.output.replace(/\r/g, '')),
            ).toMatchSnapshot();
            const hostWindows = await getHostWindowsWhen('shown');
            expect(hostWindows).not.toEqual([]);
            // the window names its session, so two shown sessions read apart
            expect(
              hostWindows.some((name) => name.includes(`browser:${session}`)),
            ).toBe(true);
            const got = skillNoThrow(
              `browser.display get --session ${session}`,
              envHuman(),
            );
            expect(got.stdout).toContain('display: shown');
            expect(asStableDisplaySnapshot(got.stdout)).toMatchSnapshot(
              'get, when shown',
            );
            await expectSameBrowser();
          },
        );

        then(
          'the mirror admits only the owner: password and cookie files are 600',
          () => {
            const record = getDisplayRecord(session)!;
            expect(isPidAlive(record.mirror!.x11vncPid)).toBe(true);
            expect(
              getFileMode(`${getSessionDir(session)}/mirror.passwd`),
            ).toEqual('600');
            expect(getFileMode(record.xvfb!.auth)).toEqual('600');
            const cmdline = fs
              .readFileSync(
                `/proc/${record.mirror!.x11vncPid}/cmdline`,
                'utf-8',
              )
              .split('\0');
            expect(cmdline).toContain('-localhost');
            expect(cmdline).toContain('-rfbauth');
            expect(cmdline).not.toContain('-nopw');
          },
        );
      });

      when('[t2] the human turns it shown again', () => {
        then('no process changes', () => {
          const mirrorBefore = getDisplayRecord(session)!.mirror;
          const result = skillInTty(
            `browser.display set --session ${session} --as shown`,
            envHuman(),
          );
          expect(result.exitCode).toEqual(0);
          expect(result.output).toContain('🦎 basked');
          expect(
            asStableDisplaySnapshot(result.output.replace(/\r/g, '')),
          ).toMatchSnapshot();
          expect(getDisplayRecord(session)!.mirror).toEqual(mirrorBefore);
        });
      });

      when('[t3] the human turns it back to ghost', () => {
        then(
          'the window leaves their screen; same browser, same tabs',
          async () => {
            const mirror = getDisplayRecord(session)!.mirror!;
            const result = skillNoThrow(
              `browser.display set --session ${session} --as ghost`,
              envHuman(),
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain('display: ghost');
            expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
            expect(await getHostWindowsWhen('ghost')).toEqual([]);
            expect(isPidAlive(mirror.x11vncPid)).toBe(false);
            expect(isPidAlive(mirror.viewerPid)).toBe(false);
            await expectSameBrowser();
          },
        );
      });

      when(
        '[t4] the human shows it, then closes the viewer window by hand',
        () => {
          then(
            'x11vnc exits with the window (no orphan port); get reads ghost and changes no file',
            async () => {
              skillInTty(
                `browser.display set --session ${session} --as shown`,
                envHuman(),
              );
              const recordShown = getDisplayRecord(session)!;
              const mirror = recordShown.mirror!;
              process.kill(mirror.viewerPid, 'SIGTERM');
              await waitUntil(() => !isPidAlive(mirror.viewerPid));
              await waitUntil(() => !isPidAlive(mirror.x11vncPid));
              const result = skillNoThrow(
                `browser.display get --session ${session}`,
                envHuman(),
              );
              expect(result.stdout).toContain('display: ghost');
              expect(getDisplayRecord(session)).toEqual(recordShown);
            },
          );

          then('a set clears the stale record before it builds on it', () => {
            const result = skillNoThrow(
              `browser.display set --session ${session} --as ghost`,
              envHuman(),
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain('🦎 basked');
            expect(getDisplayRecord(session)!.mirror).toBeNull();
            expect(getDisplayRecord(session)!.display).toEqual('ghost');
          });
        },
      );

      when('[t5] the session stops', () => {
        then(
          'stop takes down the mirror and the Xvfb; their screen stays',
          async () => {
            skillInTty(
              `browser.display set --session ${session} --as shown`,
              envHuman(),
            );
            const record = getDisplayRecord(session)!;
            const result = skillNoThrow(
              `browser.stop --session ${session}`,
              envHuman(),
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain('mirror: stopped');
            expect(result.stdout).toContain('xvfb: stopped (:');
            expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
            expect(isPidAlive(record.mirror!.x11vncPid)).toBe(false);
            expect(isPidAlive(record.mirror!.viewerPid)).toBe(false);
            expect(isPidAlive(record.xvfb!.pid)).toBe(false);
            expect(await getHostWindowsWhen('ghost')).toEqual([]);
          },
        );
      });
    },
  );

  given('[case13] a headfull start with --as shown (the opt-in)', () => {
    const session = 'display-case13';
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      return genFakeHostScreen();
    });

    beforeAll(() => stopBrowser(session));
    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when('[t0] browser.start --mode headfull --as shown', () => {
      then(
        'the browser shows on their screen, and can turn ghost later',
        async () => {
          const env = {
            DISPLAY: fakeHost.display,
            PATH: getPathWithMirrorTools(),
          };
          const result = skillNoThrow(
            `browser.start --mode headfull --as shown --session ${session}`,
            env,
          );
          expect(result.stderr).toEqual('');
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('display: shown (on your screen)');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          expect(
            await getMappedWindowNamesWhen({
              display: fakeHost.display,
              auth: null,
              fits: (names) => names.length > 0,
            }),
          ).not.toEqual([]);
          const ghost = skillNoThrow(
            `browser.display set --session ${session} --as ghost`,
            env,
          );
          expect(ghost.exitCode).toEqual(0);
          expect(
            await getMappedWindowNamesWhen({
              display: fakeHost.display,
              auth: null,
              fits: (names) => names.length === 0,
            }),
          ).toEqual([]);
        },
      );
    });
  });

  given('[case14] a host without the mirror tools', () => {
    const session = 'display-case14';
    // [t1] starts its own session, so the ghost [t0] leaves live cannot refuse it as already active
    const sessionStart = 'display-case14-start';
    // hide both mirror tools (x11vnc and each viewer name the skill looks for), so the case reads the same on every host
    const pathWithoutMirrorTools = useBeforeAll(async () => ({
      dir: genPathWithout({
        absent: ['x11vnc', 'xtigervncviewer', 'vncviewer'],
      }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      stopBrowser(sessionStart);
      delSessionDir(sessionStart);
    });
    afterAll(() => {
      stopBrowser(session);
      stopBrowser(sessionStart);
    });

    when('[t0] the human turns a ghost shown', () => {
      then('it exits 2 with the install hint; the session stays ghost', () => {
        skillNoThrow(`browser.start --mode headfull --session ${session}`);
        const result = skillInTty(
          `browser.display set --session ${session} --as shown`,
          { DISPLAY: ':65000', PATH: pathWithoutMirrorTools.dir },
        );
        expect(result.exitCode).toEqual(2);
        expect(result.output).toContain('mirror tools not found');
        expect(result.output).toContain(
          '"absent":["x11vnc","tigervnc-viewer"]',
        );
        expect(result.output).toContain(
          'sudo apt-get install x11vnc tigervnc-viewer',
        );
        expect(asStableSnapshot(result.output)).toMatchSnapshot();
        expect(getDisplayRecord(session)!.mirror).toBeNull();
      });
    });

    when('[t1] browser.start --mode headfull --as shown', () => {
      then(
        'it exits 2 with the install hint, before any process starts',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --as shown --session ${sessionStart}`,
            { DISPLAY: ':65000', PATH: pathWithoutMirrorTools.dir },
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain(
            'ConstraintError: mirror tools not found',
          );
          expect(result.stderr).toContain(
            'sudo apt-get install x11vnc tigervnc-viewer',
          );
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getSessionDir(sessionStart))).toBe(false);
        },
      );
    });
  });

  given('[case15] browser.display with --help, or with no subcommand', () => {
    when('[t0] --help', () => {
      then('it shows usage, each value, and exits 0', () => {
        const result = skillNoThrow('browser.display --help');
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain(
          'usage: browser.display get [--session NAME] | set --as ghost|shown [--session NAME]',
        );
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t1] no subcommand', () => {
      then('it exits 2 and names get and set', () => {
        const result = skillNoThrow('browser.display --session x');
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain('get or set required');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case16] chromium crashes in a ghost session', () => {
    const session = 'display-case16';

    beforeAll(() => stopBrowser(session));
    afterAll(() => stopBrowser(session));

    when('[t0] chromium dies after a ghost start', () => {
      const record = useBeforeAll(async () => {
        skillNoThrow(`browser.start --mode headfull --session ${session}`);
        const found = getDisplayRecord(session)!;
        const chromiumPid = found.chromiumPid;
        if (!chromiumPid)
          throw new MalfunctionError(
            'the ghost start recorded no chromium pid',
            {
              session,
              record: found,
              hint: 'a headfull start writes chromiumPid at launch; read display.json',
            },
          );
        process.kill(chromiumPid, 'SIGKILL');
        await waitUntil(() => !isPidAlive(chromiumPid));
        return found;
      });

      then('get reports the browser gone, with the stop that cleans up', () => {
        const result = skillNoThrow(`browser.display get --session ${session}`);
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('browser: gone');
        expect(result.stdout).toContain(
          `rhx browser.stop --session ${session}`,
        );
        expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
      });

      then('set exits 2: no window to show or hide', () => {
        const result = skillNoThrow(
          `browser.display set --session ${session} --as ghost`,
        );
        expect(result.exitCode).toEqual(2);
        expect(result.stderr).toContain(
          'the browser is gone; there is no window to show or hide',
        );
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });

      then('stop stops the Xvfb the dead browser left', () => {
        expect(isPidAlive(record.xvfb!.pid)).toBe(true);
        const result = skillNoThrow(`browser.stop --session ${session}`);
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('xvfb: stopped');
        expect(isPidAlive(record.xvfb!.pid)).toBe(false);
        expect(getDisplayRecord(session)).toBeNull();
      });
    });
  });

  given('[case17] the Xvfb is already gone at stop', () => {
    const session = 'display-case17';

    beforeAll(() => stopBrowser(session));
    afterAll(() => stopBrowser(session));

    when('[t0] the Xvfb dies, then browser.stop', () => {
      then('stop reports it already gone and exits 0', async () => {
        skillNoThrow(`browser.start --mode headfull --session ${session}`);
        const record = getDisplayRecord(session)!;
        process.kill(record.xvfb!.pid, 'SIGKILL');
        await waitUntil(() => !isPidAlive(record.xvfb!.pid));
        const result = skillNoThrow(`browser.stop --session ${session}`);
        expect(result.stderr).toEqual('');
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('xvfb: already gone');
        expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        expect(getDisplayRecord(session)).toBeNull();
      });
    });
  });

  given('[case18] --refresh on a shown session', () => {
    const session = 'display-case18';
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      return genFakeHostScreen();
    });

    beforeAll(() => stopBrowser(session));
    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when('[t0] start shown, then start --refresh (no --as)', () => {
      then(
        'the old mirror, chrome, and Xvfb stop; no stale window stays; the new session is a ghost',
        async () => {
          const env = {
            DISPLAY: fakeHost.display,
            PATH: getPathWithMirrorTools(),
          };
          skillNoThrow(
            `browser.start --mode headfull --as shown --session ${session}`,
            env,
          );
          const before = getDisplayRecord(session)!;
          expect(before.mirror).not.toBeNull();
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session} --refresh`,
            env,
          );
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('display: ghost (off every screen)');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          expect(isPidAlive(before.mirror!.x11vncPid)).toBe(false);
          expect(isPidAlive(before.mirror!.viewerPid)).toBe(false);
          expect(isPidAlive(before.xvfb!.pid)).toBe(false);
          expect(isPidAlive(before.chromiumPid)).toBe(false);
          const after = getDisplayRecord(session)!;
          expect(after.display).toEqual('ghost');
          expect(after.mirror).toBeNull();
          expect(
            await getMappedWindowNamesWhen({
              display: fakeHost.display,
              auth: null,
              fits: (names) => names.length === 0,
            }),
          ).toEqual([]);
        },
      );
    });
  });

  given(
    '[case20] a live browser with no display record (a start from a prior version)',
    () => {
      const session = 'display-case20';

      beforeAll(() => stopBrowser(session));
      afterAll(() => stopBrowser(session));

      when('[t0] browser.display get', () => {
        then('it exits 2, names the cause, and points to --refresh', () => {
          skillNoThrow(`browser.start --mode headfull --session ${session}`);
          const recordFile = `${getSessionDir(session)}/display.json`;
          const record = fs.readFileSync(recordFile, 'utf-8');
          fs.rmSync(recordFile);
          const result = skillNoThrow(
            `browser.display get --session ${session}`,
          );
          // put the record back, so the afterAll stop finds the Xvfb
          fs.writeFileSync(recordFile, record);
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain('this browser has no display record');
          expect(result.stderr).toContain('--refresh');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        });
      });
    },
  );

  given(
    '[case21] the cdp port is held by a browser this session did not record',
    () => {
      const session = 'display-case21';

      beforeAll(() => stopBrowser(session));
      afterAll(() => stopBrowser(session));

      when('[t0] a start finds its port taken', () => {
        then(
          'it exits 2 before any process starts; the holder lives on, untouched',
          () => {
            skillNoThrow(`browser.start --mode headfull --session ${session}`);
            const holder = getDisplayRecord(session)!;
            // set aside both the endpoint and the record, so the holder is one this session never recorded
            const wsFile = getWsEndpointFile(session);
            const recordFile = `${getSessionDir(session)}/display.json`;
            const wsEndpoint = fs.readFileSync(wsFile, 'utf-8');
            const record = fs.readFileSync(recordFile, 'utf-8');
            fs.rmSync(wsFile);
            fs.rmSync(recordFile);
            const result = skillNoThrow(
              `browser.start --mode headfull --session ${session}`,
            );
            fs.writeFileSync(wsFile, wsEndpoint);
            fs.writeFileSync(recordFile, record);
            expect(result.exitCode).toEqual(2);
            expect(result.stderr).toContain(
              'ConstraintError: cdp port held by a browser this session did not record',
            );
            expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
            expect(isPidAlive(holder.chromiumPid)).toBe(true);
            expect(getDisplayRecord(session)).toEqual(holder);
          },
        );
      });
    },
  );

  given('[case22] Xvfb fails to start', () => {
    const session = 'display-case22';
    const fakeXvfb = useBeforeAll(async () => ({
      dir: genFakeCommandDir({
        name: 'Xvfb',
        body: ['echo "Fatal server error: no screens found" >&2', 'exit 1'],
      }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      delSessionDir(session);
    });
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull', () => {
      then(
        'it exits 1 with the Xvfb log tail, and leaves no process, record, or cookie',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session}`,
            { PATH: `${fakeXvfb.dir}:${process.env.PATH}` },
          );
          expect(result.exitCode).toEqual(1);
          expect(result.stderr).toContain(
            'MalfunctionError: Xvfb did not start',
          );
          expect(result.stderr).toContain('"xvfb":"exited at launch"');
          expect(result.stderr).toContain('no screens found');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(getDisplayRecord(session)).toBeNull();
          expect(fs.existsSync(`${getSessionDir(session)}/xvfb.xauth`)).toBe(
            false,
          );
          expect(
            getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
          ).toEqual([]);
        },
      );
    });

    when('[t1] Xvfb stays alive but never names a display', () => {
      // .note = no exec: the fake stays a bash whose argv names Xvfb and the session dir,
      //         so the start's stop of the hung Xvfb can find it
      const hungXvfb = useBeforeAll(async () => ({
        dir: genFakeCommandDir({
          name: 'Xvfb',
          body: ['echo "Xvfb: stuck before display" >&2', 'sleep 30'],
        }),
      }));

      then(
        'it exits 1 within its bound, names the hang, and stops the hung Xvfb',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session}`,
            { PATH: `${hungXvfb.dir}:${process.env.PATH}` },
          );
          expect(result.exitCode).toEqual(1);
          expect(result.stderr).toContain(
            'MalfunctionError: Xvfb did not start',
          );
          expect(result.stderr).toContain(
            '"xvfb":"alive, but wrote no display number"',
          );
          expect(result.stderr).toContain('stuck before display');
          expect(result.stderr).toContain(
            `hint: Xvfb hung before it chose a display; it was stopped, so rerun the start: cd ${process.cwd()} && rhx browser.start --mode headfull --session ${session}`,
          );
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(getDisplayRecord(session)).toBeNull();
          expect(
            getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
          ).toEqual([]);
        },
      );
    });
  });

  given('[case23] a headfull start from a wayland session', () => {
    const session = 'display-case23';

    beforeAll(() => stopBrowser(session));
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headfull, with WAYLAND_DISPLAY set', () => {
      then(
        'chromium draws its window on the session Xvfb over X11, and sends no desktop toast',
        async () => {
          const result = skillNoThrow(
            `browser.start --mode headfull --session ${session}`,
            { WAYLAND_DISPLAY: 'wayland-fake' },
          );
          expect(result.stderr).toEqual('');
          expect(result.exitCode).toEqual(0);
          // the human on wayland reads the same ghost start as on X11
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          const record = getDisplayRecord(session)!;
          // .note = cmdline, not environ: chrome rewrites its process title over its env region,
          //         so /proc/<pid>/environ does not show the env chrome was launched with
          const cmdline = getProcCmdline(record.chromiumPid!);
          expect(cmdline).toContain(' --ozone-platform=x11 ');
          expect(cmdline).toContain(' --disable-notifications ');
          expect(
            await getMappedWindowNamesWhen({
              display: record.xvfb!.display,
              auth: record.xvfb!.auth,
              fits: (names) => names.length > 0,
            }),
          ).not.toEqual([]);
        },
      );
    });
  });

  given('[case24] a shown start whose vnc viewer fails to connect', () => {
    const session = 'display-case24';
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      return genFakeHostScreen();
    });
    const fakeViewer = useBeforeAll(async () => ({
      dir: genFakeCommandDir({
        name: 'xtigervncviewer',
        body: ['echo "viewer: unable to open display" >&2', 'exit 1'],
      }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      delAllPidsWithCmdline({ fragment: `browser.${session}/` });
    });
    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when('[t0] browser.start --mode headfull --as shown', () => {
      const result = useBeforeAll(async () =>
        skillNoThrow(
          `browser.start --mode headfull --as shown --session ${session}`,
          {
            DISPLAY: fakeHost.display,
            PATH: `${fakeViewer.dir}:${getPathWithMirrorTools()}`,
          },
        ),
      );

      then(
        'it exits 1, names the viewer failure, and says the start was undone',
        () => {
          expect(result.exitCode).toEqual(1);
          expect(result.stderr).toContain(
            "MalfunctionError: mirror did not start: the vnc viewer (xtigervncviewer) did not connect; the mirror needs tigervnc's viewer",
          );
          expect(result.stderr).toContain('unable to open display');
          expect(result.stderr).toContain('the start was undone');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        },
      );

      then(
        'it undoes the whole start: no chromium, Xvfb, mirror, endpoint, or record',
        async () => {
          expect(getDisplayRecord(session)).toBeNull();
          expect(fs.existsSync(getWsEndpointFile(session))).toBe(false);
          await waitUntil(
            () =>
              getAllPidsWithCmdline({ fragment: `browser.${session}/` })
                .length === 0,
          );
          expect(
            getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
          ).toEqual([]);
        },
      );

      then('a rerun is not refused as already active', () => {
        const rerun = skillNoThrow(
          `browser.start --mode headfull --session ${session}`,
        );
        expect(rerun.stderr).toEqual('');
        expect(rerun.exitCode).toEqual(0);
      });
    });
  });

  given('[case25] a shown start whose chromium crashes, then stop', () => {
    const session = 'display-case25';
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      return genFakeHostScreen();
    });
    const envHuman = () => ({
      DISPLAY: fakeHost.display,
      PATH: getPathWithMirrorTools(),
    });

    beforeAll(() => stopBrowser(session));
    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when('[t0] chromium dies after a shown start', () => {
      const record = useBeforeAll(async () => {
        const started = skillNoThrow(
          `browser.start --mode headfull --as shown --session ${session}`,
          envHuman(),
        );
        if (started.exitCode !== 0)
          throw new MalfunctionError('the setup start failed', {
            session,
            exitCode: started.exitCode,
            stderr: started.stderr,
            hint: 'a shown start on the fake screen should succeed here; read the stderr above',
          });
        const found = getDisplayRecord(session)!;
        const chromiumPid = found.chromiumPid;
        if (!chromiumPid)
          throw new MalfunctionError(
            'the shown start recorded no chromium pid',
            {
              session,
              record: found,
              hint: 'a headfull start writes chromiumPid at launch; read display.json',
            },
          );
        process.kill(chromiumPid, 'SIGKILL');
        await waitUntil(() => !isPidAlive(chromiumPid));
        return found;
      });

      then('get reports the browser gone', () => {
        const result = skillNoThrow(
          `browser.display get --session ${session}`,
          envHuman(),
        );
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain('browser: gone');
      });

      then(
        'stop takes down the mirror and the Xvfb; their screen holds no window',
        async () => {
          expect(record.mirror).not.toBeNull();
          const result = skillNoThrow(
            `browser.stop --session ${session}`,
            envHuman(),
          );
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('mirror: stopped');
          expect(result.stdout).toContain('xvfb: stopped (:');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          expect(isPidAlive(record.mirror!.x11vncPid)).toBe(false);
          expect(isPidAlive(record.mirror!.viewerPid)).toBe(false);
          expect(isPidAlive(record.xvfb!.pid)).toBe(false);
          expect(getDisplayRecord(session)).toBeNull();
          expect(
            await getMappedWindowNamesWhen({
              display: fakeHost.display,
              auth: null,
              fits: (names) => names.length === 0,
            }),
          ).toEqual([]);
        },
      );
    });
  });

  given('[case26] a start on a live headfull session', () => {
    const session = 'display-case26';
    // .note = a shown start checks screen and tools first, so supply both to reach the active check
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      return genFakeHostScreen();
    });

    beforeAll(() => stopBrowser(session));
    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when('[t0] browser.start --as shown, while a ghost is live', () => {
      then(
        'it exits 2 and points to the switch that keeps the pages, not only to --refresh',
        () => {
          skillNoThrow(`browser.start --mode headfull --session ${session}`);
          const result = skillNoThrow(
            `browser.start --mode headfull --as shown --session ${session}`,
            { DISPLAY: fakeHost.display, PATH: getPathWithMirrorTools() },
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stderr).toContain('browser already active');
          // one copy-paste call per state; never `shown|ghost`, which a shell reads as a pipe
          expect(result.stderr).toContain(
            `├─ cd ${process.cwd()} && rhx browser.display set --session ${session} --as shown   # on your screen`,
          );
          expect(result.stderr).toContain(
            `└─ cd ${process.cwd()} && rhx browser.display set --session ${session} --as ghost   # off every screen`,
          );
          expect(result.stderr).not.toContain('shown|ghost');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        },
      );
    });
  });

  given('[case27] a start interrupted mid-launch (ctrl-c, a timeout)', () => {
    const session = 'display-case27';
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      return genFakeHostScreen();
    });
    // .note = a viewer that never connects holds the start in its 10s mirror wait
    const stuckViewer = useBeforeAll(async () => ({
      dir: genFakeCommandDir({
        name: 'xtigervncviewer',
        body: ['exec sleep 60'],
      }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      delAllPidsWithCmdline({ fragment: `browser.${session}/` });
    });
    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when(
      '[t0] a SIGTERM lands while the shown start waits on its mirror',
      () => {
        const result = useBeforeAll(async () =>
          rhxNoThrow(
            [
              `DISPLAY=${fakeHost.display}`,
              `PATH="${stuckViewer.dir}:${getPathWithMirrorTools()}"`,
              // .note = --foreground signals the skill alone: a group signal also kills whichever
              //         child bash waits on, and bash's own `Terminated` report of it would land
              //         in stderr or not, by the moment the signal hit
              'timeout --foreground --preserve-status -s TERM 8',
              `bash "${SKILLS_DIR}/browser.start.sh"`,
              `--mode headfull --as shown --session ${session}`,
            ].join(' '),
          ),
        );

        then(
          'it says the start was interrupted and undone, and exits 130',
          () => {
            // .note = --preserve-status passes the skill's own exit through, not timeout's 124
            expect(result.exitCode).toEqual(130);
            expect(result.stderr).toContain(
              'ConstraintError: the start was interrupted, so it was undone',
            );
            expect(result.stderr).not.toContain('Terminated');
            expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          },
        );

        then(
          'it leaves no chromium, Xvfb, mirror, viewer, endpoint, or record',
          async () => {
            expect(getDisplayRecord(session)).toBeNull();
            expect(fs.existsSync(getWsEndpointFile(session))).toBe(false);
            await waitUntil(
              () =>
                getAllPidsWithCmdline({ fragment: `browser.${session}/` })
                  .length === 0,
            );
            expect(
              getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
            ).toEqual([]);
          },
        );
      },
    );
  });

  given('[case28] two session names that hash to one cdp port', () => {
    const sessionA = 'display-case28';
    const sessionB = getSessionNameOnSamePort({
      session: sessionA,
      prefix: 'display-case28-',
    });

    beforeAll(() => {
      stopBrowser(sessionA);
      delSessionDir(sessionB);
    });
    afterAll(() => {
      stopBrowser(sessionA);
      delSessionDir(sessionB);
    });

    when('[t0] A runs, B is refused, then B is stopped', () => {
      then("B's stop leaves A's browser alone, and says so", () => {
        skillNoThrow(`browser.start --mode headfull --session ${sessionA}`);
        const recordA = getDisplayRecord(sessionA)!;
        const startB = skillNoThrow(
          `browser.start --mode headfull --session ${sessionB}`,
        );
        expect(startB.exitCode).toEqual(2);
        // .note = B holds no state here, so its stop cannot tell A from B run elsewhere: exit 2
        const stopB = skillNoThrow(`browser.stop --session ${sessionB}`);
        expect(stopB.exitCode).toEqual(2);
        expect(stopB.stderr).toContain(
          'ConstraintError: this directory holds no record of the session; the browser on its port was left alone',
        );
        expect(
          asStableSnapshot(stopB.stderr)
            .split(sessionB)
            .join('display-case28-N'),
        ).toMatchSnapshot();
        expect(isPidAlive(recordA.chromiumPid)).toBe(true);
        expect(isPidAlive(recordA.xvfb!.pid)).toBe(true);
      });
    });
  });

  given(
    '[case29] a listener on the cdp port that accepts and never replies',
    () => {
      const session = 'display-case29';
      // .note = bash stays the parent of the silent listener, so a stop of its pid stops both
      const fakeHome = useBeforeAll(async () => ({
        dir: genFakeChromiumHome({
          body: [
            'for arg in "$@"; do case "$arg" in --remote-debugging-port=*) port="${arg#*=}";; esac; done',
            'python3 -c "import socket,sys,time; s=socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); s.bind((\'127.0.0.1\', int(sys.argv[1]))); s.listen(8); time.sleep(120)" "$port" & child=$!',
            "trap 'kill $child; exit 0' TERM",
            'wait $child',
          ],
        }),
      }));

      beforeAll(() => {
        stopBrowser(session);
        delAllPidsWithCmdline({ fragment: `browser.${session}/` });
      });
      afterAll(() => stopBrowser(session));

      when('[t0] browser.start --mode headfull', () => {
        then(
          'it exits 1 within its bound, never hangs, and leaves no process',
          () => {
            const begun = Date.now();
            const result = skillNoThrow(
              `browser.start --mode headfull --session ${session}`,
              { HOME: fakeHome.dir },
            );
            expect(result.exitCode).toEqual(1);
            expect(result.stderr).toContain(
              'MalfunctionError: chromium cdp port never opened',
            );
            expect(result.stderr).toContain(
              'chromium hung before its cdp port opened',
            );
            expect(Date.now() - begun).toBeLessThan(60_000);
            expect(getDisplayRecord(session)).toBeNull();
            expect(
              getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
            ).toEqual([]);
          },
        );
      });
    },
  );

  given(
    '[case30] the human turns a ghost shown, from a terminal with no X screen',
    () => {
      const session = 'display-case30';

      beforeAll(() => stopBrowser(session));
      afterAll(() => stopBrowser(session));

      when(
        '[t0] browser.display set --as shown, in a tty, DISPLAY unset',
        () => {
          then(
            'it exits 2 with a hint for set (not a start flag); the session stays ghost',
            () => {
              skillNoThrow(
                `browser.start --mode headfull --session ${session}`,
              );
              const result = skillInTty(
                `browser.display set --session ${session} --as shown`,
              );
              expect(result.exitCode).toEqual(2);
              expect(result.output).toContain(
                'no screen to show the browser on',
              );
              expect(result.output).toContain(
                'this terminal has no X screen, so the session stays a ghost',
              );
              expect(result.output).not.toContain('rhx browser.start');
              expect(
                asStableDisplaySnapshot(result.output.replace(/\r/g, '')),
              ).toMatchSnapshot();
              expect(getDisplayRecord(session)!.mirror).toBeNull();
            },
          );
        },
      );
    },
  );

  given('[case31] the human turns a ghost shown, and x11vnc fails', () => {
    const session = 'display-case31';
    const fakeHost = useBeforeAll(async () => {
      requireMirrorTools();
      return genFakeHostScreen();
    });
    const fakeX11vnc = useBeforeAll(async () => ({
      dir: genFakeCommandDir({
        name: 'x11vnc',
        body: [
          // .note = -storepasswd must still work, so pass it through to the real x11vnc
          'if [[ "${1:-}" == "-storepasswd" ]]; then exec "$(PATH="${PATH#*:}" command -v x11vnc)" "$@"; fi',
          'echo "x11vnc: listen on port failed" >&2',
          'exit 1',
        ],
      }),
    }));

    beforeAll(() => stopBrowser(session));
    afterAll(() => {
      stopBrowser(session);
      fakeHost.stop();
    });

    when('[t0] browser.display set --as shown, from their terminal', () => {
      then(
        'it exits 1 with the x11vnc log; the session stays ghost, no mirror left',
        () => {
          skillNoThrow(`browser.start --mode headfull --session ${session}`);
          const result = skillInTty(
            `browser.display set --session ${session} --as shown`,
            {
              DISPLAY: fakeHost.display,
              PATH: `${fakeX11vnc.dir}:${getPathWithMirrorTools()}`,
            },
          );
          expect(result.exitCode).toEqual(1);
          expect(result.output).toContain(
            'MalfunctionError: mirror did not start: x11vnc did not open its port',
          );
          expect(result.output).toContain('listen on port failed');
          expect(result.output).toContain('the browser stays a ghost');
          expect(
            asStableDisplaySnapshot(result.output.replace(/\r/g, '')),
          ).toMatchSnapshot();
          expect(getDisplayRecord(session)!.mirror).toBeNull();
          const got = skillNoThrow(`browser.display get --session ${session}`);
          expect(got.stdout).toContain('display: ghost');
          expect(
            getAllPidsWithCmdline({
              fragment: `browser.${session}/mirror.passwd`,
            }),
          ).toEqual([]);
        },
      );
    });
  });

  given('[case32] browser.display via rhx, as a consumer calls it', () => {
    when('[t0] rhx browser.display --help', () => {
      then('the skill resolves through rhx and prints its usage', () => {
        const result = rhxNoThrow('rhx browser.display --help');
        expect(result.exitCode).toEqual(0);
        expect(result.stdout).toContain(
          'usage: browser.display get [--session NAME] | set --as ghost|shown [--session NAME]',
        );
      });
    });
  });

  given(
    '[case33] the human runs a display command from a terminal of their own',
    () => {
      const session = 'display-case33';
      // .note = the session record is relative to the dir the session started in; this dir is not it.
      //         a fresh dir per run, since the port hashes the dir: a fixed dir pins one port, and
      //         on a shared host any tree's live browser on that port breaks the case
      const otherDir = genTempDir({ slug: 'display-case33-other-dir' });

      beforeAll(() => stopBrowser(session));
      afterAll(() => stopBrowser(session));

      when('[t0] a ghost starts, then display runs from another dir', () => {
        const started = useBeforeAll(async () =>
          skillNoThrow(`browser.start --mode headfull --session ${session}`),
        );

        then(
          'the start output names the dir, so its show line runs from anywhere',
          () => {
            expect(started.exitCode).toEqual(0);
            expect(started.stdout).toContain(
              `to show it: cd ${process.cwd()} && rhx browser.display set --session ${session} --as shown`,
            );
          },
        );

        then(
          'the printed prefix, run from another dir, reaches the session',
          () => {
            const prefix = /to show it: (cd .+? && )rhx/.exec(
              started.stdout,
            )![1];
            const result = rhxNoThrow(
              `cd ${otherDir} && ${prefix}bash "${SKILLS_DIR}/browser.display.sh" get --session ${session}`,
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain(
              'display: ghost (off every screen)',
            );
          },
        );

        // .note = the cdp port hashes the tree and the session, so another dir is another tree:
        //         the same name there is a session of its own, with no browser yet

        then(
          'with no prefix, it reports no browser in that tree; this tree keeps its browser',
          () => {
            const result = rhxNoThrow(
              `cd ${otherDir} && bash "${SKILLS_DIR}/browser.display.sh" get --session ${session}`,
            );
            expect(result.exitCode).toEqual(2);
            expect(result.stderr).toContain(
              'ConstraintError: no browser found',
            );
            expect(result.stderr).not.toContain('prior version');
            expect(result.stderr).not.toContain('--refresh');
            expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
            expect(isPidAlive(getDisplayRecord(session)!.chromiumPid)).toBe(
              true,
            );
          },
        );

        then(
          'a stop from another dir with no prefix finds no browser there, and leaves this one alive',
          () => {
            const result = rhxNoThrow(
              `cd ${otherDir} && bash "${SKILLS_DIR}/browser.stop.sh" --session ${session}`,
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain('browser: no browser found');
            expect(result.stdout).not.toContain('browser: stopped');
            expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
            expect(isPidAlive(getDisplayRecord(session)!.chromiumPid)).toBe(
              true,
            );
          },
        );

        // every skill that needs the endpoint shares browser_fail_no_browser, so each gets the same refusal
        [
          { skill: 'browser.describe', args: '' },
          {
            skill: 'browser.action',
            args: `--play "${process.cwd()}/package.json"`,
          },
          { skill: 'browser.session', args: 'set --from @storage' },
          { skill: 'browser.snapshot', args: '--focused' },
        ].forEach(({ skill, args }) =>
          then(
            `${skill} from another dir finds no browser there, and never reaches this one`,
            () => {
              const result = rhxNoThrow(
                `cd ${otherDir} && bash "${SKILLS_DIR}/${skill}.sh" ${args} --session ${session}`,
              );
              expect(result.exitCode).toEqual(2);
              expect(result.stderr).toContain(
                'ConstraintError: no browser found',
              );
              expect(result.stderr).not.toContain(
                'a browser answers on its port',
              );
              expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
            },
          ),
        );

        then(
          'the printed stop line, run from another dir, stops the session',
          async () => {
            expect(started.stdout).toContain(
              `to stop: cd ${process.cwd()} && rhx browser.stop --session ${session}`,
            );
            const record = getDisplayRecord(session)!;
            const prefix = /to stop: (cd .+? && )rhx/.exec(started.stdout)![1];
            const result = rhxNoThrow(
              `cd ${otherDir} && ${prefix}bash "${SKILLS_DIR}/browser.stop.sh" --session ${session}`,
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain('browser: stopped');
            await waitUntil(() => !isPidAlive(record.chromiumPid));
            expect(isPidAlive(record.chromiumPid)).toBe(false);
            expect(isPidAlive(record.xvfb!.pid)).toBe(false);
          },
        );
      });
    },
  );

  given(
    '[case34] a stale session on a port another session now holds, then --refresh',
    () => {
      const sessionA = 'display-case34';
      const sessionB = getSessionNameOnSamePort({
        session: sessionA,
        prefix: 'display-case34-',
      });

      beforeAll(() => {
        stopBrowser(sessionA);
        stopBrowser(sessionB);
        delSessionDir(sessionB);
      });
      afterAll(() => {
        stopBrowser(sessionA);
        delAllPidsWithCmdline({ fragment: `browser.${sessionB}/` });
        delSessionDir(sessionB);
      });

      when(
        '[t0] B dies with its state left behind, A starts, then B is refreshed',
        () => {
          then(
            "B's refresh and B's start leave A's browser alive",
            async () => {
              // B runs, then dies hard (a crash, a reboot): its ws-endpoint and record stay
              skillNoThrow(
                `browser.start --mode headfull --session ${sessionB}`,
              );
              const recordB = getDisplayRecord(sessionB)!;
              if (!recordB.chromiumPid)
                throw new MalfunctionError(
                  'the setup start recorded no chromium pid',
                  {
                    session: sessionB,
                    record: recordB,
                    hint: 'the start should have succeeded; read its output',
                  },
                );
              process.kill(recordB.chromiumPid, 'SIGKILL');
              process.kill(recordB.xvfb!.pid, 'SIGKILL');
              await waitUntil(
                () =>
                  !isPidAlive(recordB.chromiumPid) &&
                  !isPidAlive(recordB.xvfb!.pid),
              );
              await waitUntil(
                () =>
                  getAllPidsWithCmdline({ fragment: `browser.${sessionB}/` })
                    .length === 0,
              );
              expect(fs.existsSync(getWsEndpointFile(sessionB))).toBe(true);

              // A starts on the same port
              const startA = skillNoThrow(
                `browser.start --mode headfull --session ${sessionA}`,
              );
              expect(startA.exitCode).toEqual(0);
              const recordA = getDisplayRecord(sessionA)!;

              // B's refresh must not reach A
              const refreshB = skillNoThrow(
                `browser.start --mode headfull --session ${sessionB} --refresh`,
              );
              expect(refreshB.exitCode).toEqual(2);
              expect(refreshB.stderr).toContain(
                'cdp port held by a browser this session did not record',
              );
              expect(isPidAlive(recordA.chromiumPid)).toBe(true);
              expect(isPidAlive(recordA.xvfb!.pid)).toBe(true);

              // nor B's plain start, which once said "already active, use --refresh"
              const startB = skillNoThrow(
                `browser.start --mode headfull --session ${sessionB}`,
              );
              expect(startB.exitCode).toEqual(2);
              expect(startB.stderr).not.toContain('browser already active');
              expect(isPidAlive(recordA.chromiumPid)).toBe(true);
            },
          );
        },
      );
    },
  );

  given(
    '[case35] a shown start that fails mid-launch (x11vnc cannot store its password)',
    () => {
      const session = 'display-case35';
      const fakeHost = useBeforeAll(async () => {
        requireMirrorTools();
        return genFakeHostScreen();
      });
      // .note = -storepasswd fails, so the start aborts after chromium and Xvfb run
      const fakeX11vnc = useBeforeAll(async () => ({
        dir: genFakeCommandDir({
          name: 'x11vnc',
          body: ['echo "x11vnc: cannot write passwd file" >&2', 'exit 1'],
        }),
      }));

      beforeAll(() => {
        stopBrowser(session);
        delAllPidsWithCmdline({ fragment: `browser.${session}/` });
      });
      afterAll(() => {
        stopBrowser(session);
        fakeHost.stop();
      });

      when('[t0] browser.start --as shown', () => {
        then(
          'it exits 1 and names the cause, and no process, endpoint, or record outlives it',
          async () => {
            const result = skillNoThrow(
              `browser.start --mode headfull --as shown --session ${session}`,
              {
                DISPLAY: fakeHost.display,
                PATH: `${fakeX11vnc.dir}:${getPathWithMirrorTools()}`,
              },
            );
            expect(result.exitCode).toEqual(1);
            expect(result.stderr).toContain(
              'MalfunctionError: mirror did not start: x11vnc could not store the vnc password',
            );
            expect(result.stderr).toContain('x11vnc: cannot write passwd file');
            expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
            expect(getDisplayRecord(session)).toBeNull();
            expect(fs.existsSync(getWsEndpointFile(session))).toBe(false);
            await waitUntil(
              () =>
                getAllPidsWithCmdline({ fragment: `browser.${session}/` })
                  .length === 0,
            );
            expect(
              getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
            ).toEqual([]);
          },
        );
      });
    },
  );

  given(
    '[case36] a stale session whose port another session now holds, then stopped',
    () => {
      const sessionA = 'display-case36';
      const sessionB = getSessionNameOnSamePort({
        session: sessionA,
        prefix: 'display-case36-',
      });

      beforeAll(() => {
        stopBrowser(sessionA);
        stopBrowser(sessionB);
        delSessionDir(sessionB);
      });
      afterAll(() => {
        stopBrowser(sessionA);
        delAllPidsWithCmdline({ fragment: `browser.${sessionB}/` });
        delSessionDir(sessionB);
      });

      when(
        '[t0] B dies with its state left behind, A starts, then B is stopped',
        () => {
          then(
            "B's stop says the holder is not its own, exits 0, and leaves A alive",
            async () => {
              // B runs, then dies hard: its ws-endpoint and record stay, so its stop can prove A foreign
              skillNoThrow(
                `browser.start --mode headfull --session ${sessionB}`,
              );
              const recordB = getDisplayRecord(sessionB)!;
              if (!recordB.chromiumPid)
                throw new MalfunctionError(
                  'the setup start recorded no chromium pid',
                  {
                    session: sessionB,
                    record: recordB,
                    hint: 'the start should have succeeded; read its output',
                  },
                );
              process.kill(recordB.chromiumPid, 'SIGKILL');
              process.kill(recordB.xvfb!.pid, 'SIGKILL');
              await waitUntil(
                () =>
                  !isPidAlive(recordB.chromiumPid) &&
                  !isPidAlive(recordB.xvfb!.pid),
              );

              // A starts on the same port
              const startA = skillNoThrow(
                `browser.start --mode headfull --session ${sessionA}`,
              );
              expect(startA.exitCode).toEqual(0);
              const recordA = getDisplayRecord(sessionA)!;

              // B's stop clears B's own stale state and leaves A's browser be
              const stopB = skillNoThrow(`browser.stop --session ${sessionB}`);
              expect(stopB.exitCode).toEqual(0);
              expect(stopB.stdout).toContain(
                "browser: not this session's (another browser holds the port; left alone)",
              );
              expect(stopB.stdout).toContain('state: removed');
              expect(
                asStableDisplaySnapshot(stopB.stdout)
                  .split(sessionB)
                  .join('display-case36-N'),
              ).toMatchSnapshot();
              expect(fs.existsSync(getWsEndpointFile(sessionB))).toBe(false);
              expect(isPidAlive(recordA.chromiumPid)).toBe(true);
              expect(isPidAlive(recordA.xvfb!.pid)).toBe(true);
            },
          );
        },
      );
    },
  );

  given(
    '[case37] the human turns a ghost shown through rhx, from a terminal of their own',
    () => {
      const session = 'display-case37';
      const fakeHost = useBeforeAll(async () => {
        requireMirrorTools();
        return genFakeHostScreen();
      });
      const envHuman = () => ({
        DISPLAY: fakeHost.display,
        PATH: getPathWithMirrorTools(),
      });

      beforeAll(() => stopBrowser(session));
      afterAll(() => {
        stopBrowser(session);
        fakeHost.stop();
      });

      when(
        '[t0] a ghost starts, then rhx browser.display set --as shown runs in a tty',
        () => {
          then(
            'the tty reaches the skill through rhx: shown, and a window on their screen',
            async () => {
              const started = skillNoThrow(
                `browser.start --mode headfull --session ${session}`,
                envHuman(),
              );
              expect(started.exitCode).toEqual(0);
              const result = rhxInTty(
                `rhx browser.display set --session ${session} --as shown`,
                envHuman(),
              );
              // .note = output first: on a failure, jest then prints the skill's own message
              expect(result.output).toContain(
                'display: shown (on your screen)',
              );
              expect(result.exitCode).toEqual(0);
              expect(
                await getMappedWindowNamesWhen({
                  display: fakeHost.display,
                  auth: null,
                  fits: (names) => names.length > 0,
                }),
              ).not.toEqual([]);
            },
          );
        },
      );
    },
  );

  given(
    '[case38] a start under way: its record written, its endpoint not yet',
    () => {
      const session = 'display-case38';
      // .note = a chromium that never opens its port holds the start in its cdp wait
      const fakeHome = useBeforeAll(async () => ({
        dir: genFakeChromiumHome({
          body: [
            'sleep 120 & child=$!',
            "trap 'kill $child; exit 0' TERM",
            'wait $child',
          ],
        }),
      }));

      beforeAll(() => {
        stopBrowser(session);
        delAllPidsWithCmdline({ fragment: `browser.${session}/` });
      });
      afterAll(() => {
        stopBrowser(session);
        delAllPidsWithCmdline({ fragment: `browser.${session}/` });
      });

      when(
        '[t0] display, a second start, and a stop meet the session mid-start',
        () => {
          then(
            'each reads the record: display sees the session, start refuses, stop kills the recorded chromium',
            async () => {
              const startA = skillInBackground(
                `browser.start --mode headfull --session ${session}`,
                { HOME: fakeHome.dir },
              );
              // .note = a launch's progress, not an exit: the start first looks up chromium
              await waitUntil(
                () =>
                  getDisplayRecord(session) !== null &&
                  getAllPidsWithCmdline({
                    fragment: `browser.${session}/profile`,
                  }).length > 0,
                { withinMs: 30_000 },
              );
              const record = getDisplayRecord(session)!;
              expect(fs.existsSync(getWsEndpointFile(session))).toBe(false);

              // display reads the record, never "no record of the session"
              const got = skillNoThrow(
                `browser.display get --session ${session}`,
              );
              expect(got.stderr).not.toContain(
                'holds no record of the session',
              );
              expect(got.stdout).toContain('display: ghost');

              // a second start refuses: the session is live
              const startB = skillNoThrow(
                `browser.start --mode headfull --session ${session}`,
                { HOME: fakeHome.dir },
              );
              expect(startB.exitCode).toEqual(2);
              expect(startB.stderr).toContain('browser already active');

              // stop kills the recorded chromium by its pid; there is no port to kill by
              // .note = the first start's undo races this stop for the record; stderr names the loser
              const stop = skillNoThrow(`browser.stop --session ${session}`);
              expect({ exitCode: stop.exitCode, stderr: stop.stderr }).toEqual({
                exitCode: 0,
                stderr: '',
              });
              expect(stop.stdout).toContain('browser: stopped');
              await waitUntil(() => !isPidAlive(record.chromiumPid));
              expect(isPidAlive(record.chromiumPid)).toBe(false);
              expect(isPidAlive(record.xvfb!.pid)).toBe(false);

              // the first start sees its chromium gone, fails loud, and leaves no process
              const resultA = await startA.done;
              expect(resultA.exitCode).not.toEqual(0);
              await waitUntil(
                () =>
                  getAllPidsWithCmdline({ fragment: `browser.${session}/` })
                    .length === 0,
              );
              expect(
                getAllPidsWithCmdline({ fragment: `browser.${session}/` }),
              ).toEqual([]);
            },
          );
        },
      );
    },
  );

  given(
    '[case39] a switch to shown interrupted mid-wait (ctrl-c, a timeout)',
    () => {
      const session = 'display-case39';
      const fakeHost = useBeforeAll(async () => {
        requireMirrorTools();
        return genFakeHostScreen();
      });
      // .note = a viewer that never connects holds the switch in its 10s mirror wait
      const stuckViewer = useBeforeAll(async () => ({
        dir: genFakeCommandDir({
          name: 'xtigervncviewer',
          body: ['exec sleep 60'],
        }),
      }));

      beforeAll(() => {
        stopBrowser(session);
        delAllPidsWithCmdline({ fragment: `browser.${session}/` });
      });
      afterAll(() => {
        stopBrowser(session);
        delAllPidsWithCmdline({ fragment: `browser.${session}/` });
        fakeHost.stop();
      });

      when(
        '[t0] a SIGTERM lands while set --as shown waits on its mirror',
        () => {
          then(
            'no mirror outlives it; the session stays ghost, its browser alive; stop exits clean',
            async () => {
              const started = skillNoThrow(
                `browser.start --mode headfull --session ${session}`,
              );
              expect(started.exitCode).toEqual(0);
              const record = getDisplayRecord(session)!;
              // .note = --foreground signals the skill alone, as case27 does, so no bash job report lands
              const result = rhxInTty(
                `timeout --foreground --preserve-status -s TERM 6 bash "${SKILLS_DIR}/browser.display.sh" set --session ${session} --as shown`,
                {
                  DISPLAY: fakeHost.display,
                  PATH: `${stuckViewer.dir}:${getPathWithMirrorTools()}`,
                },
              );
              // .note = --preserve-status passes the skill's own exit through, not timeout's 124
              expect(result.exitCode).toEqual(130);
              expect(result.output).toContain(
                'ConstraintError: the switch was interrupted, so the session stays a ghost',
              );
              expect(result.output).toContain(
                `rerun it: cd ${process.cwd()} && rhx browser.display set --session ${session} --as shown`,
              );
              expect(asStableSnapshot(result.output)).toMatchSnapshot();
              await waitUntil(
                () =>
                  getAllPidsWithCmdline({
                    fragment: `browser.${session}/mirror`,
                  }).length === 0,
              );
              expect(
                getAllPidsWithCmdline({
                  fragment: `browser.${session}/mirror`,
                }),
              ).toEqual([]);
              expect(getDisplayRecord(session)!.display).toEqual('ghost');
              expect(getDisplayRecord(session)!.mirror).toBeNull();
              expect(isPidAlive(record.chromiumPid)).toBe(true);
              const stop = skillNoThrow(`browser.stop --session ${session}`);
              expect(stop.exitCode).toEqual(0);
              expect(stop.stdout).toContain('browser: stopped');
            },
          );
        },
      );
    },
  );

  given(
    '[case40] the record vanishes between its check and its read (a start undo races a stop)',
    () => {
      // .note = a fake node removes the record, then runs the real node: the exact window in
      //         which an interrupted start's undo (rm of display.json) lands under a stop's read
      const fakeNode = useBeforeAll(async () => {
        const nodeReal = rhxNoThrow('command -v node').stdout.trim();
        if (!nodeReal)
          throw new MalfunctionError('node is required for this test', {
            hint: 'node runs every browser skill; check the test PATH',
          });
        const dir = genFakeCommandDir({
          name: 'node',
          body: [
            'for arg in "$@"; do last="$arg"; done',
            'if [[ "${last:-}" == */display.json ]]; then rm -f "$last"; fi',
            `exec ${nodeReal} "$@"`,
          ],
        });
        const recordFile = `${dir}/display.json`;
        fs.writeFileSync(
          recordFile,
          `${JSON.stringify({ mode: 'headfull', chromiumPid: 1, xvfb: null, mirror: null })}\n`,
        );
        return { dir, recordFile };
      });

      when('[t0] the record is read under set -e', () => {
        then(
          'it reads as no record, and the caller goes on (never a set -e abort)',
          () => {
            const result = rhxNoThrow(
              [
                `PATH='${fakeNode.dir}':"$PATH" bash -c '`,
                'set -euo pipefail',
                `source "${SKILLS_DIR}/browser.display.lib.sh"`,
                `DISPLAY_RECORD_FILE="${fakeNode.recordFile}"`,
                'browser_display_read_record',
                'echo "chromium=[$RECORD_CHROMIUM_PID]"',
                "'",
              ].join('\n'),
            );
            expect({
              exitCode: result.exitCode,
              stdout: result.stdout.trim(),
              stderr: result.stderr,
            }).toEqual({ exitCode: 0, stdout: 'chromium=[]', stderr: '' });
            expect(fs.existsSync(fakeNode.recordFile)).toBe(false);
          },
        );
      });
    },
  );

  given('[case41] the Xvfb outlives its stop (a kill that cannot land)', () => {
    const session = 'display-case41';

    // .note = BASH_ENV defines a kill() that does no harm; a function outranks the builtin, so the
    //         stop's kill and kill -9 both miss the Xvfb, the one shape a test can force on its own pid
    const inertKill = useBeforeAll(async () => {
      const dir = genFakeCommandDir({
        name: 'inert-kill.bash',
        body: ['kill() { return 0; }'],
      });
      return { bashEnvFile: `${dir}/inert-kill.bash` };
    });

    beforeAll(() => {
      stopBrowser(session);
      delAllPidsWithCmdline({ fragment: `browser.${session}/` });
    });
    afterAll(() => {
      stopBrowser(session);
      delAllPidsWithCmdline({ fragment: `browser.${session}/` });
    });

    const scene = useBeforeAll(async () => {
      const started = skillNoThrow(
        `browser.start --mode headfull --session ${session}`,
      );
      const record = getDisplayRecord(session)!;
      if (started.exitCode !== 0 || !record.xvfb || !record.chromiumPid)
        throw new MalfunctionError('the setup ghost did not start', {
          session,
          stderr: started.stderr,
          hint: 'case1 proves a ghost start; read its output',
        });
      // chromium goes first, so the stop reaches its display teardown
      const chromiumPid = record.chromiumPid;
      process.kill(chromiumPid, 'SIGKILL');
      await waitUntil(() => !isPidAlive(chromiumPid));
      return { record, xvfbPid: record.xvfb.pid };
    });

    when('[t0] browser.stop runs, and its kill cannot land', () => {
      const result = useThen('it runs', async () =>
        rhxNoThrow(
          `BASH_ENV='${inertKill.bashEnvFile}' bash "${SKILLS_DIR}/browser.stop.sh" --session ${session}`,
        ),
      );

      then(
        'it exits 1 with no success line, names the survivor, and keeps the record for a rerun',
        () => {
          expect(result.exitCode).toEqual(1);
          expect(result.stdout).toEqual('');
          expect(result.stderr).toContain(
            'MalfunctionError: a display process survived its stop',
          );
          expect(result.stderr).toContain(`pid ${scene.xvfbPid}`);
          expect(isPidAlive(scene.xvfbPid)).toBe(true);
          expect(getDisplayRecord(session)).not.toBeNull();
          expect(
            asStableDisplaySnapshot(result.stderr).replace(
              /pid \d+/g,
              'pid PID',
            ),
          ).toMatchSnapshot();
        },
      );
    });

    when('[t1] browser.stop is rerun with a kill that works', () => {
      then('it stops the Xvfb, as the hint says, and clears the record', () => {
        const stop = skillNoThrow(`browser.stop --session ${session}`);
        expect(stop.exitCode).toEqual(0);
        expect(stop.stdout).toContain('xvfb: stopped');
        expect(isPidAlive(scene.xvfbPid)).toBe(false);
        expect(getDisplayRecord(session)).toBeNull();
      });
    });
  });

  given('[case42] a host without curl', () => {
    const session = 'display-case42';
    const pathWithoutCurl = useBeforeAll(async () => ({
      dir: genPathWithout({ absent: ['curl'] }),
    }));

    beforeAll(() => {
      stopBrowser(session);
      delSessionDir(session);
    });
    afterAll(() => stopBrowser(session));

    when('[t0] browser.start --mode headless', () => {
      then(
        'it exits 2 and names curl, so its absence never reads as a dead browser',
        () => {
          const result = skillNoThrow(
            `browser.start --mode headless --session ${session}`,
            { PATH: pathWithoutCurl.dir },
          );
          expect(result.exitCode).toEqual(2);
          expect(result.stdout).toEqual('');
          expect(result.stderr).toContain('ConstraintError: curl not found');
          expect(result.stderr).toContain('"absent":["curl"]');
          expect(result.stderr).toContain('sudo apt-get install curl');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          expect(fs.existsSync(getWsEndpointFile(session))).toBe(false);
        },
      );
    });
  });
});
