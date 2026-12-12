import { ConstraintError, MalfunctionError } from 'helpful-errors';
import { given, then, useBeforeAll, when } from 'test-fns';

import * as fs from 'node:fs';
import * as path from 'node:path';
import { asSkillExecCmd } from './.test/infra/asSkillExecCmd';
import { asStableSnapshot, CACHE_ROOT } from './.test/infra/browser';
import {
  genFakeHostScreen,
  getDisplayRecord,
  getMappedWindowNames,
  getMappedWindowNamesWhen,
  getPathWithMirrorTools,
  isPidAlive,
  requireMirrorTools,
} from './.test/infra/display';
import { execBashCommand } from './.test/infra/execBashCommand';

/**
 * .what = acceptance journey for the ghost/shown display contract, run blackbox
 *         against the built package's skills (dist/), never the src copy
 * .why = proves the shipped contract a clone and its human meet: a clone starts a
 *        ghost, works it off every screen, shows it to the human when it needs
 *        them, hides it again, then stops the session; all from a clone's shell
 * .note = the human's screen is a fake Xvfb the test owns; no window ever
 *         reaches a real screen
 */

// the built skills: the contract as it ships
const DIST_SKILLS_DIR = path.join(
  process.cwd(),
  'dist/domain.roles/playwright/skills',
);

// .decode = xvfb display label in output: "xvfb: stopped (:NN)"
const XVFB_DISPLAY_PATTERN = /:\d+/g;
// .decode = a case session name carries the test pid: "accept-journey-12345"
const JOURNEY_SESSION_PATTERN =
  /(accept-journey|accept-five-ghost-starts)-\d+/g;
const asStableDisplaySnapshot = (output: string) =>
  asStableSnapshot(output)
    .replace(XVFB_DISPLAY_PATTERN, ':N')
    .replace(JOURNEY_SESSION_PATTERN, '$1');

// the env every call runs under: off every real screen, with the test's own cache
const envBase = {
  ...process.env,
  CACHE_ROOT,
  BROWSER_WS_ENDPOINT: '',
  DISPLAY: '',
  WAYLAND_DISPLAY: '',
};

/**
 * .what = run a built skill as a clone would: no tty
 */
const distSkill = (
  cmd: string,
  envOverride: {
    DISPLAY?: string;
    PATH?: string;
    WAYLAND_DISPLAY?: string;
    DBUS_SESSION_BUS_ADDRESS?: string;
  } = {},
) =>
  execBashCommand({
    cmd: asSkillExecCmd({ cmd, skillsDir: DIST_SKILLS_DIR }),
    env: { ...envBase, ...envOverride },
  });

/**
 * .what = require the built package, or fail loud
 * .why = an acceptance test against an absent build proves naught
 */
const requireDistSkills = (): void => {
  if (!fs.existsSync(path.join(DIST_SKILLS_DIR, 'browser.display.sh')))
    throw new ConstraintError(
      'the built package is absent; acceptance tests run against dist/',
      {
        distSkillsDir: DIST_SKILLS_DIR,
        hint: 'run: npm run build',
      },
    );
};

/**
 * .what = stop a session via the built skill; fail loud on any exit but 0
 */
const stopSession = (session: string): void => {
  const result = distSkill(`browser.stop --session ${session}`);
  if (result.exitCode !== 0)
    throw new MalfunctionError('the built browser.stop failed', {
      session,
      exitCode: result.exitCode,
      stderr: result.stderr,
      hint: 'read the stderr above; a stop of an absent browser exits 0',
    });
};

// the watch after each start: 20 reads 250ms apart, ≥ 5s, the bound the shown proofs poll within
// .note = the bounds it accepts:
//   - a window that appears and leaves inside one 250ms gap goes unseen; the theft the wish
//     names keeps its window on the host, so it spans many reads
//   - each read runs one bash with xprop and xwininfo; a round has the 90s acceptance bound,
//     so the watch fits unless one read takes past ~4s
//   - the start itself runs synchronously, so no read lands inside it; a window that appears and
//     leaves before the start returns goes unseen. the launch channel read covers that span: it
//     proves the ghost chromium was never pointed at the host at all
const HOST_WATCH_GAP_MS = 250;
const HOST_WATCH_READS = 20;

