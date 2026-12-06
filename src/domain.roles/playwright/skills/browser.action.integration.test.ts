import { genTempDir, given, then, useBeforeAll, useThen, when } from 'test-fns';

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  asStableSnapshot,
  asTabIndexByUrl,
  asTabOrderStable,
  CACHE_ROOT,
  getWsEndpointFile,
  rhx,
  SKILLS_DIR,
  skillAt,
  skillFull,
  skillNoThrow,
  stopBrowser,
} from './.test/infra/browser';

/**
 * .what = integration tests for browser.action skill
 *
 * .why = verify playbook execution works correctly
 */
describe('browser.action', () => {
  const session = 'test-action';
  const playDir = `${CACHE_ROOT}/test-playbooks`;

  // create test playbook
  const createPlaybook = (name: string, content: string): string => {
    if (!existsSync(playDir)) mkdirSync(playDir, { recursive: true });
    const path = `${playDir}/${name}.play.ts`;
    writeFileSync(path, content);
    return path;
  };

  beforeAll(() => {
    stopBrowser(session);
    rhx(`rhx browser.start --session ${session} --mode HEADLESS`);
  });

  afterAll(() => {
    stopBrowser(session);
  });

  given('[case1] valid playbook', () => {
    const playbook = createPlaybook(
      'goto-example',
      `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  await input.page.goto('about:blank');
  return { status: 'ok' };
};
`,
    );

    when('[t0] browser.action is called with --play', () => {
      const result = useThen('playbook executes', () =>
        skillFull(`browser.action --session ${session} --play ${playbook}`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains turtle vibe', () => {
        expect(result.stdout).toContain('🦎');
      });

      then('output contains playbook header', () => {
        expect(result.stdout).toContain('run playbook');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });
  });

  given('[case2] playbook not found', () => {
    when('[t0] browser.action is called with nonexistent playbook', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.action --session ${session} --play ${playDir}/nonexistent.play.ts`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output indicates playbook not found', () => {
        expect(result.combined).toMatch(/not found|does not exist/i);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });
  });

  given('[case2b] a playbook that exports no action function', () => {
    const playbook = createPlaybook(
      'no-action-export',
      `
export const act = async () => ({ status: 'wrong name' });
`,
    );

    when('[t0] browser.action is called', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(`browser.action --session ${session} --play ${playbook}`),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output names the absent action export', () => {
        expect(result.combined).toContain(
          'playbook must export an action function',
        );
      });

      then('output lists the exports it found and the shape to export', () => {
        expect(result.combined).toContain('act');
        expect(result.combined).toContain('export const action');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });
  });

  given('[case3] tab selection via --tab', () => {
    const playbook = createPlaybook(
      'simple-action',
      `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  return { title: await input.page.title() };
};
`,
    );

    when('[t0] browser.action called with --tab 0', () => {
      const result = useThen('uses specified tab', () =>
        skillFull(
          `browser.action --session ${session} --play ${playbook} --tab 0`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows tab index', () => {
        expect(result.stdout).toContain('tab: 0');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });
  });

  given('[case4] playbook with error', () => {
    const playbook = createPlaybook(
      'error-playbook',
      `
import type { Page, Browser } from 'playwright';
import { UnexpectedCodePathError } from 'helpful-errors';

export const action = async (input: { page: Page; browser: Browser }) => {
  throw new UnexpectedCodePathError('intentional test error', { hint: 'test playbook designed to fail' });
};
`,
    );

    when('[t0] browser.action is called', () => {
      const result = useThen('returns error', () =>
        skillNoThrow(`browser.action --session ${session} --play ${playbook}`),
      );

      then('exit code is 1 (malfunction)', () => {
        expect(result.exitCode).toBe(1);
      });

      then('output contains error message', () => {
        expect(result.combined).toContain('intentional test error');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });
  });

  given(
    '[case4b] a playbook whose action throws a plain error at run time',
    () => {
      const playbook = createPlaybook(
        'selector-miss-playbook',
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  await input.page.click('#no-such-surfboard', { timeout: 200 });
};
`,
      );

      when('[t0] browser.action is called', () => {
        const result = useThen('returns constraint error', () =>
          skillNoThrow(
            `browser.action --session ${session} --play ${playbook}`,
          ),
        );

        then('exit code is 2 (the playbook is the caller to fix)', () => {
          expect(result.exitCode).toBe(2);
        });

        then(
          'output blames the playbook, names the cause and the retry',
          () => {
            expect(result.combined).toContain('playbook threw at run time');
            expect(result.combined).toContain('TimeoutError');
            expect(result.combined).toContain(
              `selector-miss-playbook.play.ts --session ${session}`,
            );
            expect(result.combined).toContain(
              'fix it, then retry:\n     rhx browser.action --play /',
            );
            expect(result.combined).not.toContain('this should not happen');
          },
        );

        then('output names the selector the playbook waited on', () => {
          expect(result.combined).toContain('#no-such-surfboard');
        });

        then('the stack names the playbook frame, never the wrapper', () => {
          expect(result.combined).toMatch(
            /stack:[\s\S]*at [^\n]*selector-miss-playbook\.play\.ts:\d+/,
          );
          expect(result.combined).not.toContain('at asPlaybookRunError');
        });

        then('output matches snapshot', () => {
          expect(asStableSnapshot(result.combined)).toMatchSnapshot();
        });
      });
    },
  );

  given('[case5] --play argument absent', () => {
    when('[t0] browser.action is called without --play', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(`browser.action --session ${session}`),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output indicates --play required', () => {
        expect(result.combined).toMatch(/--play.*required/i);
      });

      then('output shows usage hint', () => {
        expect(result.combined).toMatch(/├─ usage/);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });
  });

  given('[case6] without browser', () => {
    const noSession = 'action-no-browser';
    const playbook = createPlaybook(
      'no-browser-playbook',
      `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  return { status: 'ok' };
};
`,
    );

    when('[t0] browser.action is called without active browser', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.action --session ${noSession} --play ${playbook}`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output indicates no browser found', () => {
        expect(result.combined).toMatch(/no browser found/i);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });
  });

  given('[case8] a relative --play path', () => {
    createPlaybook(
      'relative-path',
      `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  return { status: 'relative ok' };
};
`,
    );

    when('[t0] --play starts with ./ from the repo root', () => {
      const result = useThen('playbook executes', () =>
        skillNoThrow(
          `browser.action --session ${session} --play ./${playDir}/relative-path.play.ts`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('relative ok');
      });
    });

    when('[t1] --play is a bare filename from the playbook dir', () => {
      const result = useThen('playbook executes', () =>
        skillAt({
          cmd: `browser.action --session ${session} --play relative-path.play.ts`,
          cwd: join(process.cwd(), playDir),
          env: {},
        }),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('relative ok');
      });
    });

    when('[t2] --play is an absolute path', () => {
      const playbookAbsolute = join(
        process.cwd(),
        playDir,
        'relative-path.play.ts',
      );
      const result = useThen('playbook executes', () =>
        skillNoThrow(
          `browser.action --session ${session} --play ${playbookAbsolute}`,
        ),
      );

      then('exit code is 0, and the file line names the path as given', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('relative ok');
        expect(result.stdout).toContain(`file: ${playbookAbsolute}`);
      });
    });
  });

  given('[case9] a playbook that cannot be loaded', () => {
    const playbook = createPlaybook(
      'syntax-defect',
      `
export const action = async (input: { page: any }) => {
  return { status: 'ok' ;
};
`,
    );

    when('[t0] browser.action is called', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(`browser.action --session ${session} --play ${playbook}`),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output blames the playbook and gives a retry command', () => {
        expect(result.stderr).toContain(
          '✋ ConstraintError: playbook could not be loaded',
        );
        expect(result.stderr).toContain('the defect is in the playbook file');
        expect(result.stderr).toContain(`--session ${session}`);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });

    when('[t1] browser.action is called with the absolute path', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.action --session ${session} --play ${join(process.cwd(), playbook)}`,
        ),
      );

      then('it blames the playbook, the same as the relative form', () => {
        expect(result.stderr).toContain(
          '✋ ConstraintError: playbook could not be loaded',
        );
        expect(result.stderr).toContain('the defect is in the playbook file');
      });

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });
    });
  });

  given('[case10] a playbook outside any repo that has playwright', () => {
    const scene = useBeforeAll(async () => {
      const dir = genTempDir({ slug: 'bhrowser-foreign-playbooks' });
      const valueImport = join(dir, 'value-import.play.ts');
      writeFileSync(
        valueImport,
        `
import { chromium } from 'playwright';

export const action = async () => ({ name: chromium.name() });
`,
      );
      const typeImport = join(dir, 'type-import.play.ts');
      writeFileSync(
        typeImport,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  return { status: 'type import ok' };
};
`,
      );
      return { dir, valueImport, typeImport };
    });

    when('[t0] the playbook value-imports playwright', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.action --session ${session} --play ${scene.valueImport}`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output prescribes import type, never a consumer dep', () => {
        expect(result.stderr).toContain('playbook could not be loaded');
        expect(result.stderr).toContain(
          "import type { Page, Browser } from 'playwright'",
        );
      });

      then('output matches snapshot', () => {
        expect(
          asStableSnapshot(result.stderr.split(scene.dir).join('$PLAY_DIR')),
        ).toMatchSnapshot();
      });
    });

    when('[t1] the playbook only type-imports playwright', () => {
      const result = useThen('playbook executes', () =>
        skillNoThrow(
          `browser.action --session ${session} --play ${scene.typeImport}`,
        ),
      );

      then('it runs with no consumer playwright at all', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('type import ok');
      });
    });
  });

  given('[case11] two tabs open', () => {
    // .note = an own session, so the extra tab never reaches the cases that share `session`
    const multiSession = 'test-action-multi';
    const waveUrl = 'data:text/html,surf-wave-report';

    // tab order varies per run, so each snapshot holds the tabs, never their order
    const asTabIndexRedacted = (input: { output: string }) =>
      asTabOrderStable(asStableSnapshot(input.output));

    const scene = useBeforeAll(async () => {
      stopBrowser(multiSession);
      rhx(`rhx browser.start --session ${multiSession} --mode HEADLESS`);

      // a lone tab needs no proof, so the opener runs bare
      const opener = createPlaybook(
        'open-wave-tab',
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const page = await input.browser.contexts()[0]!.newPage();
  await page.goto('${waveUrl}');
  return { opened: 1 };
};
`,
      );
      skillFull(`browser.action --session ${multiSession} --play ${opener}`);

      const reader = createPlaybook(
        'read-tab-url',
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  return { url: input.page.url() };
};
`,
      );

      // learn where the wave tab sits; pages() order is not open order
      const waveTab = asTabIndexByUrl({
        describe: skillFull(`browser.describe --session ${multiSession}`)
          .stdout,
        url: waveUrl,
      });
      return { reader, waveTab, otherTab: waveTab === 0 ? 1 : 0 };
    });

    afterAll(() => {
      stopBrowser(multiSession);
    });

    when('[t0] the playbook names no --url', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.action --session ${multiSession} --play ${scene.reader}`,
        ),
      );

      then('exit code is 2 (constraint), and no playbook runs', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stdout).not.toContain('run playbook');
      });

      then('the error lists each tab with a copy-paste retry', () => {
        expect(result.stderr).toContain(
          '✋ ConstraintError: --url required — 2 tabs open',
        );
        expect(result.stderr).toContain(
          `rhx browser.action --play ${scene.reader} --tab ${scene.waveTab} --url '${waveUrl}' --session ${multiSession}`,
        );
      });

      then('output matches snapshot', () => {
        expect(asTabIndexRedacted({ output: result.stderr })).toMatchSnapshot();
      });
    });

    when('[t1] the retry names the tab and its url', () => {
      const result = useThen('the playbook runs', () =>
        skillNoThrow(
          `browser.action --session ${multiSession} --play ${scene.reader} --tab ${scene.waveTab} --url 'surf-wave-report'`,
        ),
      );

      then('exit code is 0, and the playbook drove the named tab', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('surf-wave-report');
      });
    });

    when(
      '[t3] the tab moved between the proof and the act (a stale pin)',
      () => {
        const result = useThen('returns constraint error', () => {
          // the act-time module, handed the wave tab's index with another tab's url: the
          // state a popup that reorders the list between the shell proof and the act leaves
          const endpoint = readFileSync(
            getWsEndpointFile(multiSession),
            'utf-8',
          ).trim();
          return spawnSync(
            'npx',
            [
              'tsx',
              join(SKILLS_DIR, 'browser.action.ts'),
              '--wsEndpoint',
              endpoint,
              '--tabIndex',
              String(scene.waveTab),
              '--expectUrl',
              'data:text/html,surf-tab-that-moved',
              '--playbook',
              join(process.cwd(), scene.reader),
              '--session',
              multiSession,
            ],
            { encoding: 'utf8' },
          );
        });

        then('exit code is 2, and the playbook never runs', () => {
          expect(result.status).toBe(2);
          expect(result.stderr).toContain(
            'tab moved since its --url was verified',
          );
          expect(result.stdout).not.toContain('url before');
        });

        then('output matches snapshot', () => {
          expect(
            asTabIndexRedacted({ output: result.stderr }),
          ).toMatchSnapshot();
        });
      },
    );

    when('[t2] --url names a fragment another tab holds', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.action --session ${multiSession} --play ${scene.reader} --tab ${scene.otherTab} --url 'surf-wave-report'`,
        ),
      );

      then('exit code is 2 (constraint), and no playbook runs', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain('tab url does not contain --url');
        expect(result.stdout).not.toContain('run playbook');
      });

      then('output matches snapshot', () => {
        expect(asTabIndexRedacted({ output: result.stderr })).toMatchSnapshot();
      });
    });

    // the six capture modules hold the same act-time check as the playbook module: a capture
    // handed a pin the tab no longer holds files no evidence under the wrong label
    const CAPTURE_MODULES = [
      { module: 'browser.snapshot.meta.ts', file: 'snapshot.meta.json' },
      { module: 'browser.snapshot.html.ts', file: 'snapshot.html' },
      { module: 'browser.snapshot.screen.ts', file: 'snapshot.png' },
      { module: 'browser.snapshot.console.ts', file: 'snapshot.console.json' },
      { module: 'browser.snapshot.network.ts', file: 'snapshot.network.json' },
      { module: 'browser.snapshot.storage.ts', file: 'snapshot.storage.json' },
    ];
    CAPTURE_MODULES.map((capture) =>
      when(`[t5] ${capture.module} gets a stale pin`, () => {
        const outputFile = join(
          genTempDir({ slug: 'bhrowser-stale-capture' }),
          capture.file,
        );
        const result = useThen('returns constraint error', () => {
          const endpoint = readFileSync(
            getWsEndpointFile(multiSession),
            'utf-8',
          ).trim();
          return spawnSync(
            'npx',
            [
              'tsx',
              join(SKILLS_DIR, capture.module),
              '--wsEndpoint',
              endpoint,
              '--tabIndex',
              String(scene.waveTab),
              '--expectUrl',
              'data:text/html,surf-tab-that-moved',
              '--session',
              multiSession,
              '--outputFile',
              outputFile,
              '--standalone',
            ],
            { encoding: 'utf8' },
          );
        });

        then('exit code is 2, and no capture is written', () => {
          expect(result.status).toBe(2);
          expect(result.stderr).toContain(
            '✋ ConstraintError: tab moved since its --url was verified',
          );
          expect(existsSync(outputFile)).toBe(false);
        });

        then('output matches snapshot', () => {
          expect(
            asTabIndexRedacted({ output: result.stderr }),
          ).toMatchSnapshot();
        });
      }),
    );

    when('[t4] --tab is not a whole number', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.action --session ${multiSession} --play ${scene.reader} --tab 1.5 --url 'surf-wave-report'`,
        ),
      );

      then('exit code is 2, the rule named, never a bash error', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: --tab must be a whole number',
        );
        expect(result.stderr).not.toContain('syntax error');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case7] --help', () => {
    when('[t0] browser.action is called with --help', () => {
      const result = useThen('shows help', () =>
        skillNoThrow('browser.action --help'),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows usage', () => {
        expect(result.combined).toMatch(/usage:/i);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });
  });
});
