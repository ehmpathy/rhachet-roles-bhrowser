import { given, then, when } from 'test-fns';

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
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

  given('[case5] a tab on about:blank (an opaque origin)', () => {
    const session = 'snapshot-storage-case5';
    const playbookPath = path.join(
      CACHE_ROOT,
      'test-playbooks',
      'goto-blank.play.ts',
    );

    beforeAll(() => {
      stopBrowser(session);
      mkdirSync(path.dirname(playbookPath), { recursive: true });
      writeFileSync(
        playbookPath,
        `
import type { Page } from 'playwright';
export const action = async (input: { page: Page }) => {
  await input.page.goto('about:blank');
  return { url: input.page.url() };
};
`.trim(),
      );
      skillFull(`browser.start --mode HEADLESS --session ${session}`);
      skillFull(`browser.action --session ${session} --play ${playbookPath}`);
    });

    afterAll(() => {
      stopBrowser(session);
    });

    when('[t0] skill is invoked on that tab', () => {
      then(
        'it exits 0 and writes empty stores, since an opaque origin holds none',
        () => {
          // .note = a read of localStorage on an opaque origin throws SecurityError; the skill reads it as empty
          const result = skillNoThrow(
            `browser.snapshot storage --tab 0 --url 'about:blank' --session ${session}`,
          );
          expect(result.exitCode).toBe(0);
          expect(result.stderr).toEqual('');
          expect(asStableSnapshot(result.stdout)).toMatchSnapshot('stdout');
          // .decode = the last tree line names the written file
          const outputFile = result.stdout.match(
            /└─ (\S+snapshot\.storage\.json)/,
          )?.[1];
          expect(outputFile).toBeDefined();
          expect(JSON.parse(readFileSync(outputFile!, 'utf-8'))).toEqual({
            localStorage: {},
            sessionStorage: {},
          });
        },
      );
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