// the human's other screen channels, as a desktop session sets them. no compositor or bus
// serves either value, so a ghost start that forwards one is caught by the launch read,
// never by a real socket
const HOST_CHANNELS_SENTINEL = {
  WAYLAND_DISPLAY: 'wayland-sentinel-of-the-focus-case',
  DBUS_SESSION_BUS_ADDRESS:
    'unix:path=/nonexistent/bus-sentinel-of-the-focus-case',
};

/**
 * .what = stop a session, then its fake host, even when the session stop throws
 * .why = a teardown that throws at the session stop must not leave an Xvfb behind
 * .note = a setup that threw made no fake host. `in` reads the useBeforeAll proxy's target,
 *         which gains its keys only once setup returns, so it never fires the proxy's throw
 */
const stopSessionThenHost = (input: {
  session: string;
  fakeHost: { stop: () => void };
}): void => {
  try {
    stopSession(input.session);
  } finally {
    if ('stop' in input.fakeHost) input.fakeHost.stop();
  }
};

/**
 * .what = start a headfull session via the built skill, with DISPLAY on a host screen
 * .why = a start that breaks must name who fixes it, as the skill's exit code does:
 *        exit 2 is the caller's to fix, any other exit the system's
 */
const startSessionOnHost = (input: {
  session: string;
  display: string;
  as: 'ghost' | 'shown';
}) => {
  // .note = a ghost start takes no --as and no mirror tools, as a clone's bare start would,
  //         and inherits every host channel a desktop session sets
  const result =
    input.as === 'shown'
      ? distSkill(
          `browser.start --mode headfull --session ${input.session} --as shown`,
          { DISPLAY: input.display, PATH: getPathWithMirrorTools() },
        )
      : distSkill(`browser.start --mode headfull --session ${input.session}`, {
          DISPLAY: input.display,
          ...HOST_CHANNELS_SENTINEL,
        });
  const fault = {
    session: input.session,
    as: input.as,
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    hint: 'read the stderr above; the start names its own fix there, e.g. a host that denies chromium its sandbox',
  };
  if (result.exitCode === 2)
    throw new ConstraintError('the built browser.start refused', fault);
  if (result.exitCode !== 0)
    throw new MalfunctionError('the built browser.start failed', fault);
  return result;
};

/**
 * .what = read the windows of a host screen via the built screen.focus.get
 * .why = the whole read (the active line plus each viewable window) is the oracle:
 *        a fake host has no window manager, so its active line alone reads none always
 */
const getHostRead = (input: { display: string }) =>
  distSkill(`screen.focus.get --display ${input.display}`);

/**
 * .what = cast a host read to the text a watch compares
 * .why = a failed read carries its exit and stderr, so the diff names the cause
 */
const asHostRead = (input: {
  exitCode: number;
  stdout: string;
  stderr: string;
}): string =>
  input.exitCode === 0
    ? input.stdout
    : `exit ${input.exitCode}: ${input.stderr}`;

/**
 * .what = decide whether a host read equals the baseline read
 * .why = the one oracle: a ghost round must keep every read at baseline, a shown round must not
 */
const isHostReadAtBaseline = (input: {
  read: string;
  baselineRead: string;
}): boolean => input.read === input.baselineRead;

/**
 * .what = cast a host read to its count of viewable windows, or null if the read shows none
 * .why = the one home of the `viewable windows: N` format: the baseline asserts 0, and the
 *        shown bite asserts a count above 0, since a failed read (`exit N: <stderr>`) drifts
 *        too but carries no count
 */
const asViewableWindowCount = (input: { read: string }): number | null => {
  const found = /viewable windows: (\d+)/.exec(input.read);
  return found ? Number(found[1]) : null;
};

/**
 * .what = the reads of one round that differ from the baseline read
 * .why = one pure oracle, the same for a ghost round (no drift) and a shown round (a drift)
 */
const getAllHostDriftsOffBaseline = <T extends { read: string }>(input: {
  reads: T[];
  baselineRead: string;
}): T[] =>
  input.reads.filter(
    (entry) =>
      !isHostReadAtBaseline({
        read: entry.read,
        baselineRead: input.baselineRead,
      }),
  );

/**
 * .what = cast a `screen.focus.get --pid` read to the screen channels it names
 * .why = one home of the `├─ NAME: value` format, so the round asserts on fields, not text
 */
