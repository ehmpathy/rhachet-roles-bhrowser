import { given, then, when } from 'test-fns';

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  asStableSnapshot,
  CACHE_ROOT,
  skillFull,
  skillNoThrow,
  stopBrowser,
} from './.test/infra/browser';

describe('browser.snapshot.storage', () => {
  given('[case1] with active browser', () => {
    const session = 'snapshot-storage-case1';

    beforeAll(() => {
      stopBrowser(session);
      skillFull(`browser.start --mode HEADLESS --session ${session}`);
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when('[t0] skill is invoked', () => {
      then(
        'it captures storage (localStorage, sessionStorage, cookies)',
        () => {
          const result = skillFull(
            `browser.snapshot storage --tab 0 --url 'chrome://new-tab-page/' --session ${session}`,
          );

          expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot('stderr');

          expect(result.stdout).toContain('snapshot.storage.json');
        },
      );
    });

    when('[t1] --output names a dir that does not exist', () => {
      then(
        'the module constraint keeps exit 2, never recast as a 💥 malfunction',
        () => {
          const result = skillNoThrow(
            `browser.snapshot storage --tab 0 --url 'chrome://new-tab-page/' --session ${session} --output .temp/snapshot-storage-absent-dir`,
          );

          expect(result.exitCode).toBe(2);
          expect(result.stderr).toContain('failed to write storage snapshot');
          expect(result.stderr).not.toContain(
            'MalfunctionError: command failed',
          );
        },
      );
    });
  });

  given('[case1b] a tab whose origin has no storage (a data: page)', () => {
    const session = 'snapshot-storage-case1b';
    const playDir = `${CACHE_ROOT}/plays/snapshot-storage`;

    beforeAll(() => {
      stopBrowser(session);
      skillFull(`browser.start --mode HEADLESS --session ${session}`);
      mkdirSync(playDir, { recursive: true });
      writeFileSync(
        `${playDir}/open-data-tab.play.ts`,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  await input.page.goto('data:text/html,surf-storage-none');
  return { opened: 1 };
};
`,
      );
      skillFull(
        `browser.action --session ${session} --play ${playDir}/open-data-tab.play.ts`,
      );
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when('[t0] skill is invoked', () => {
      then('it succeeds, never a 💥 malfunction', () => {
        const output = `${playDir}/out`;
        mkdirSync(output, { recursive: true });
        const result = skillNoThrow(
          `browser.snapshot storage --tab 0 --url 'surf-storage-none' --session ${session} --output ${output}`,
        );

        expect(result.exitCode).toBe(0);
        expect(result.stderr).not.toContain('MalfunctionError');

        // the snapshot records that the origin has no storage, and why
        const storage = JSON.parse(
          readFileSync(`${output}/snapshot.storage.json`, 'utf-8'),
        );
        expect(storage.localStorage).toBeNull();
        expect(storage.sessionStorage).toBeNull();
        expect(storage.unavailable).toContain('data:');
      });
    });
  });

  given('[case2] without --tab', () => {
    when('[t0] skill is invoked without --tab', () => {
      then('it fails with usage message', () => {
        const result = skillNoThrow('browser.snapshot storage');

        expect(result.exitCode).toBeGreaterThan(0);
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot('stderr');
        expect(result.stderr).toContain(
          '--focused OR (--tab + --url) required',
        );
      });
    });
  });

  given('[case3] without browser', () => {
    const noSession = 'snapshot-storage-no-browser';

    when('[t0] skill is invoked without active browser', () => {
      then('it fails with no browser found', () => {
        const result = skillNoThrow(
          `browser.snapshot storage --session ${noSession} --focused`,
        );

        expect(result.exitCode).toBe(2);
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot('stderr');
        expect(result.combined).toMatch(/no browser found/i);
      });
    });
  });

  given('[case4] --help', () => {
    when('[t0] skill is invoked with --help', () => {
      then('shows help', () => {
        const result = skillNoThrow('browser.snapshot.storage --help');

        expect(result.exitCode).toBe(0);
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot('stderr');
        expect(result.combined).toMatch(/usage:/i);
      });
    });
  });
});
