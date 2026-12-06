import { MalfunctionError } from 'helpful-errors';
import { genTempDir, given, then, useBeforeAll, useThen, when } from 'test-fns';

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  asInstallStreamFolded,
  asStableSnapshot,
  asTabIndexByUrl,
  asTabOrderStable,
} from './.test/infra/browser';

/**
 * .what = acceptance test for a researcher clone's first citation, from a clean box
 *         (vision case=10, the critipath)
 *
 * .why = the wish asks for proof of the install path from a clean box. a pnpm consumer with
 *        no playwright, no tsx, and no chromium has no fallback that could hide a cwd lookup,
 *        so this one walk proves the role-local lookup, the install nudge, the relative
 *        --play path, and the --url contains match together
 */

// the walk installs a packed role into a temp consumer and downloads chromium (~170mb)
jest.setTimeout(900000);

// the role under test, as a consumer receives it
const ROLE_ROOT = process.cwd();

// the role's own manifest, read once
const ROLE_PACKAGE: {
  devDependencies: { rhachet: string };
  packageManager: string;
} = JSON.parse(readFileSync(join(ROLE_ROOT, 'package.json'), 'utf8'));

// pin the consumer's rhachet to the one this repo builds against
const RHACHET_VERSION = ROLE_PACKAGE.devDependencies.rhachet;

// pin the consumer's pnpm to the repo's own (e.g. pnpm@10.24.0), fetched via npm
// .why = a ci runner may ship no pnpm on its path; npm ships with node
const PNPM_SPEC = ROLE_PACKAGE.packageManager;

// tab urls that stand in for the article and its cookie-consent popup (no network needed)
const ARTICLE_URL = 'data:text/html,www.nature.com/articles/s41586-demo';
const CONSENT_URL = 'data:text/html,cookie-consent';

/**
 * .what = label the article and consent tab indexes in an output by their role
 * .why = cdp tab order varies per run; a role label keeps the snapshot stable and still
 *        shows which tab the refusal names and which the hint retries on
 */
const asTabsLabeled = (input: {
  output: string;
  article: number;
  consent: number;
}): string =>
  input.output
    .replace(
      new RegExp(`(tab:? |--tab )${input.consent}\\b`, 'g'),
      '$1$$CONSENT',
    )
    .replace(
      new RegExp(`(tab:? |--tab )${input.article}\\b`, 'g'),
      '$1$$ARTICLE',
    );

/**
 * .what = put the tab blocks of a browser.describe output in url order, index and focus masked
 * .why = cdp tab order and the focused tab vary per run; the listed tabs are what must hold
 * .note = a tab block is its `[N] <title>` line plus the url line beneath it
 */
const asDescribeTabsInUrlOrder = (output: string): string => {
  const lines = output.split('\n');
  const firstTab = lines.findIndex((line) => /^\s+[├└]─ \[\d+\] /.test(line));
  if (firstTab < 0) return output;
  const head = lines.slice(0, firstTab);
  const tabs = lines
    .slice(firstTab)
    .filter((line) => line.trim() !== '')
    .reduce<{ title: string; url: string }[]>((acc, line) => {
      const header = line.match(/^\s+[├└]─ \[\d+\] (.*?)(?: ← focused)?$/);
      if (header) return [...acc, { title: header[1]!, url: '' }];
      const prior = acc[acc.length - 1]!;
      return [
        ...acc.slice(0, -1),
        { ...prior, url: line.replace(/^[\s│]+/, '') },
      ];
    }, [])
    .sort((a, b) => a.url.localeCompare(b.url));
  // redraw the tree glyphs by position, since the sort moved each block
  const body = tabs.flatMap((tab, index) => {
    const isLast = index === tabs.length - 1;
    return [
      `   ${isLast ? '└─' : '├─'} [N] ${tab.title}`,
      `   ${isLast ? ' ' : '│'}  ${tab.url}`,
    ];
  });
  return [...head, ...body, ''].join('\n');
};

/**
 * .what = run a shell command in a dir, never throw on a nonzero exit
 * .why = the journey asserts on each step's exit code and output, so a failed step must return
 */
const runIn = (input: { cwd: string; cmd: string; env: NodeJS.ProcessEnv }) => {
  const result = spawnSync('bash', ['-c', input.cmd], {
    cwd: input.cwd,
    encoding: 'utf-8',
    env: input.env,
  });
  if (result.error)
    throw new MalfunctionError('spawn failed', {
      cmd: input.cmd,
      error: result.error.message,
    });
  return {
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    combined: `${result.stdout || ''}${result.stderr || ''}`,
    exitCode: result.status ?? 1,
  };
};

