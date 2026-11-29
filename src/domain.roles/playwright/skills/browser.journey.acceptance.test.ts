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
  shellInTty,
} from './.test/infra/display';
import { execBashCommand } from './.test/infra/execBashCommand';

/**
 * .what = acceptance journey for the ghost/shown display contract, run blackbox
 *         against the built package's skills (dist/), never the src copy
 * .why = proves the shipped contract a clone and a human meet: a clone starts a
 *        ghost, a clone cannot show it, the human shows it from their terminal,
 *        then hides it, then the session stops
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
const asStableDisplaySnapshot = (output: string) =>
  asStableSnapshot(output.replace(/\r/g, '')).replace(
    XVFB_DISPLAY_PATTERN,
    ':N',
  );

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
const distSkill = (cmd: string, envOverride: { DISPLAY?: string } = {}) =>
  execBashCommand({
    cmd: asSkillExecCmd({ cmd, skillsDir: DIST_SKILLS_DIR }),
    env: { ...envBase, ...envOverride },
  });

/**
 * .what = run a built skill as a human at their own terminal would: a tty
 */
const distSkillInTty = (
  cmd: string,
  envOverride: { DISPLAY?: string; PATH?: string },
) =>
  shellInTty(asSkillExecCmd({ cmd, skillsDir: DIST_SKILLS_DIR }), envOverride);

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

describe('browser.journey (acceptance)', () => {
  given(
    '[case1] a clone starts a ghost, the human shows it, then hides it, then it stops',
    () => {
      const session = 'accept-journey';
      const fakeHost = useBeforeAll(async () => {
        requireDistSkills();
        requireMirrorTools();
        stopSession(session);
        return genFakeHostScreen();
      });
      const envHuman = () => ({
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

      afterAll(() => {
        stopSession(session);
        fakeHost.stop();
      });

      when(
        '[t0] a clone runs browser.start --mode HEADFUL, no --display',
        () => {
          then('it starts as a ghost, and names the way to show it', () => {
            const result = distSkill(
              `browser.start --mode HEADFUL --session ${session}`,
            );
            expect(result.exitCode).toEqual(0);
            expect(result.stdout).toContain(
              'display: ghost (off every screen)',
            );
            expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
            expect(
              getMappedWindowNames({ display: fakeHost.display, auth: null }),
            ).toEqual([]);
          });
        },
      );

      when(
        '[t1] the clone runs browser.display set --to shown, with no tty',
        () => {
          then(
            'it exits 2 and asks the human to run it; the session stays ghost',
            () => {
              const result = distSkill(
                `browser.display set --session ${session} --to shown`,
                { DISPLAY: fakeHost.display },
              );
              expect(result.exitCode).toEqual(2);
              expect(result.stderr).toContain(
                'only a human at their own terminal may turn a session shown',
              );
              expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
              expect(getDisplayRecord(session)!.mirror).toBeNull();
              expect(
                getMappedWindowNames({ display: fakeHost.display, auth: null }),
              ).toEqual([]);
            },
          );
        },
      );

      when(
        '[t2] the human runs browser.display set --to shown, from their terminal',
        () => {
          then(
            'a window onto the session appears on their screen',
            async () => {
              const chromiumPid = getDisplayRecord(session)!.chromiumPid;
              const result = distSkillInTty(
                `browser.display set --session ${session} --to shown`,
                envHuman(),
              );
              // .note = output first: on a failure, jest then prints the skill's own message
              expect(result.output).toContain(
                'display: shown (on your screen)',
              );
              expect(result.exitCode).toEqual(0);
              expect(asStableDisplaySnapshot(result.output)).toMatchSnapshot();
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

      when('[t3] the human runs browser.display get', () => {
        then('it reports display: shown, and the way to hide it', () => {
          const result = distSkill(
            `browser.display get --session ${session}`,
            envHuman(),
          );
          expect(result.exitCode).toEqual(0);
          expect(result.stdout).toContain('display: shown');
          expect(asStableDisplaySnapshot(result.stdout)).toMatchSnapshot();
        });
      });

      when('[t4] the human runs browser.display set --to ghost', () => {
        then(
          'the window leaves their screen; the same browser lives on',
          async () => {
            const record = getDisplayRecord(session)!;
            const result = distSkill(
              `browser.display set --session ${session} --to ghost`,
              envHuman(),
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

      when('[t5] the clone runs browser.stop', () => {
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
});
