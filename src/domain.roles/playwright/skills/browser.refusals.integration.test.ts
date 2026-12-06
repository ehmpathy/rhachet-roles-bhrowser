import { genTempDir, given, then, useBeforeAll, useThen, when } from 'test-fns';

import {
  chmodSync,
  cpSync,
  existsSync,
  readdirSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  asStableSnapshot,
  rhxNoThrow,
  SKILLS_DIR,
  skillAt,
} from './.test/infra/browser';

/**
 * .what = integration tests for the refusals a box or an install can trigger before any browser
 *
 * .why = each guard runs before chromium, so a box that lacks what the skills need fails loud
 *        with its cure, never quiet with a browser that reads as absent
 */

/**
 * .what = gen a PATH dir that links every tool on this box's PATH except the named ones
 * .why = a tool the skills shell out to can then be absent for one run, with all else intact
 */
const genPathWithout = (input: { slug: string; tools: string[] }): string => {
  const dir = realpathSync(genTempDir({ slug: input.slug }));
  const linked = new Set<string>();
  const sourceDirs = (process.env.PATH ?? '').split(':').filter(existsSync);
  sourceDirs.forEach((sourceDir) => {
    readdirSync(sourceDir)
      .filter((name) => !input.tools.includes(name) && !linked.has(name))
      .forEach((name) => {
        linked.add(name);
        symlinkSync(join(sourceDir, name), join(dir, name));
      });
  });
  return dir;
};

describe('browser refusals', () => {
  given('[case1] a box that is not linux', () => {
    const scene = useBeforeAll(async () => {
      // a uname that reports another os; every other tool stays real
      const shimDir = realpathSync(genTempDir({ slug: 'bhrowser-shim-uname' }));
      const unamePath = join(shimDir, 'uname');
      writeFileSync(unamePath, '#!/bin/bash\necho Darwin\n');
      chmodSync(unamePath, 0o755);
      return { shimDir };
    });

    when('[t0] a skill is invoked', () => {
      const result = useThen('the skill is refused', () =>
        skillAt({
          cmd: 'browser.describe --session refusal-os',
          cwd: process.cwd(),
          env: { PATH: `${scene.shimDir}:${process.env.PATH}` },
        }),
      );

      then('it exits 2 and names linux as the requirement', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: the browser skills run on linux only',
        );
        expect(result.stderr).toContain('"os":"Darwin"');
      });

      then('the refusal matches its snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case2] a box without curl', () => {
    const scene = useBeforeAll(async () => ({
      pathDir: genPathWithout({
        slug: 'bhrowser-path-no-curl',
        tools: ['curl'],
      }),
    }));

    when('[t0] a skill is invoked', () => {
      const result = useThen('the skill is refused', () =>
        skillAt({
          cmd: 'browser.describe --session refusal-curl',
          cwd: process.cwd(),
          env: { PATH: scene.pathDir },
        }),
      );

      then('it exits 2 and names the apt package that holds curl', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: curl is absent on this box',
        );
        expect(result.stderr).toContain('sudo apt-get install curl');
      });

      then('the refusal matches its snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case3] a box without flock', () => {
    const scene = useBeforeAll(async () => ({
      pathDir: genPathWithout({
        slug: 'bhrowser-path-no-flock',
        tools: ['flock'],
      }),
    }));

    when('[t0] browser.start is invoked', () => {
      const result = useThen('the skill is refused', () =>
        skillAt({
          cmd: 'browser.start --mode HEADLESS --session refusal-flock',
          cwd: process.cwd(),
          env: { PATH: scene.pathDir },
        }),
      );

      then('it exits 2 and names the apt package that holds flock', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: flock is absent on this box',
        );
        expect(result.stderr).toContain('sudo apt-get install util-linux');
      });

      then('the refusal matches its snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case4] HOME is unset', () => {
    when('[t0] browser.start is invoked', () => {
      const result = useThen('the start is refused', () =>
        skillAt({
          cmd: 'browser.start --mode HEADLESS --session refusal-home',
          cwd: process.cwd(),
          env: { HOME: '' },
        }),
      );

      then('it exits 2 and names HOME', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain('✋ ConstraintError: HOME is unset');
        expect(result.stderr).toContain('set HOME, then retry');
      });

      then('it never blames an absent chromium', () => {
        expect(result.stderr).not.toContain('chromium absent');
      });

      then('the refusal matches its snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });

    when('[t1] browser.install is invoked with the default cache', () => {
      const scene = useBeforeAll(async () => ({
        cwd: realpathSync(genTempDir({ slug: 'bhrowser-install-no-home' })),
      }));
      const result = useThen('the install is refused', () =>
        skillAt({
          cmd: 'browser.install',
          cwd: scene.cwd,
          env: { HOME: '', PLAYWRIGHT_BROWSERS_PATH: '' },
        }),
      );

      then('it exits 2 and names HOME', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain('✋ ConstraintError: HOME is unset');
      });

      then('no chromium cache lands in the cwd', () => {
        expect(existsSync(join(scene.cwd, '.cache/ms-playwright'))).toBe(false);
      });

      then('the refusal matches its snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case5] the role sits where its own deps cannot be reached', () => {
    const scene = useBeforeAll(async () => {
      // the skills copied outside any node_modules tree, as a broken install leaves them
      const roleDir = join(
        realpathSync(genTempDir({ slug: 'bhrowser-role-orphan' })),
        'skills',
      );
      cpSync(SKILLS_DIR, roleDir, { recursive: true });
      return { roleDir };
    });

    when('[t0] browser.start is invoked', () => {
      const result = useThen('the start is refused', () =>
        rhxNoThrow(
          `bash ${scene.roleDir}/browser.start.sh --mode HEADLESS --session refusal-pkg`,
        ),
      );

      then('it exits 2 and names the package it could not reach', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: playwright package unreachable from the bhrowser role',
        );
      });

      then('the hint names the reinstall', () => {
        expect(result.stderr).toContain('pnpm install');
      });

      then('the refusal matches its snapshot', () => {
        expect(
          asStableSnapshot(result.stderr.split(scene.roleDir).join('$ROLE')),
        ).toMatchSnapshot();
      });
    });
  });
});
