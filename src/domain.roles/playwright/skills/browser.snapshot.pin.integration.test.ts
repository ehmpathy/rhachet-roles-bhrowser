import { given, then, useBeforeAll, useThen, when } from 'test-fns';

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import {
  asStableSnapshot,
  asTabIndexByUrl,
  asTabOrderStable,
  CACHE_ROOT,
  getWsEndpointFile,
  rhx,
  skillAt,
  skillFull,
  skillNoThrow,
  stopBrowser,
} from './.test/infra/browser';

/**
 * .what = integration tests for how browser.snapshot pins the tab it captures
 *
 * .why = the --url guard must check the same tab list the capture reads, and a composite
 *        snapshot must hand each sub-skill the tab it verified, never a bare index that a
 *        new tab or an ambient env var could repoint
 */
describe('browser.snapshot pin', () => {
  const session = 'test-snapshot-pin';
  const playDir = `${CACHE_ROOT}/plays/snapshot-pin`;

  beforeAll(() => {
    stopBrowser(session);
    rhx(`rhx browser.start --session ${session} --mode HEADLESS`);
    mkdirSync(playDir, { recursive: true });
  });

  afterAll(() => {
    stopBrowser(session);
  });

  given('[case1] a second browser context holds a tab', () => {
    const scene = useBeforeAll(async () => {
      // the primary context gets a known tab
      const opener = `${playDir}/open-primary-tab.play.ts`;
      writeFileSync(
        opener,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const page = await input.browser.contexts()[0]!.newPage();
  await page.goto('data:text/html,surf-primary-delta');
  return { opened: 1 };
};
`,
      );
      skillFull(`browser.action --session ${session} --play ${opener}`);

      // a second context, as a human's incognito window makes one: created over raw cdp
      // with disposeOnDetach false, so it outlives this playbook's connection
      const incognito = `${playDir}/open-incognito-tab.play.ts`;
      writeFileSync(
        incognito,
        `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  const cdp = await input.browser.newBrowserCDPSession();
  const { browserContextId } = await cdp.send('Target.createBrowserContext', {
    disposeOnDetach: false,
  });
  await cdp.send('Target.createTarget', {
    url: 'data:text/html,surf-incognito-gamma',
    browserContextId,
  });
  return { browserContextId };
};
`,
      );
      // two tabs are open now, so the playbook must prove its tab by url
      const deltaTab = asTabIndexByUrl({
        describe: skillFull(`browser.describe --session ${session}`).stdout,
        url: 'data:text/html,surf-primary-delta',
      });
      skillFull(
        `browser.action --session ${session} --play ${incognito} --tab ${deltaTab} --url 'surf-primary-delta'`,
      );

      // learn where each tab sits; pages() order is not creation order
      const describe = skillFull(
        `browser.describe --session ${session}`,
      ).stdout;
      return {
        gammaTab: asTabIndexByUrl({
          describe,
          url: 'data:text/html,surf-incognito-gamma',
        }),
      };
    });

    // .note = over cdp, playwright folds a second context's tabs into contexts()[0] on each
    //         fresh connection, so the guard and the capture must name such a tab alike
    when('[t0] --tab names the second context tab, --url its fragment', () => {
      const result = useThen('succeeds', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab ${scene.gammaTab} --url 'surf-incognito-gamma'`,
        ),
      );

      then('exit code is 0: the guard verified the tab', () => {
        expect(result.exitCode).toBe(0);
      });

      then('the capture holds the tab the guard verified', () => {
        const metaFile = result.stdout.match(/(\S+snapshot\.meta\.json)/)![1]!;
        expect(readFileSync(metaFile, 'utf-8')).toContain(
          'surf-incognito-gamma',
        );
      });
    });
  });

  given('[case2] a composite snapshot by --tab -1', () => {
    const scene = useBeforeAll(async () => {
      // the last tab, as describe lists it, and its absolute index
      const describe = skillFull(
        `browser.describe --session ${session}`,
      ).stdout;
      const urls = [...describe.matchAll(/^\s*[│ ]\s{2}(\S+)$/gm)].map(
        (match) => match[1]!,
      );
      const lastUrl = urls[urls.length - 1]!;

      // the dirs a prior run left behind; only the dirs this run adds are asserted on
      const dirsBefore = readdirSync(`${CACHE_ROOT}/browser.${session}`);
      return {
        dirsBefore,
        lastUrl,
        lastTab: asTabIndexByUrl({ describe, url: lastUrl }),
      };
    });

    when('[t0] browser.snapshot runs every sub-skill', () => {
      const result = useThen('succeeds', () =>
        skillNoThrow(
          `browser.snapshot --session ${session} --tab -1 --url '${scene.lastUrl}'`,
        ),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('the header and output dir name the absolute tab, never -1', () => {
        expect(result.stdout).toContain(`tab: ${scene.lastTab}`);
        const dirs = readdirSync(`${CACHE_ROOT}/browser.${session}`).filter(
          (dir) => !scene.dirsBefore.includes(dir),
        );
        expect(dirs.some((dir) => dir.endsWith(`.tab${scene.lastTab}`))).toBe(
          true,
        );
        expect(dirs.some((dir) => dir.endsWith('.tab-1'))).toBe(false);
      });

      then('the pinned tree matches its snapshot', () => {
        // .note = the last tab's url and index vary with cdp tab order, so each is labeled
        expect(
          asTabOrderStable(
            asStableSnapshot(
              result.stdout.split(scene.lastUrl).join('$LAST_URL'),
            ),
          ),
        ).toMatchSnapshot();
      });
    });
  });

  given(
    '[case3] a sub-skill handed a tab that moved since the parent check',
    () => {
      when('[t0] the handed tab no longer holds the handed url', () => {
        const result = useThen('returns constraint error', () => {
          // the handoff the parent writes, with a url the tab at that index does not hold:
          // the state a tab that opened mid-snapshot leaves behind
          const endpoint = readFileSync(
            getWsEndpointFile(session),
            'utf-8',
          ).trim();
          return skillAt({
            cmd: 'browser.snapshot.meta',
            cwd: process.cwd(),
            env: {
              BHROWSER_HANDOFF_WS_ENDPOINT: endpoint,
              BHROWSER_HANDOFF_TAB_INDEX: '0',
              BHROWSER_HANDOFF_URL: 'data:text/html,surf-tab-that-moved',
              BHROWSER_HANDOFF_OUTPUT_PREFIX: `${playDir}/moved`,
              BHROWSER_HANDOFF_SESSION: session,
            },
          });
        });

        then('exit code is 2 (constraint): no capture of another page', () => {
          expect(result.exitCode).toBe(2);
          expect(result.stderr).toContain('tab url does not contain --url');
        });

        then('the refusal matches its snapshot', () => {
          // .note = the url at tab 0 varies with cdp tab order, so it is labeled
          expect(
            asTabOrderStable(
              asStableSnapshot(
                result.stderr.replace(/actual: \S+/, 'actual: $URL_AT_TAB'),
              ),
            ),
          ).toMatchSnapshot();
        });
      });
    },
  );

  given('[case5] a --tab past the last open tab', () => {
    when('[t0] browser.snapshot runs with --tab 99', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow(
          `browser.snapshot meta --session ${session} --tab 99 --url 'surf-primary-delta'`,
        ),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('it names the tab as not found, with the valid range', () => {
        expect(result.stderr).toContain('✋ ConstraintError: tab not found');
        expect(result.stderr).toContain('"tabIndex":99');
      });

      then('the refusal matches its snapshot', () => {
        expect(
          asTabOrderStable(asStableSnapshot(result.stderr)),
        ).toMatchSnapshot();
      });
    });
  });

  given('[case4] an ambient TAB_INDEX in the caller env', () => {
    when('[t0] a sub-skill runs standalone with --focused', () => {
      const result = useThen('succeeds', () =>
        skillAt({
          cmd: `browser.snapshot.meta --session ${session} --focused`,
          cwd: process.cwd(),
          env: { TAB_INDEX: '0', OUTPUT_PREFIX: `${playDir}/ambient` },
        }),
      );

      then(
        'exit code is 0: the ambient var never flips it into composite mode',
        () => {
          expect(result.exitCode).toBe(0);
        },
      );

      then('it runs standalone, with its own header', () => {
        expect(result.stdout).toContain('🦎');
      });
    });
  });
});
