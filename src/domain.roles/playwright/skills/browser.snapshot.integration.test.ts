import { given, then, useBeforeAll, useThen, when } from 'test-fns';

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import {
  asStableSnapshot,
  asTabIndexByUrl,
  asTabOrderStable,
  CACHE_ROOT,
  rhx,
  skillFull,
  skillNoThrow,
  stopBrowser,
} from './.test/infra/browser';

/**
 * .what = integration tests for browser.snapshot skills
 *
 * .why = verify snapshot dispatcher and all 6 sub-skills work correctly
 */
describe('browser.snapshot', () => {
  const session = 'test-snapshot';

  // start browser once for all tests
  beforeAll(() => {
    stopBrowser(session);
    rhx(`rhx browser.start --session ${session} --mode HEADLESS`);
  });

  afterAll(() => {
    stopBrowser(session);
  });

  given('[case1] browser with default tab', () => {
    when('[t0] browser.snapshot is called with --focused', () => {
      const result = useThen('snapshot dispatcher runs all sub-skills', () =>
        skillFull(`browser.snapshot --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains turtle vibe', () => {
        expect(result.stdout).toContain('🦎');
      });

      then('output contains browser.snapshot header', () => {
        expect(result.stdout).toContain('browser.snapshot');
      });

      then('output lists all 6 sub-skills', () => {
        const subSkills = [
          'snapshot.meta.json',
          'snapshot.png',
          'snapshot.html',
          'snapshot.storage.json',
          'snapshot.console.json',
          'snapshot.network.json',
        ];
        for (const sub of subSkills) {
          expect(result.stdout).toContain(sub);
        }
      });

      then('snapshot files are created', () => {
        const snapshotDir = readdirSync(`${CACHE_ROOT}/browser.${session}`);
        const snapshotDirs = snapshotDir.filter((f) =>
          f.startsWith('snapshot.'),
        );
        expect(snapshotDirs.length).toBeGreaterThan(0);

        // find most recent snapshot dir (guard ensures at least one exists)
        const sortedDirs = snapshotDirs.sort();
        const latestDir = sortedDirs[sortedDirs.length - 1];
        const files = readdirSync(
          `${CACHE_ROOT}/browser.${session}/${latestDir}`,
        );
        expect(files).toContain('snapshot.meta.json');
        expect(files).toContain('snapshot.png');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t1] browser.snapshot is called with a valid --await', () => {
      const result = useThen(
        'the composite forwards --await to its children',
        () =>
          skillNoThrow(
            `browser.snapshot --session ${session} --focused --await load`,
          ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('every child capture still lands', () => {
        const subSkills = [
          'snapshot.meta.json',
          'snapshot.png',
          'snapshot.html',
          'snapshot.storage.json',
          'snapshot.console.json',
          'snapshot.network.json',
        ];
        for (const sub of subSkills) {
          expect(result.stdout).toContain(sub);
        }
      });

      then('no child refuses the forwarded flag', () => {
        expect(result.stderr).not.toContain('ConstraintError');
        expect(result.stderr).not.toContain('MalfunctionError');
      });
    });
  });

  given('[case2] individual snapshot sub-skills', () => {
    when('[t0] browser.snapshot meta is called', () => {
      const result = useThen('meta snapshot succeeds', () =>
        skillFull(`browser.snapshot meta --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains snapshot.meta', () => {
        expect(result.stdout).toContain('snapshot.meta');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t1] browser.snapshot screen is called', () => {
      const result = useThen('screen snapshot succeeds', () =>
        skillFull(`browser.snapshot screen --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains snapshot.png', () => {
        expect(result.stdout).toContain('snapshot.png');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t2] browser.snapshot html is called', () => {
      const result = useThen('html snapshot succeeds', () =>
        skillFull(`browser.snapshot html --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains snapshot.html', () => {
        expect(result.stdout).toContain('snapshot.html');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t3] browser.snapshot storage is called', () => {
      const result = useThen('storage snapshot succeeds', () =>
        skillFull(`browser.snapshot storage --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains snapshot.storage', () => {
        expect(result.stdout).toContain('snapshot.storage');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t4] browser.snapshot console is called', () => {
      const result = useThen('console snapshot succeeds', () =>
        skillFull(`browser.snapshot console --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains snapshot.console', () => {
        expect(result.stdout).toContain('snapshot.console');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });

    when('[t5] browser.snapshot network is called', () => {
      const result = useThen('network snapshot succeeds', () =>
        skillFull(`browser.snapshot network --session ${session} --focused`),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output contains snapshot.network', () => {
        expect(result.stdout).toContain('snapshot.network');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });
  });

  given('[case3] snapshot with --tab and --url pit-of-success', () => {
    when('[t0] snapshot called with --tab but no --url', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(`browser.snapshot --session ${session} --tab -1`),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output indicates --url required', () => {
        expect(result.combined).toMatch(/--url.*required|url.*verification/i);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });

    when('[t1] snapshot called with neither --focused nor --tab', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(`browser.snapshot --session ${session}`),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output indicates tab selection required', () => {
        expect(result.combined).toMatch(/--focused|--tab/i);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });

    when('[t2] snapshot called with --tab and valid --url', () => {
      const result = useThen('succeeds with tab+url', () =>
        skillFull(
          `browser.snapshot meta --session ${session} --tab 0 --url 'chrome://new-tab-page/'`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });

    when('[t3] snapshot called with --tab and mismatched --url', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab 0 --url 'nonexistent.com'`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output indicates url mismatch', () => {
        expect(result.combined).toContain('tab url does not contain --url');
        expect(result.combined).toContain('candidates: none');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });

    when('[t4] --url omits the end slash the tab url carries', () => {
      // .note = the exact repro of seed #5: --url 'x' on a tab whose url is 'x/'
      const result = useThen('succeeds', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab 0 --url 'chrome://new-tab-page'`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });
  });

  given('[case3b] --url is a contains match, failfast with candidates', () => {
    const playDir = `${CACHE_ROOT}/test-playbooks`;
    const playbook = `${playDir}/open-surf-tabs.play.ts`;

    // tab order varies per run, so each snapshot holds the tabs, never their order
    const asTabIndexRedacted = (input: { output: string }) =>
      asTabOrderStable(input.output);

    const scene = useBeforeAll(async () => {
      // open two tabs whose urls share a fragment, so one fragment is ambiguous
      mkdirSync(playDir, { recursive: true });
      writeFileSync(
        playbook,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const context = input.browser.contexts()[0]!;
  const alpha = await context.newPage();
  await alpha.goto('data:text/html,surf-lessons-alpha');
  const beta = await context.newPage();
  await beta.goto('data:text/html,surf-lessons-beta');
  return { opened: 2 };
};
`,
      );
      skillFull(`browser.action --session ${session} --play ${playbook}`);

      // learn which index each surf tab holds
      const describe = skillFull(
        `browser.describe --session ${session}`,
      ).stdout;
      return {
        alphaTab: asTabIndexByUrl({
          describe,
          url: 'data:text/html,surf-lessons-alpha',
        }),
        betaTab: asTabIndexByUrl({
          describe,
          url: 'data:text/html,surf-lessons-beta',
        }),
      };
    });

    afterAll(() => {
      // close the surf tabs, so later cases see the browser as they found it
      const closer = `${playDir}/close-surf-tabs.play.ts`;
      writeFileSync(
        closer,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const pages = input.browser.contexts()[0]!.pages();
  const surfPages = pages.filter((page) => page.url().includes('surf-lessons'));
  await Promise.all(surfPages.map((page) => page.close()));
  return { closed: surfPages.length };
};
`,
      );
      skillFull(
        `browser.action --session ${session} --play ${closer} --tab ${scene.alphaTab} --url 'surf-lessons-alpha'`,
      );
    });

    when('[t0] --url is a fragment the tab url contains', () => {
      const result = useThen('succeeds', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab ${scene.alphaTab} --url 'surf-lessons-alpha'`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });

    when('[t1] --url is the full url, scheme and all', () => {
      const result = useThen('succeeds', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab ${scene.alphaTab} --url 'data:text/html,surf-lessons-alpha'`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });
    });

    when('[t2] --url names a fragment another tab holds', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab ${scene.betaTab} --url 'surf-lessons-alpha'`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output lists the candidate and the corrected command', () => {
        expect(result.stderr).toContain('tab url does not contain --url');
        expect(result.stderr).toContain('surf-lessons-alpha');
        expect(result.stderr).toContain(`--tab ${scene.alphaTab}`);
      });

      then('output matches snapshot', () => {
        expect(
          asTabIndexRedacted({ output: asStableSnapshot(result.stderr) }),
        ).toMatchSnapshot();
      });
    });

    when('[t3] --url is a fragment that two tabs contain', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab ${scene.alphaTab} --url 'surf-lessons'`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output names the ambiguity and both candidates', () => {
        expect(result.stderr).toContain(
          '--url is ambiguous — 2 tabs contain it',
        );
        expect(result.stderr).toContain('surf-lessons-alpha');
        expect(result.stderr).toContain('surf-lessons-beta');
      });

      then('output matches snapshot', () => {
        expect(
          asTabIndexRedacted({ output: asStableSnapshot(result.stderr) }),
        ).toMatchSnapshot();
      });
    });

    when(
      '[t4] the tab holds neither surf url, and two tabs hold the fragment',
      () => {
        const result = useThen('returns constraint error', () => {
          // the tab the browser opened with, neither surf tab
          const otherTab = [0, 1, 2].find(
            (index) => index !== scene.alphaTab && index !== scene.betaTab,
          );
          return skillNoThrow(
            `browser.snapshot meta --session ${session} --tab ${otherTab} --url 'surf-lessons'`,
          );
        });

        then('exit code is 2 (constraint)', () => {
          expect(result.exitCode).toBe(2);
        });

        then(
          'output prints one copy-paste retry per candidate, by full url',
          () => {
            expect(result.stderr).toContain('tab url does not contain --url');
            expect(result.stderr).toContain(
              `--tab ${scene.alphaTab} --url 'data:text/html,surf-lessons-alpha'`,
            );
            expect(result.stderr).toContain(
              `--tab ${scene.betaTab} --url 'data:text/html,surf-lessons-beta'`,
            );
          },
        );

        then('output matches snapshot', () => {
          expect(
            asTabIndexRedacted({ output: asStableSnapshot(result.stderr) }),
          ).toMatchSnapshot();
        });
      },
    );
  });

  given(
    '[case3c] --url where one tab url holds another, and two tabs share a url',
    () => {
      const playDir = `${CACHE_ROOT}/test-playbooks`;
      const playbook = `${playDir}/open-spot-tabs.play.ts`;

      /**
       * .what = count the snapshot dirs this session holds
       * .why = a refused snapshot must leave the count unchanged
       */
      const asSnapshotDirCount = () =>
        readdirSync(`${CACHE_ROOT}/browser.${session}`).filter((name) =>
          name.startsWith('snapshot.'),
        ).length;

      const scene = useBeforeAll(async () => {
        // open a tab, a tab whose url holds it as a prefix, and two tabs on one url
        mkdirSync(playDir, { recursive: true });
        writeFileSync(
          playbook,
          `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const context = input.browser.contexts()[0]!;
  const urls = [
    'data:text/html,surf-spots',
    'data:text/html,surf-spots-north',
    'data:text/html,surf-spots-twin',
    'data:text/html,surf-spots-twin',
  ];
  for (const url of urls) {
    const page = await context.newPage();
    await page.goto(url);
  }
  return { opened: urls.length };
};
`,
        );
        skillFull(`browser.action --session ${session} --play ${playbook}`);

        // learn which index the prefix tab and a twin tab hold
        const describe = skillFull(
          `browser.describe --session ${session}`,
        ).stdout;
        return {
          spotsTab: asTabIndexByUrl({
            describe,
            url: 'data:text/html,surf-spots',
          }),
          twinTab: asTabIndexByUrl({
            describe,
            url: 'data:text/html,surf-spots-twin',
          }),
        };
      });

      afterAll(() => {
        // close the spot tabs, so later cases see the browser as they found it
        const closer = `${playDir}/close-spot-tabs.play.ts`;
        writeFileSync(
          closer,
          `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const pages = input.browser.contexts()[0]!.pages();
  const spotPages = pages.filter((page) => page.url().includes('surf-spots'));
  await Promise.all(spotPages.map((page) => page.close()));
  return { closed: spotPages.length };
};
`,
        );
        skillFull(
          `browser.action --session ${session} --play ${closer} --tab ${scene.spotsTab} --url 'data:text/html,surf-spots'`,
        );
      });

      when('[t0] --url is the full url of a tab another tab url holds', () => {
        const result = useThen('succeeds', () =>
          skillNoThrow(
            `browser.snapshot meta --session ${session} --tab ${scene.spotsTab} --url 'data:text/html,surf-spots'`,
          ),
        );

        then('exit code is 0 (the exact url wins)', () => {
          expect(result.exitCode).toBe(0);
        });
      });

      when('[t1] --url is a fragment only two same-url tabs hold', () => {
        const result = useThen('succeeds', () =>
          skillNoThrow(
            `browser.snapshot meta --session ${session} --tab ${scene.twinTab} --url 'surf-spots-twin'`,
          ),
        );

        then('exit code is 0 (both tabs hold the same page)', () => {
          expect(result.exitCode).toBe(0);
        });
      });

      when('[t2] --url is a fragment that rival tabs hold', () => {
        const attempt = useThen('returns constraint error', () => {
          const countBefore = asSnapshotDirCount();
          const result = skillNoThrow(
            `browser.snapshot meta --session ${session} --tab ${scene.spotsTab} --url 'surf-spots'`,
          );
          return { result, countBefore, countAfter: asSnapshotDirCount() };
        });

        then('exit code is 2 (constraint)', () => {
          expect(attempt.result.exitCode).toBe(2);
        });

        then('the hint retry names the full url of the selected tab', () => {
          expect(attempt.result.stderr).toContain('--url is ambiguous');
          expect(attempt.result.stderr).toContain(
            `--tab ${scene.spotsTab} --url 'data:text/html,surf-spots'`,
          );
        });

        then('no snapshot is written', () => {
          expect(attempt.countAfter).toEqual(attempt.countBefore);
        });
      });
    },
  );

  given('[case3d] a tab whose own url carries a shell quote', () => {
    const playDir = `${CACHE_ROOT}/test-playbooks`;
    const playbook = `${playDir}/open-trap-tabs.play.ts`;

    // a page can set any path or fragment (history.replaceState); this one tries to break out
    const trapUrl = `data:text/html,surf-trap-alpha#';echo$IFS$9INJECTED;'`;
    const peerUrl = 'data:text/html,surf-trap-beta';

    /**
     * .what = paste each printed retry hint into bash, under a stub rhx that echoes its args
     * .why = proves the hint parses as one command, with the url as one argument
     */
    const asPastedHintArgs = (input: { stderr: string }) =>
      input.stderr
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.startsWith('rhx browser.snapshot'))
        .map((line) => {
          const pasted = spawnSync(
            'bash',
            ['-c', `rhx() { printf '%s\\n' "$@"; }; ${line}`],
            { encoding: 'utf8' },
          );
          return pasted.stdout.split('\n').filter(Boolean);
        });

    const scene = useBeforeAll(async () => {
      // open the trap tab and a peer that shares its fragment
      mkdirSync(playDir, { recursive: true });
      writeFileSync(
        playbook,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const context = input.browser.contexts()[0]!;
  for (const url of ${JSON.stringify([trapUrl, peerUrl])}) {
    const page = await context.newPage();
    await page.goto(url);
  }
  return { opened: 2 };
};
`,
      );
      skillFull(`browser.action --session ${session} --play ${playbook}`);

      // learn which index the trap tab holds
      const describe = skillFull(
        `browser.describe --session ${session}`,
      ).stdout;
      return {
        trapTab: asTabIndexByUrl({ describe, url: trapUrl }),
        peerTab: asTabIndexByUrl({ describe, url: peerUrl }),
      };
    });

    afterAll(() => {
      // close the trap tabs, so later cases see the browser as they found it
      const closer = `${playDir}/close-trap-tabs.play.ts`;
      writeFileSync(
        closer,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const pages = input.browser.contexts()[0]!.pages();
  const trapPages = pages.filter((page) => page.url().includes('surf-trap'));
  await Promise.all(trapPages.map((page) => page.close()));
  return { closed: trapPages.length };
};
`,
      );
      skillFull(
        `browser.action --session ${session} --play ${closer} --tab ${scene.peerTab} --url '${peerUrl}'`,
      );
    });

    when('[t0] --url is ambiguous on the trap tab', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab ${scene.trapTab} --url 'surf-trap'`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('the pasted retry is one command, with the url as one arg', () => {
        const hints = asPastedHintArgs({ stderr: result.stderr });
        expect(hints).toHaveLength(1);
        expect(hints[0]).toContain(trapUrl);
        expect(hints[0]).not.toContain('INJECTED');
      });
    });

    when(
      '[t1] --url misses the selected tab, and both trap tabs hold it',
      () => {
        const result = useThen('returns constraint error', () => {
          // the tab the browser opened with, neither trap tab
          const otherTab = [0, 1, 2].find(
            (index) => index !== scene.trapTab && index !== scene.peerTab,
          );
          return skillNoThrow(
            `browser.snapshot meta --session ${session} --tab ${otherTab} --url 'surf-trap'`,
          );
        });

        then('exit code is 2 (constraint)', () => {
          expect(result.exitCode).toBe(2);
        });

        then(
          'each pasted retry is one command, with the url as one arg',
          () => {
            const hints = asPastedHintArgs({ stderr: result.stderr });
            expect(hints).toHaveLength(2);
            expect(hints.flat()).toContain(trapUrl);
            expect(hints.flat()).toContain(peerUrl);
            expect(hints.flat()).not.toContain('INJECTED');
          },
        );
      },
    );
  });

  given('[case4] snapshot with custom output', () => {
    const outputPath = `${CACHE_ROOT}/custom-output`;

    beforeAll(() => {
      mkdirSync(outputPath, { recursive: true });
    });

    when('[t0] snapshot called with --output', () => {
      const result = useThen('snapshot written to custom path', () =>
        skillFull(
          `browser.snapshot meta --session ${session} --focused --output ${outputPath}`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('file is created at custom path', () => {
        expect(existsSync(`${outputPath}/snapshot.meta.json`)).toBe(true);
      });
    });
  });

  given('[case5] without browser', () => {
    const noSession = 'snapshot-no-browser';

    beforeAll(() => {
      stopBrowser(noSession);
    });

    when('[t0] browser.snapshot is called without active browser', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(`browser.snapshot --session ${noSession} --focused`),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output indicates no browser found', () => {
        expect(result.stderr).toMatch(/no browser found/i);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case6] --help', () => {
    when('[t0] browser.snapshot is called with --help', () => {
      const result = useThen('shows help', () =>
        skillNoThrow('browser.snapshot --help'),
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
