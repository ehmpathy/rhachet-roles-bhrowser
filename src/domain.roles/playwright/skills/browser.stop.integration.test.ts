import * as fs from 'fs';
import { ConstraintError } from 'helpful-errors';
import * as path from 'path';
import { given, then, useBeforeAll, when } from 'test-fns';

import {
  asStableSnapshot,
  getWsEndpointFile,
  rhxNoThrow,
  skillFull,
  skillNoThrow,
  stopBrowser,
} from './.test/infra/browser';
import { genPathWithout, getSessionDir } from './.test/infra/display';

describe('browser.stop', () => {
  given('[case1] with active browser', () => {
    const session = 'stop-case1';
    const wsEndpointFile = getWsEndpointFile(session);

    beforeAll(() => {
      stopBrowser(session);
      skillFull(`browser.start --mode HEADLESS --session ${session}`);
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when('[t0] skill is invoked', () => {
      then('it stops browser and removes state file', () => {
        const result = skillFull(`browser.stop --session ${session}`);

        expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot('stderr');

        expect(result.stdout).toContain('🦎 suns down');
        expect(result.stdout).toContain('📽️ browser.stop');
        expect(result.stdout).toContain('browser: stopped');
        expect(fs.existsSync(wsEndpointFile)).toBe(false);
      });
    });
  });

  given('[case2] without browser (idempotent)', () => {
    const session = 'stop-case2';

    beforeAll(() => {
      stopBrowser(session);
    });

    when('[t0] skill is invoked without browser active', () => {
      then('it succeeds with no-op message', () => {
        const result = skillFull(`browser.stop --session ${session}`);

        expect(asStableSnapshot(result.stdout)).toMatchSnapshot('no-op stdout');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot('no-op stderr');

        expect(result.stdout).toContain('🦎 suns down');
        expect(result.stdout).toContain('no browser');
      });
    });
  });

  given('[case4] the browser outlives its kill', () => {
    const session = 'stop-case4';
    const wsEndpointFile = getWsEndpointFile(session);
    const recordFile = `${getSessionDir(session)}/display.json`;

    // .note = a PATH whose fuser ignores -k, so the real browser survives the stop's kill
    // .note = the port kill serves a start with no record (a prior version), so [t0] sets the record aside
    const pathWithInertKill = useBeforeAll(async () => {
      const dir = genPathWithout({ absent: ['fuser'] });
      const fuserReal = rhxNoThrow('command -v fuser').stdout.trim();
      if (!fuserReal)
        throw new ConstraintError('fuser is required for this test', {
          hint: 'install it via: sudo apt-get install psmisc',
        });
      fs.writeFileSync(
        path.join(dir, 'fuser'),
        [
          '#!/usr/bin/env bash',
          'if [[ "$1" == "-k" ]]; then exit 0; fi',
          `exec ${fuserReal} "$@"`,
          '',
        ].join('\n'),
        { mode: 0o755 },
      );
      return { dir };
    });

    beforeAll(() => {
      stopBrowser(session);
      skillFull(`browser.start --mode HEADLESS --session ${session}`);
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when('[t0] skill is invoked', () => {
      then(
        'it exits 1 before any success line, and keeps the state for a rerun',
        () => {
          const record = fs.readFileSync(recordFile, 'utf-8');
          fs.rmSync(recordFile);
          const result = skillNoThrow(`browser.stop --session ${session}`, {
            PATH: pathWithInertKill.dir,
          });
          // put the record back, so the rerun below kills by its pid
          fs.writeFileSync(recordFile, record);
          expect(result.exitCode).toBe(1);
          expect(result.stderr).toContain(
            'MalfunctionError: the browser survived its stop',
          );
          expect(result.stdout).toEqual('');
          expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot('stderr');
          expect(fs.existsSync(wsEndpointFile)).toBe(true);
        },
      );
    });

    when('[t1] skill is rerun with a kill that works', () => {
      then('it stops the browser, as the hint says', () => {
        const result = skillFull(`browser.stop --session ${session}`);
        expect(result.stdout).toContain('browser: stopped');
        expect(fs.existsSync(wsEndpointFile)).toBe(false);
      });
    });
  });

  given('[case3] --help', () => {
    when('[t0] browser.stop is called with --help', () => {
      then('shows help', () => {
        const result = skillNoThrow('browser.stop --help');

        expect(result.exitCode).toBe(0);
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot('stderr');
        expect(result.combined).toMatch(/usage:/i);
      });
    });
  });
});
