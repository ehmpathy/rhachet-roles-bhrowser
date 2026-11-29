import { given, then, useThen, when } from 'test-fns';

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { asActionResult } from './.test/infra/asActionResult';
import { asCookieKeysBesideGoogle } from './.test/infra/asCookieKeysBesideGoogle';
import { asOutputWithCookieCountBesideGoogle } from './.test/infra/asOutputWithCookieCountBesideGoogle';
import {
  asStableSnapshot,
  CACHE_ROOT,
  getWsEndpointFile,
  skillFull,
  skillNoThrow,
  stopBrowser,
} from './.test/infra/browser';
import { setSeedCookiePlaybook } from './.test/infra/setSeedCookiePlaybook';

/**
 * .what = journey acceptance tests for browser workflow skills
 *
 * .why = verify complete browser workflows work end-to-end:
 *        - happy path (start → describe → action → snapshot → stop)
 *        - blocked state (action fails → snapshot captures error state)
 *        - session handoff (headful auth → session save → headless resume)
 */
describe('browser.journey', () => {
  const session = 'test-journey';

  afterAll(() => {
    stopBrowser(session);
  });

  given('[case1] happy path workflow', () => {
    // playbook for action test
    const playbookDir = path.join(CACHE_ROOT, 'test-playbooks');
    const playbookPath = path.join(playbookDir, 'navigate.play.ts');

    beforeAll(() => {
      stopBrowser(session);
      // create test playbook at given level (not inside when)
      mkdirSync(playbookDir, { recursive: true });
      writeFileSync(
        playbookPath,
        `
import type { Page, Browser } from 'playwright';
export const action = async (input: { page: Page; browser: Browser }) => {
  await input.page.goto('https://example.com');
  return { navigated: true };
};
`.trim(),
      );
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when('[t0] browser.start launches browser', () => {
      const result = useThen('start succeeds', () =>
        skillFull(`browser.start --session ${session} --mode HEADLESS`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows browser started', () => {
        expect(result.stdout).toContain('browser.start');
        expect(result.stdout).toContain('session');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t1] browser.describe lists tabs', () => {
      const result = useThen('describe succeeds', () =>
        skillFull(`browser.describe --session ${session}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output lists tabs', () => {
        expect(result.stdout).toMatch(/\[\d+\]/);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t2] browser.action runs playbook', () => {
      const result = useThen('action succeeds', () =>
        skillFull(`browser.action --session ${session} --play ${playbookPath}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows url before and after', () => {
        expect(result.stdout).toContain('url');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t3] browser.snapshot captures state', () => {
      const result = useThen('snapshot succeeds', () =>
        skillFull(`browser.snapshot --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows files captured', () => {
        expect(result.stdout).toContain('snapshot');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t4] browser.stop terminates browser', () => {
      const result = useThen('stop succeeds', () =>
        skillFull(`browser.stop --session ${session}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows browser stopped', () => {
        expect(result.stdout).toContain('browser.stop');
        expect(result.stdout).toContain('session');
      });

      then('ws-endpoint file is removed', () => {
        const wsFile = getWsEndpointFile(session);
        expect(existsSync(wsFile)).toBe(false);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });
  });

  given('[case2] blocked state workflow', () => {
    // playbook that throws error for action failure test
    const playbookDir = path.join(CACHE_ROOT, 'test-playbooks');
    const playbookPath = path.join(playbookDir, 'fail.play.ts');

    beforeAll(() => {
      stopBrowser(session);
      // create error-throw playbook at given level (not inside when)
      mkdirSync(playbookDir, { recursive: true });
      writeFileSync(
        playbookPath,
        `
import type { Page, Browser } from 'playwright';
import { UnexpectedCodePathError } from 'helpful-errors';
export const action = async (input: { page: Page; browser: Browser }) => {
  throw new UnexpectedCodePathError('simulated playbook failure', { hint: 'test playbook designed to fail' });
};
`.trim(),
      );
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when('[t0] browser.start launches browser', () => {
      const result = useThen('start succeeds', () =>
        skillFull(`browser.start --session ${session} --mode HEADLESS`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });

    when('[t1] browser.describe lists tabs', () => {
      const result = useThen('describe succeeds', () =>
        skillFull(`browser.describe --session ${session}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });

    when('[t2] browser.action runs playbook that fails', () => {
      const result = useThen('action fails as expected', () =>
        skillNoThrow(
          `browser.action --session ${session} --play ${playbookPath}`,
        ),
      );

      then('exit code is 1 (malfunction)', () => {
        expect(result.exitCode).toBe(1);
      });

      then('stderr contains UnexpectedCodePathError', () => {
        expect(result.stderr).toContain('UnexpectedCodePathError');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });

    when('[t3] browser.snapshot captures error state', () => {
      const result = useThen('snapshot succeeds', () =>
        skillFull(`browser.snapshot --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('snapshot was captured despite action failure', () => {
        expect(result.stdout).toContain('snapshot');
      });
    });

    when('[t4] browser.stop terminates browser', () => {
      const result = useThen('stop succeeds', () =>
        skillFull(`browser.stop --session ${session}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });
  });

  given('[case3] session management workflow', () => {
    const sessionDir = path.join(CACHE_ROOT, `browser.${session}`);
    const sessionState = path.join(sessionDir, 'storageState.json');
    const sessionStateBackup = path.join(
      sessionDir,
      'storageState.backup.json',
    );

    const seedPlaybookPath = path.join(
      CACHE_ROOT,
      'test-playbooks',
      'seed-cookie.play.ts',
    );

    beforeAll(() => {
      stopBrowser(session);
      setSeedCookiePlaybook({ playbookPath: seedPlaybookPath });
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when(
      '[t0] browser.start launches browser, seeded with one known cookie',
      () => {
        // .note = the seed fixes the saved cookie count; see setSeedCookiePlaybook for the race it removes
        const result = useThen('start and seed succeed', () => {
          const started = skillFull(
            `browser.start --session ${session} --mode HEADLESS`,
          );
          const seeded = skillFull(
            `browser.action --session ${session} --play ${seedPlaybookPath}`,
          );
          return { started, seeded };
        });

        then('exit code is 0', () => {
          expect(result.started.exitCode).toBe(0);
        });

        then('the browser holds exactly one known cookie', () => {
          expect(asActionResult({ stdout: result.seeded.stdout })).toEqual({
            cookies: 1,
          });
        });
      },
    );

    when('[t1] browser.session set saves state to file', () => {
      const result = useThen('session set succeeds', () =>
        skillFull(`browser.session set --session ${session} --from @storage`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('state file is created', () => {
        expect(existsSync(sessionState)).toBe(true);
      });

      then(
        "state file holds the seeded cookie, and none but google's own beside it",
        () => {
          const content = JSON.parse(readFileSync(sessionState, 'utf-8'));
          expect(
            asOutputWithCookieCountBesideGoogle({
              output: result.stdout,
              cookies: content.cookies,
            }),
          ).toContain('cookies: 1\n');
          expect(
            asCookieKeysBesideGoogle({ cookies: content.cookies }),
          ).toEqual([['seed', 'example.com']]);
        },
      );

      then('output matches snapshot', () => {
        const content = JSON.parse(readFileSync(sessionState, 'utf-8'));
        expect(
          asOutputWithCookieCountBesideGoogle({
            output: asStableSnapshot(result.stdout),
            cookies: content.cookies,
          }),
        ).toMatchSnapshot();
      });

      then('backup copy created for restore test', () => {
        copyFileSync(sessionState, sessionStateBackup);
        expect(existsSync(sessionStateBackup)).toBe(true);
      });
    });

    when('[t2] browser.stop terminates first browser', () => {
      const result = useThen('stop succeeds', () =>
        skillFull(`browser.stop --session ${session}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });

    when('[t3] browser.start launches new browser', () => {
      const result = useThen('start succeeds', () =>
        skillFull(`browser.start --session ${session} --mode HEADLESS`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });

    when('[t4] browser.session set restores state from file', () => {
      const result = useThen('session set from file succeeds', () =>
        skillFull(
          `browser.session set --session ${session} --from ${sessionStateBackup}`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows state restored, with the seeded cookie count', () => {
        const backup = JSON.parse(readFileSync(sessionStateBackup, 'utf-8'));
        expect(result.stdout).toContain('session');
        expect(
          asOutputWithCookieCountBesideGoogle({
            output: result.stdout,
            cookies: backup.cookies,
          }),
        ).toContain('cookies: 1\n');
      });

      then('output matches snapshot', () => {
        const backup = JSON.parse(readFileSync(sessionStateBackup, 'utf-8'));
        expect(
          asOutputWithCookieCountBesideGoogle({
            output: asStableSnapshot(result.stdout),
            cookies: backup.cookies,
          }),
        ).toMatchSnapshot();
      });
    });

    when('[t5] browser.session get shows current state', () => {
      const result = useThen('session get succeeds', () =>
        skillFull(`browser.session get --session ${session}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains session info, with the seeded cookie count', () => {
        const content = JSON.parse(readFileSync(sessionState, 'utf-8'));
        expect(result.stdout).toContain('session');
        expect(
          asOutputWithCookieCountBesideGoogle({
            output: result.stdout,
            cookies: content.cookies,
          }),
        ).toContain('cookies: 1\n');
      });

      then('output matches snapshot', () => {
        const content = JSON.parse(readFileSync(sessionState, 'utf-8'));
        expect(
          asOutputWithCookieCountBesideGoogle({
            output: asStableSnapshot(result.stdout),
            cookies: content.cookies,
          }),
        ).toMatchSnapshot();
      });
    });

    when('[t6] browser.stop terminates browser', () => {
      const result = useThen('stop succeeds', () =>
        skillFull(`browser.stop --session ${session}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });
  });

  given('[case4] a clone works a HEADFUL ghost, start to stop', () => {
    // .note = the ghost is the HEADFUL default, so this is the path a clone walks between start and stop
    const sessionGhost = 'test-journey-ghost';
    const sessionGhostState = path.join(
      CACHE_ROOT,
      `browser.${sessionGhost}`,
      'storageState.json',
    );
    const seedPlaybookPath = path.join(
      CACHE_ROOT,
      'test-playbooks',
      'seed-cookie.play.ts',
    );

    beforeAll(() => {
      stopBrowser(sessionGhost);
      setSeedCookiePlaybook({ playbookPath: seedPlaybookPath });
    });

    afterAll(() => {
      stopBrowser(sessionGhost);
    });

    when('[t0] browser.start launches a HEADFUL browser, no --display', () => {
      const result = useThen('start succeeds', () =>
        skillFull(`browser.start --session ${sessionGhost} --mode HEADFUL`),
      );

      then('it starts as a ghost', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('display: ghost (off every screen)');
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t1] browser.describe lists its tabs', () => {
      const result = useThen('describe succeeds', () =>
        skillFull(`browser.describe --session ${sessionGhost}`),
      );

      then('it lists one tab', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toMatch(/\[0\]/);
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t2] browser.action runs a playbook on the ghost', () => {
      const result = useThen('action succeeds', () =>
        skillFull(
          `browser.action --session ${sessionGhost} --play ${seedPlaybookPath}`,
        ),
      );

      then('the playbook ran, and left exactly its one cookie', () => {
        expect(result.exitCode).toBe(0);
        expect(asActionResult({ stdout: result.stdout })).toEqual({
          cookies: 1,
        });
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t3] browser.snapshot captures the ghost', () => {
      const result = useThen('snapshot succeeds', () =>
        skillFull(`browser.snapshot --session ${sessionGhost} --focused`),
      );

      then(
        'it writes each artifact file (a render proof lives in display case12 and case37)',
        () => {
          expect(result.exitCode).toBe(0);
          expect(result.stdout).toContain('✓ snapshot.png');
          // .note = the playbook left the tab on about:blank, whose opaque origin holds no storage
          expect(result.stdout).toContain('✓ snapshot.storage.json');
          expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
        },
      );
    });

    when('[t4] browser.session set saves the ghost state', () => {
      const result = useThen('session set succeeds', () =>
        skillFull(
          `browser.session set --session ${sessionGhost} --from @storage`,
        ),
      );

      then(
        "the file holds the seeded cookie, and none but google's own beside it",
        () => {
          expect(result.exitCode).toBe(0);
          const content = JSON.parse(readFileSync(sessionGhostState, 'utf-8'));
          expect(
            asOutputWithCookieCountBesideGoogle({
              output: result.stdout,
              cookies: content.cookies,
            }),
          ).toContain('cookies: 1\n');
          expect(
            asCookieKeysBesideGoogle({ cookies: content.cookies }),
          ).toEqual([['seed', 'example.com']]);
          expect(
            asOutputWithCookieCountBesideGoogle({
              output: asStableSnapshot(result.stdout),
              cookies: content.cookies,
            }),
          ).toMatchSnapshot();
        },
      );
    });

    when('[t5] browser.stop terminates the ghost', () => {
      const result = useThen('stop succeeds', () =>
        skillFull(`browser.stop --session ${sessionGhost}`),
      );

      then('it stops the browser and the Xvfb the start made', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('browser: stopped');
        expect(result.stdout).toMatch(/xvfb: stopped \(:\d+\)/);
        expect(existsSync(getWsEndpointFile(sessionGhost))).toBe(false);
        expect(
          asStableSnapshot(result.stdout).replace(/\(:\d+\)/g, '(:N)'),
        ).toMatchSnapshot();
      });
    });
  });
});