const asLaunchChannels = (input: { read: string }): Record<string, string> =>
  Object.fromEntries(
    Array.from(input.read.matchAll(/[├└]─ (\w+): (.*)$/gm), (found) => [
      found[1],
      found[2]!.trim(),
    ]),
  );

/**
 * .what = read the screen channels the session's chromium was launched toward
 * .why = the deterministic half of the guard: a ghost chromium launched toward the host's
 *        DISPLAY, wayland socket, or session bus could reach the host, whether or not a
 *        window landed inside the watch
 * .note = it returns the session's own Xvfb display and whether the pid lives, so a read of a
 *         process that already exited (every channel `(unset)`) can never pass for a clean launch
 */
const getLaunchChannels = (input: { session: string }) => {
  const record = getDisplayRecord(input.session)!;
  const result = distSkill(`screen.focus.get --pid ${record.chromiumPid}`);
  if (result.exitCode !== 0)
    throw new MalfunctionError('the launch read of the ghost chromium failed', {
      chromiumPid: record.chromiumPid,
      exitCode: result.exitCode,
      stderr: result.stderr,
      hint: 'read the stderr above; screen.focus.get names its own fix there',
    });
  return {
    channels: asLaunchChannels({ read: result.stdout }),
    chromiumAlive: isPidAlive(record.chromiumPid),
    sessionDisplay: record.xvfb?.display ?? null,
  };
};

/**
 * .what = label each read of one round with its round and its moment
 * .why = a drift then says when the host changed: before the start, through it, or after
 */
const asLabeledHostReads = (input: {
  round: number;
  readBefore: string;
  readsThrough: string[];
  readAfter: string;
}) => [
  { round: input.round, moment: 'before the start', read: input.readBefore },
  ...input.readsThrough.map((read) => ({
    round: input.round,
    moment: 'through the start',
    read,
  })),
  { round: input.round, moment: 'after the stop', read: input.readAfter },
];

/**
 * .what = read the host once per gap, for the reads left in the watch
 * .why = a window appears a beat after the start returns, so one read could beat it
 */
const getAllHostReadsThroughWatch = async (input: {
  display: string;
  readsLeft: number;
}): Promise<string[]> => {
  if (input.readsLeft === 0) return [];
  const read = asHostRead(getHostRead({ display: input.display }));
  await new Promise((r) => setTimeout(r, HOST_WATCH_GAP_MS));
  const readsLater = await getAllHostReadsThroughWatch({
    display: input.display,
    readsLeft: input.readsLeft - 1,
  });
  return [read, ...readsLater];
};

/**
 * .what = run one round on the host and return its start plus each read off the baseline
 * .why = the ghost rounds and the shown bite run this same operation, so the bite proves the
 *        very check the rounds pass: a ghost round drifts no read, a shown round must drift
 * .note = each drift names its round and moment, so a red diff says when the host changed
 */
const getHostDriftAcrossStart = async (input: {
  session: string;
  display: string;
  as: 'ghost' | 'shown';
  baselineRead: string;
  round: number;
}) => {
  // .note = a stop first: a round cut short must not refuse the next start
  stopSession(input.session);
  const readBefore = asHostRead(getHostRead({ display: input.display }));
  const start = startSessionOnHost({
    session: input.session,
    display: input.display,
    as: input.as,
  });
  const readsThrough = await getAllHostReadsThroughWatch({
    display: input.display,
    readsLeft: HOST_WATCH_READS,
  });
  const launch = getLaunchChannels({ session: input.session });
  stopSession(input.session);
  const readAfter = asHostRead(getHostRead({ display: input.display }));

  const reads = asLabeledHostReads({
    round: input.round,
    readBefore,
    readsThrough,
    readAfter,
  });
  const drifts = getAllHostDriftsOffBaseline({
    reads,
    baselineRead: input.baselineRead,
  });
  return { start, launch, drifts };
};