/**
 * .what = run a setup step, and fail loud with its output when it exits nonzero
 * .why = a broken fixture must never read as a broken skill
 */
const runSetup = (input: {
  cwd: string;
  cmd: string;
  env: NodeJS.ProcessEnv;
}) => {
  const result = runIn(input);
  if (result.exitCode !== 0)
    throw new MalfunctionError('setup step failed', {
      cmd: input.cmd,
      exitCode: result.exitCode,
      output: result.combined,
    });
  return result;
};

/**
 * .what = count the snapshot dirs the default session holds
 * .why = a refused snapshot must leave the count unchanged
 */
const asSnapshotCount = (input: { consumerRoot: string }) => {
  const sessionDir = join(input.consumerRoot, '.cache/browser.default');
  if (!existsSync(sessionDir)) return 0;
  return readdirSync(sessionDir).filter((name) => name.startsWith('snapshot.'))
    .length;
};

/**
 * .what = extract the retry command a --url refusal prints, without its `rhx ` lead
 * .why = the journey runs the hint exactly as printed, so the hint is proven, not just read
 */
const asRetryCommandFromRefusal = (input: { stderr: string }): string => {
  const matched = input.stderr.match(
    /rhx (browser\.snapshot html --tab \d+ --url '[^']+')/,
  );
  if (!matched?.[1])
    throw new MalfunctionError('refusal printed no retry command', {
      stderr: input.stderr,
    });
  return matched[1];
};

