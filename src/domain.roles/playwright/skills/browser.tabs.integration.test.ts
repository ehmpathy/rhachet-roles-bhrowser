import { type Browser, chromium, type Page } from 'playwright';
import { given, then, useBeforeAll, useThen, when } from 'test-fns';

import { getAllTabUrls, getFocusedTabIndex } from './browser.tabs';

/**
 * .what = integration test for the one tab reader, on a real chromium
 *
 * .why = the reader must read the primary context only; a second context (as an incognito
 *        window makes) would shift each index the --url guard and the capture name. a real
 *        browser proves the reader against playwright's own Browser and Page, never a fake
 */
const URL_PIPELINE = 'data:text/html,surf-pipeline';
const URL_TRESTLES = 'data:text/html,surf-trestles';
const URL_INCOGNITO = 'data:text/html,surf-incognito';

/**
 * .what = set the answer a real page gives to document.hasFocus()
 * .why = headless chromium reports focus on every page at once, so the scene sets which page
 *        holds it; the reader still asks each page through its own evaluate call
 */
const setPageFocus = async (input: {
  page: Page;
  focused: boolean;
}): Promise<void> => {
  await input.page.evaluate((focused) => {
    document.hasFocus = () => focused;
  }, input.focused);
};

describe('browser.tabs', () => {
  given('[case1] a real chromium with a second context', () => {
    // .note = held in a scene object: the useBeforeAll proxy does not forward class methods
    const scene: {
      browser: Browser;
      pipeline: Page;
      trestles: Page;
      incognito: Page;
    } = useBeforeAll(async () => {
      const browser = await chromium.launch({ headless: true });
      const primary = await browser.newContext();
      const pipeline = await primary.newPage();
      await pipeline.goto(URL_PIPELINE);
      const trestles = await primary.newPage();
      await trestles.goto(URL_TRESTLES);
      const secondary = await browser.newContext();
      const incognito = await secondary.newPage();
      await incognito.goto(URL_INCOGNITO);
      return { browser, pipeline, trestles, incognito };
    });
    afterAll(async () => scene.browser.close());

    when('[t0] every tab url is read', () => {
      const urls = useThen('the urls are read', () => ({
        value: getAllTabUrls({ browser: scene.browser }),
      }));

      then('only the primary context tabs are listed, in order', () => {
        expect(urls.value).toEqual([URL_PIPELINE, URL_TRESTLES]);
      });
    });

    when('[t1] the second primary tab holds focus', () => {
      const index = useThen('the focused tab is read', async () => {
        await setPageFocus({ page: scene.pipeline, focused: false });
        await setPageFocus({ page: scene.trestles, focused: true });
        await setPageFocus({ page: scene.incognito, focused: false });
        return { value: await getFocusedTabIndex({ browser: scene.browser }) };
      });

      then('it reads that tab index', () => {
        expect(index.value).toEqual(1);
      });
    });

    when('[t2] only the second context tab holds focus', () => {
      const index = useThen('the focused tab is read', async () => {
        await setPageFocus({ page: scene.pipeline, focused: false });
        await setPageFocus({ page: scene.trestles, focused: false });
        await setPageFocus({ page: scene.incognito, focused: true });
        return { value: await getFocusedTabIndex({ browser: scene.browser }) };
      });

      then('it reads -1, never an index into the second context', () => {
        expect(index.value).toEqual(-1);
      });
    });
  });

  given('[case2] a real chromium with no context', () => {
    const scene: { browser: Browser } = useBeforeAll(async () => ({
      browser: await chromium.launch({ headless: true }),
    }));
    afterAll(async () => scene.browser.close());

    when('[t0] every tab url is read', () => {
      const urls = useThen('the urls are read', () => ({
        value: getAllTabUrls({ browser: scene.browser }),
      }));

      then('the list is empty', () => {
        expect(urls.value).toEqual([]);
      });
    });

    when('[t1] the focused tab is read', () => {
      const index = useThen('the focused tab is read', async () => ({
        value: await getFocusedTabIndex({ browser: scene.browser }),
      }));

      then('it reads -1', () => {
        expect(index.value).toEqual(-1);
      });
    });
  });
});