describe('browser.journey (acceptance)', () => {
  given(
    '[case1] a clone starts a ghost, shows it to the human, hides it, then stops it',
    () => {
      // .note = the cdp port derives from the session name, and a shared host runs other trees'
      //         browsers on the same slots; the pid in the name moves each run to a slot of its own
      const session = `accept-journey-${process.pid}`;
      const fakeHost = useBeforeAll(async () => {
        requireDistSkills();
        requireMirrorTools();
        stopSession(session);
        return genFakeHostScreen();
      });
      const envOnHost = () => ({
        DISPLAY: fakeHost.display,
        PATH: getPathWithMirrorTools(),
      });
      const getHostWindowsWhen = (status: 'shown' | 'ghost') =>
        getMappedWindowNamesWhen({
          display: fakeHost.display,
          auth: null,
          fits: (names) =>
            status === 'shown' ? names.length > 0 : names.length === 0,
        });

      afterAll(() => stopSessionThenHost({ session, fakeHost }));

      when('[t0] a clone runs browser.start --mode headfull, no --as', () => {
        then('it starts as a ghost, and names the way to show it', () => {
          const result = distSkill(
            `browser.start --mode headfull --session ${session}`,
          );
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('display: ghost (off every screen)');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          expect(
            getMappedWindowNames({ display: fakeHost.display, auth: null }),
          ).toEqual([]);
        });
      });

      when(
        '[t1] the clone runs browser.display set --as shown, with no tty',
        () => {
          then(
            'a window onto the session appears on the human screen; chrome never restarts',
            async () => {
              const chromiumPid = getDisplayRecord(session)!.chromiumPid;
              const result = distSkill(
                `browser.display set --session ${session} --as shown`,
                envOnHost(),
              );
              // .note = output first: on a failure, jest then prints the skill's own message
              expect(result.stdout).toContain(
                'display: shown (on your screen)',
              );
              expect(result.exitCode).toEqual(0);
              expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
              const hostWindows = await getHostWindowsWhen('shown');
              expect(
                hostWindows.some((name) => name.includes(`browser:${session}`)),
              ).toBe(true);
              expect(getDisplayRecord(session)!.chromiumPid).toEqual(
                chromiumPid,
              );
              expect(isPidAlive(chromiumPid)).toBe(true);
            },
          );
        },
      );

      when('[t2] the clone runs browser.display get', () => {
        then('it reports display: shown, and the way to hide it', () => {
          const result = distSkill(
            `browser.display get --session ${session}`,
            envOnHost(),
          );
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('display: shown');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        });
      });

      when('[t3] the clone runs browser.display set --as ghost', () => {
        then(
          'the window leaves the human screen; the same browser lives on',
          async () => {
            const record = getDisplayRecord(session)!;
            const result = distSkill(
              `browser.display set --session ${session} --as ghost`,
              envOnHost(),
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain(
              'display: ghost (off every screen)',
            );
            expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
            expect(await getHostWindowsWhen('ghost')).toEqual([]);
            expect(isPidAlive(record.mirror!.x11vncPid)).toBe(false);
            expect(isPidAlive(record.chromiumPid)).toBe(true);
          },
        );
      });

      when('[t4] the clone runs browser.stop', () => {
        then('it stops the browser and the Xvfb the start made', () => {
          const record = getDisplayRecord(session)!;
          const result = distSkill(`browser.stop --session ${session}`);
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('xvfb: stopped (:');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
          expect(isPidAlive(record.chromiumPid)).toBe(false);
          expect(isPidAlive(record.xvfb!.pid)).toBe(false);
        });
      });
    },
  );

  given(
    '[case2] five headful ghost starts, back to back, with DISPLAY on the human screen',
    () => {
      // .note = the pid in the name moves the cdp port to a slot of its own on a shared host
      const session = `accept-five-ghost-starts-${process.pid}`;
      // one setup for the host and its baseline, so a failed setup throws one clean cause
      const fakeHost = useBeforeAll(async () => {
        requireDistSkills();
        stopSession(session);
        const screen = await genFakeHostScreen();

        // the one read every later read must equal; a window left by any round fails the rest.
        // any throw past the host's start stops it first, since teardown never sees this host
        try {
          const result = getHostRead({ display: screen.display });
          if (result.exitCode !== 0)
            throw new ConstraintError(
              'the baseline read of the fake host failed',
              {
                display: screen.display,
                exitCode: result.exitCode,
                stderr: result.stderr,
                hint: 'read the stderr above; screen.focus.get names its own fix there, e.g. x11-utils absent → sudo apt-get install x11-utils',
              },
            );
          return { ...screen, baselineRead: result.stdout };
        } catch (error) {
          screen.stop();
          throw error;
        }
      });

      afterAll(() => stopSessionThenHost({ session, fakeHost }));

      when('[t0] the fake host is read once, before any start', () => {
        then(
          'it reads an empty screen: the baseline every later read must equal',
          () => {
            expect(
              asViewableWindowCount({ read: fakeHost.baselineRead }),
            ).toEqual(0);
            expect(
              asStableDisplaySnapshot(fakeHost.baselineRead),
            ).toMatchSnapshot();
          },
        );
      });

      [1, 2, 3, 4, 5].forEach((round) =>
        when(
          `[t${round}] round ${round}: a clone runs browser.start --mode headfull, no --as`,
          () => {
            then(
              'every host read before, through, and after the start equals the baseline read',
              async () => {
                const { start, launch, drifts } = await getHostDriftAcrossStart(
                  {
                    session,
                    display: fakeHost.display,
                    as: 'ghost',
                    baselineRead: fakeHost.baselineRead,
                    round,
                  },
                );
                expect(start.stdout).toContain(
                  'display: ghost (off every screen)',
                );

                // one snapshot is enough: the five rounds print the same start output
                if (round === 1)
                  expect(
                    asStableDisplaySnapshot(start.stdout),
                  ).toMatchSnapshot();

                // .note = the cure for each host channel is in browser.start.sh: HEADFULL_FLAGS pins
                //         ozone to x11, and launch_chromium strips the wayland socket and the session
                //         bus and points DISPLAY at the session's own Xvfb
                expect({
                  chromiumAlive: launch.chromiumAlive,
                  displayIsSessionOwn:
                    launch.channels.DISPLAY === launch.sessionDisplay,
                  displayOnHost: launch.channels.DISPLAY === fakeHost.display,
                  waylandDisplay: launch.channels.WAYLAND_DISPLAY,
                  sessionBus: launch.channels.DBUS_SESSION_BUS_ADDRESS,
                  ozone: launch.channels.ozone,
                }).toEqual({
                  chromiumAlive: true,
                  displayIsSessionOwn: true,
                  displayOnHost: false,
                  waylandDisplay: '(unset)',
                  sessionBus: '(unset)',
                  ozone: '--ozone-platform=x11',
                });

                // .note = a drift means a ghost start reached the host screen; the first names its moment
                expect({
                  count: drifts.length,
                  first: drifts[0] ?? null,
                }).toEqual({ count: 0, first: null });
              },
            );
          },
        ),
      );

      when(
        '[t6] the same start runs --as shown: a window the case must catch',
        () => {
          then(
            'the check the ghost rounds pass sees it: the shown start is named, a read drifts, and the drifted read shows a window',
            async () => {
              // only the shown start needs the mirror tools, so a seat without them fails here alone,
              // after the five ghost rounds ran without them
              requireMirrorTools();
              const { start, drifts } = await getHostDriftAcrossStart({
                session,
                display: fakeHost.display,
                as: 'shown',
                baselineRead: fakeHost.baselineRead,
                round: 6,
              });
              expect(start.stdout).toContain('display: shown (on your screen)');
              expect(asStableDisplaySnapshot(start.stdout)).toMatchSnapshot();

              // a failed read (`exit N: <stderr>`) drifts too but shows no window, so it cannot pass here;
              // the window's drift must carry this round and the watch moment, so the labels a red ghost
              // round would report are proven on every run
              const driftWithWindow =
                drifts.find(
                  (drift) =>
                    (asViewableWindowCount({ read: drift.read }) ?? 0) > 0,
                ) ?? null;
              expect({
                count: drifts.length,
                first: drifts[0] ?? null,
                driftWithWindow,
              }).toMatchObject({
                driftWithWindow: { round: 6, moment: 'through the start' },
              });

              // what the commander reads on a red round: its round, its moment, and the read that differs
              expect(
                asStableDisplaySnapshot(
                  `round ${driftWithWindow?.round}, ${driftWithWindow?.moment}\n${driftWithWindow?.read}`,
                )
                  .replace(/0x[0-9a-f]+/g, '0xID')
                  .replace(/name#[0-9a-f]{8}/g, 'name#HASH'),
              ).toMatchSnapshot();
            },
          );
        },
      );
    },
  );
});
