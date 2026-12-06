import { type Browser, chromium } from 'playwright';
import { given, then, useBeforeAll, useThen, when } from 'test-fns';

import { describeTabs } from './browser.describe';

/**
 * .what = integration test for the browser.describe zero-pages path, on a real chromium
 *
 * .why = a skill-started browser always holds one page, so the zero-pages branch is
 *        reached here: describeTabs runs against a real launched chromium, which opens
 *        no contexts and so no pages
 */
// a fixed fake tree root, so the snapshot never depends on where the suite runs
const TREE_ROOT_FIXTURE = '/trees/beav.feat-a';

describe('browser.describe', () => {
  given('[case1] a real chromium with no pages', () => {
    // .note = held in a scene object: the useBeforeAll proxy does not forward class methods
    const scene: { browser: Browser } = useBeforeAll(async () => ({
      browser: await chromium.launch({ headless: true }),
    }));
    afterAll(async () => scene.browser.close());

    when('[t0] describeTabs is called', () => {
      const result = useThen('describeTabs returns', async () => {
        // .note = deliberate mutation zone: capture stdout for verification
        //         describeTabs writes straight to console.log
        const logs: string[] = [];
        const originalLog = console.log;
        console.log = (...args: unknown[]) => logs.push(args.join(' '));

        try {
          const describeResult = await describeTabs({
            browser: scene.browser,
            tree: TREE_ROOT_FIXTURE,
            session: 'test-zero-pages',
            port: null,
          });
          return { describeResult, output: logs.join('\n') };
        } finally {
          console.log = originalLog;
        }
      });

      then('the scene holds no pages', () => {
        expect(
          scene.browser.contexts().flatMap((context) => context.pages()),
        ).toEqual([]);
      });

      then('it returns null', () => {
        expect(result.describeResult).toBeNull();
      });

      then('output contains the vibe and header', () => {
        expect(result.output).toContain('🦎 rock solid');
        expect(result.output).toContain('📽️ browser.describe');
      });

      then('output contains session name', () => {
        expect(result.output).toContain('session: test-zero-pages');
      });

      then('output indicates no browser contexts found', () => {
        expect(result.output).toContain('no browser contexts found');
      });

      then('output matches snapshot', () => {
        expect(result.output).toMatchSnapshot();
      });
    });
  });
});