describe('browser journey from a clean box', () => {
  given(
    '[case1] a fresh pnpm consumer with bhrowser/playwright enrolled, no playwright or tsx dep, no chromium',
    () => {
      const scene = useBeforeAll(async () => {
        const consumer = realpathSync(
          genTempDir({ slug: 'bhrowser-consumer', git: true }),
        );
        const browsersPath = realpathSync(
          genTempDir({ slug: 'bhrowser-consumer-chromium' }),
        );
        const packDir = realpathSync(genTempDir({ slug: 'bhrowser-pack' }));

        // the clone's env: a clean chromium cache, no test overrides
        const env: NodeJS.ProcessEnv = {
          ...process.env,
          PLAYWRIGHT_BROWSERS_PATH: browsersPath,
        };
        delete env.BHROWSER_CACHE_ROOT;
        delete env.BROWSER_WS_ENDPOINT;

        // pack the role as ci publishes it: real npm, which keeps each skill's exec bit
        // .note = pnpm shadows `npm` under `pnpm run`, so call the npm cli beside node directly
        // .note = the acceptance command builds dist first; --ignore-scripts skips prepare
        const npmCli = join(
          dirname(process.execPath),
          '../lib/node_modules/npm/bin/npm-cli.js',
        );
        if (!existsSync(npmCli))
          throw new MalfunctionError('npm cli not found beside node', {
            npmCli,
          });
        runSetup({
          cwd: ROLE_ROOT,
          cmd: `"${process.execPath}" "${npmCli}" pack --ignore-scripts --pack-destination ${packDir}`,
          env,
        });
        const tarballName = readdirSync(packDir).find((name) =>
          name.endsWith('.tgz'),
        );
        if (!tarballName)
          throw new MalfunctionError('npm pack left no tarball', { packDir });
        const tarball = join(packDir, tarballName);

        // the consumer depends on rhachet and the role, and on naught else
        writeFileSync(
          join(consumer, 'package.json'),
          JSON.stringify(
            {
              name: 'bhrowser-consumer',
              private: true,
              devDependencies: {
                rhachet: RHACHET_VERSION,
                'rhachet-roles-bhrowser': `file:${tarball}`,
              },
            },
            null,
            2,
          ),
        );
        runSetup({
          cwd: consumer,
          cmd: `"${process.execPath}" "${npmCli}" exec --yes -- ${PNPM_SPEC} install --ignore-scripts`,
          env,
        });
        runSetup({
          cwd: consumer,
          cmd: 'npx rhachet roles link --repo bhrowser --role playwright',
          env,
        });

        // the playbook the clone writes, at the relative path the docs show
        mkdirSync(join(consumer, '.play/temporary'), { recursive: true });
        writeFileSync(
          join(consumer, '.play/temporary/open-source.play.ts'),
          `
import type { Page, Browser } from 'playwright';

export const action = async (input: { page: Page; browser: Browser }) => {
  await input.page.goto('${ARTICLE_URL}');
  const consent = await input.browser.contexts()[0]!.newPage();
  await consent.goto('${CONSENT_URL}');
  return { opened: 'article + consent popup' };
};
`,
        );

        return { consumer, consumerRoot: consumer, env };
      });

      // named communicator: run a skill in the consumer as the clone would
      const runSkill = (input: { skill: string }) =>
        runIn({
          cwd: scene.consumer,
          cmd: `npx rhachet run --skill ${input.skill}`,
          env: scene.env,
        });

      afterAll(() => {
        runSkill({ skill: 'browser.stop' });
      });

      when('[t-1] the consumer is inspected before the walk', () => {
        then('it holds no top-level playwright or tsx to fall back on', () => {
          expect(
            existsSync(join(scene.consumer, 'node_modules/playwright')),
          ).toBe(false);
          expect(existsSync(join(scene.consumer, 'node_modules/tsx'))).toBe(
            false,
          );
        });
      });

      when('[t0] the clone runs browser.start', () => {
        const result = useThen('it nudges to install', () =>
          runSkill({ skill: 'browser.start --mode HEADLESS' }),
        );

        then('it exits 2 and names rhx browser.install', () => {
          expect(result.stderr).toContain('chromium absent');
          expect(result.stderr).toContain('rhx browser.install');
          expect(result).toMatchObject({ exitCode: 2 });
        });

        then('the nudge matches its snapshot', () => {
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        });
      });

      when('[t1] the clone runs browser.install', () => {
        const result = useThen('it provisions chromium', () =>
          runSkill({ skill: 'browser.install' }),
        );

        then('chromium provisions once', () => {
          expect(result).toMatchObject({ exitCode: 0 });
          expect(result.stdout).toContain('🦎 toasty');
        });

        then(
          'the download streams its progress, so the wait is never silent',
          () => {
            expect(result.combined).toMatch(
              /Downloading .*playwright chromium/,
            );
            expect(result.combined).toContain('100% of');
          },
        );

        then('the install output matches its snapshot', () => {
          // .note = the download stream varies per run, so it folds to one marker line
          expect(
            asStableSnapshot(asInstallStreamFolded({ output: result.stdout })),
          ).toMatchSnapshot();
        });
      });

      when('[t2] the clone runs browser.start again', () => {
        const result = useThen('the browser is live', () =>
          runSkill({ skill: 'browser.start --mode HEADLESS' }),
        );

        then('the browser is live and the state file is written', () => {
          expect(result).toMatchObject({ exitCode: 0 });
          expect(
            existsSync(
              join(scene.consumerRoot, '.cache/browser.default/ws-endpoint'),
            ),
          ).toBe(true);
        });

        then('the output names the git tree it is keyed to', () => {
          expect(result.stdout).toContain(`tree: ${scene.consumerRoot}`);
        });

        then('the start output matches its snapshot', () => {
          expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
        });
      });

      when('[t3] the clone runs a playbook by its relative path', () => {
        const result = useThen('the playbook runs', () =>
          runSkill({
            skill: 'browser.action --play .play/temporary/open-source.play.ts',
          }),
        );

        then('the playbook runs via the role own tsx and playwright', () => {
          expect(result).toMatchObject({ exitCode: 0 });
          expect(result.stdout).toContain('article + consent popup');
        });

        then('the playbook output matches its snapshot', () => {
          expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
        });
      });

      when('[t4] the clone snapshots the article by a url fragment', () => {
        const tabs = useThen('the tabs are listed', () => {
          const listed = runSkill({ skill: 'browser.describe' });
          const describe = listed.stdout;
          return {
            listed,
            article: asTabIndexByUrl({ describe, url: ARTICLE_URL }),
            consent: asTabIndexByUrl({ describe, url: CONSENT_URL }),
          };
        });

        then('browser.describe lists both tabs from the packed role', () => {
          expect(tabs.listed).toMatchObject({ exitCode: 0 });
          expect(tabs.listed.stdout).toContain(ARTICLE_URL);
          expect(tabs.listed.stdout).toContain(CONSENT_URL);
        });

        then('the tab list matches its snapshot', () => {
          expect(
            asDescribeTabsInUrlOrder(asStableSnapshot(tabs.listed.stdout)),
          ).toMatchSnapshot();
        });

        const result = useThen('the snapshot lands', () =>
          runSkill({
            skill: `browser.snapshot html --tab ${tabs.article} --url 'nature.com/articles'`,
          }),
        );

        then('the html snapshot is written', () => {
          expect(result).toMatchObject({ exitCode: 0 });
          expect(result.stdout).toContain('snapshot.html');
        });

        then('the snapshot output matches its snapshot', () => {
          expect(
            asTabOrderStable(asStableSnapshot(result.stdout)),
          ).toMatchSnapshot();
        });
      });

      when('[t5] the clone slips onto the consent tab', () => {
        const tabs = useThen('the tabs are listed', () => {
          const describe = runSkill({ skill: 'browser.describe' }).stdout;
          return {
            article: asTabIndexByUrl({ describe, url: ARTICLE_URL }),
            consent: asTabIndexByUrl({ describe, url: CONSENT_URL }),
            snapshots: asSnapshotCount({ consumerRoot: scene.consumerRoot }),
          };
        });
        const slip = useThen('the guard refuses', () => {
          const refused = runSkill({
            skill: `browser.snapshot html --tab ${tabs.consent} --url 'nature.com/articles'`,
          });
          // count right after the refusal; the retry below adds one of its own
          return {
            ...refused,
            snapshotsAfter: asSnapshotCount({
              consumerRoot: scene.consumerRoot,
            }),
          };
        });
        const retry = useThen(
          'the clone runs the retry the refusal printed',
          () => {
            const command = asRetryCommandFromRefusal({ stderr: slip.stderr });
            return { command, result: runSkill({ skill: command }) };
          },
        );

        then('it exits 2: tab url does not contain --url', () => {
          expect(slip).toMatchObject({ exitCode: 2 });
          expect(slip.stderr).toContain('tab url does not contain --url');
        });

        then('the candidates name the article tab', () => {
          expect(slip.stderr).toContain(`tab ${tabs.article}: ${ARTICLE_URL}`);
        });

        then(
          'the hint retries on the article tab, never the refused one',
          () => {
            expect(slip.stderr).toContain(`--tab ${tabs.article} --url`);
            expect(slip.stderr).not.toContain(`--tab ${tabs.consent} --url`);
          },
        );

        then('the refusal matches its snapshot', () => {
          // .note = each tab index varies with cdp tab order, so each is labeled by its role
          expect(
            asTabOrderStable(
              asStableSnapshot(
                asTabsLabeled({
                  output: slip.stderr,
                  article: tabs.article,
                  consent: tabs.consent,
                }),
              ),
            ),
          ).toMatchSnapshot();
        });

        then('no snapshot is written', () => {
          // t4's snapshot is on disk, so an absent session dir cannot pass as "none added"
          expect(tabs.snapshots).toBeGreaterThan(0);
          expect(slip.snapshotsAfter).toBe(tabs.snapshots);
        });

        then('the printed retry targets the article tab', () => {
          expect(retry.command).toBe(
            `browser.snapshot html --tab ${tabs.article} --url 'nature.com/articles'`,
          );
        });

        then('the printed retry, run as given, writes the snapshot', () => {
          expect(retry.result).toMatchObject({ exitCode: 0 });
          expect(retry.result.stdout).toContain('snapshot.html');
          expect(asSnapshotCount({ consumerRoot: scene.consumerRoot })).toBe(
            slip.snapshotsAfter + 1,
          );
        });
      });

      when('[t6] the clone stops, then starts again', () => {
        const stop = useThen('the browser stops', () =>
          runSkill({ skill: 'browser.stop' }),
        );
        const restart = useThen('the browser restarts', () =>
          runSkill({ skill: 'browser.start --mode HEADLESS' }),
        );

        then('no download and no nudge; the browser is live at once', () => {
          expect(stop).toMatchObject({ exitCode: 0 });
          expect(restart).toMatchObject({ exitCode: 0 });
          expect(restart.combined).not.toContain('browser.install');
        });

        then('the stop output matches its snapshot', () => {
          expect(asStableSnapshot(stop.stdout)).toMatchSnapshot();
        });

        then('the restart output matches its snapshot', () => {
          expect(asStableSnapshot(restart.stdout)).toMatchSnapshot();
        });
      });
    },
  );
});
