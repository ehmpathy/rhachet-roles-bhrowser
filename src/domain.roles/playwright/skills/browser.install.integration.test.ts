import { MalfunctionError } from 'helpful-errors';
import { genTempDir, given, then, useBeforeAll, useThen, when } from 'test-fns';

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  asInstallStreamFolded,
  asStableSnapshot,
  skillAt,
} from './.test/infra/browser';

/**
 * .what = integration tests for browser.install, and for browser.start on a box without chromium
 *
 * .why = a fresh box must reach a live browser via one copy-paste command,
 *        and every failure along that path must name its fix
 */

// the clean-box case downloads chromium (~170mb)
jest.setTimeout(600000);

// named communicator: get the chromium path the role's playwright expects under a browsers path
const getChromiumPathUnder = (input: { browsersPath: string }): string => {
  const result = spawnSync(
    'node',
    [
      '-e',
      "process.stdout.write(require('playwright').chromium.executablePath())",
    ],
    {
      encoding: 'utf-8',
      env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: input.browsersPath },
    },
  );
  if (result.status !== 0)
    throw new MalfunctionError('could not get chromium path', {
      browsersPath: input.browsersPath,
      stderr: result.stderr,
    });
  return result.stdout.trim();
};

// named communicator: plant a fake chromium that dies at launch with a given stderr line
const plantFakeChromium = (input: {
  browsersPath: string;
  stderr: string;
  exitCode: number;
}): string => {
  const chromiumPath = getChromiumPathUnder({
    browsersPath: input.browsersPath,
  });
  mkdirSync(dirname(chromiumPath), { recursive: true });
  writeFileSync(
    chromiumPath,
    `#!/usr/bin/env bash\necho '${input.stderr}' >&2\nexit ${input.exitCode}\n`,
    { mode: 0o755 },
  );
  // .note = playwright marks a full extract with INSTALLATION_COMPLETE in chromium-<rev>/
  const revisionDir = chromiumPath.match(/^(.*\/[^/]+-\d+)\//)?.[1];
  if (!revisionDir)
    throw new MalfunctionError('chromium path holds no revision dir', {
      chromiumPath,
    });
  writeFileSync(join(revisionDir, 'INSTALLATION_COMPLETE'), '');
  return chromiumPath;
};

// named communicator: run a skill at the repo root under a chosen chromium cache
const runWithBrowsersPath = (input: { cmd: string; browsersPath: string }) =>
  skillAt({
    cmd: input.cmd,
    cwd: process.cwd(),
    env: { PLAYWRIGHT_BROWSERS_PATH: input.browsersPath },
  });

describe('browser.install', () => {
  given('[case1] chromium already present in the default cache', () => {
    when('[t0] browser.install is called', () => {
      const result = useThen('it succeeds', () =>
        skillAt({ cmd: 'browser.install', cwd: process.cwd(), env: {} }),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('it makes no download', () => {
        expect(result.stdout).toContain('🦎 basked');
        expect(result.stdout).toContain('chromium: present');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stdout)).toMatchSnapshot();
      });
    });
  });

  given('[case2] a clean box with no chromium in its cache', () => {
    const session = 'install-clean-box';
    const scene = useBeforeAll(async () => ({
      browsersPath: genTempDir({ slug: 'bhrowser-clean-box' }),
    }));

    afterAll(() => {
      runWithBrowsersPath({
        cmd: `browser.stop --session ${session}`,
        browsersPath: scene.browsersPath,
      });
    });

    when('[t0] browser.start is called before install', () => {
      const result = useThen('it nudges to install', () =>
        runWithBrowsersPath({
          cmd: `browser.start --mode HEADLESS --session ${session}`,
          browsersPath: scene.browsersPath,
        }),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output names the absence and the one command that cures it', () => {
        expect(result.stderr).toContain('✋ ConstraintError: chromium absent');
        expect(result.stderr).toContain('rhx browser.install');
        expect(result.stderr).toContain(
          `rhx browser.start --mode HEADLESS --session ${session}`,
        );
      });

      then('output matches snapshot', () => {
        expect(
          asStableSnapshot(
            result.stderr.split(scene.browsersPath).join('$BROWSERS_PATH'),
          ),
        ).toMatchSnapshot();
      });
    });

    when('[t1] browser.install is called', () => {
      const result = useThen('it provisions chromium', () =>
        runWithBrowsersPath({
          cmd: 'browser.install',
          browsersPath: scene.browsersPath,
        }),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output reports the provisioned chromium', () => {
        expect(result.stdout).toContain('chromium: absent');
        expect(result.stdout).toContain('🦎 toasty');
      });

      then('chromium lands under the chosen cache', () => {
        expect(
          existsSync(
            getChromiumPathUnder({ browsersPath: scene.browsersPath }),
          ),
        ).toBe(true);
      });

      then('output matches snapshot, with the installer stream folded', () => {
        expect(
          asStableSnapshot(
            asInstallStreamFolded({ output: result.stdout })
              .split(scene.browsersPath)
              .join('$BROWSERS_PATH'),
          ),
        ).toMatchSnapshot();
      });
    });

    when('[t2] browser.install is called again', () => {
      const result = useThen('it is a no-op', () =>
        runWithBrowsersPath({
          cmd: 'browser.install',
          browsersPath: scene.browsersPath,
        }),
      );

      then('it makes no second download', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('🦎 basked');
      });
    });

    when('[t3] browser.start is called after install', () => {
      const result = useThen('it starts', () =>
        runWithBrowsersPath({
          cmd: `browser.start --mode HEADLESS --session ${session}`,
          browsersPath: scene.browsersPath,
        }),
      );

      then('a live browser starts', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('wsEndpoint: ws://');
      });
    });
  });

  given('[case3] a chromium cache that cannot be written', () => {
    when('[t0] browser.install is called', () => {
      const result = useThen('it fails fast', () =>
        runWithBrowsersPath({
          cmd: 'browser.install',
          browsersPath: '/proc/bhrowser-forbidden',
        }),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output names the cache and how to move it', () => {
        expect(result.stderr).toContain(
          '✋ ConstraintError: chromium cache not writable',
        );
        expect(result.stderr).toContain('/proc/bhrowser-forbidden');
        // inline, so the hint works from a fresh shell that never saw an export
        expect(result.stderr).toContain(
          'PLAYWRIGHT_BROWSERS_PATH=/a/writable/dir rhx browser.install',
        );
        expect(result.stderr).not.toContain('export PLAYWRIGHT_BROWSERS_PATH');
        expect(result.stderr).toContain(
          'pass the same PLAYWRIGHT_BROWSERS_PATH to each browser.start',
        );
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });

    when('[t1] the cache dir name itself holds `chromium-`', () => {
      const result = useThen('it fails fast', () =>
        runWithBrowsersPath({
          cmd: 'browser.install',
          browsersPath: '/proc/chromium-cache-forbidden',
        }),
      );

      then('output names the whole cache dir, not a cut of it', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '"cache":"/proc/chromium-cache-forbidden"',
        );
      });
    });
  });

  given('[case3b] a box that cannot reach the chromium download host', () => {
    const scene = useBeforeAll(async () => ({
      browsersPath: genTempDir({ slug: 'bhrowser-offline' }),
    }));

    when('[t0] browser.install is called', () => {
      // .note = a closed local port stands in for an offline box; no bytes leave the host
      const result = useThen('it fails loud', () =>
        skillAt({
          cmd: 'browser.install',
          cwd: process.cwd(),
          env: {
            PLAYWRIGHT_BROWSERS_PATH: scene.browsersPath,
            PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:1',
          },
        }),
      );

      then('output names the network first, then the retry', () => {
        expect(result.stderr).toContain(
          '💥 MalfunctionError: chromium download failed',
        );
        expect(result.stderr).toContain('fix network / proxy access first');
        expect(result.stderr).toContain('rhx browser.install');
      });

      then('exit code is 1 (malfunction)', () => {
        expect(result.exitCode).toBe(1);
      });

      then('the tail names the cause, not a stack frame', () => {
        expect(result.stderr).toMatch(/"tail":"(?!\s*at )/);
      });

      then('the cause names the network errno', () => {
        expect(result.stderr).toContain(
          '"cause":"Error: connect ECONNREFUSED 127.0.0.1:1"',
        );
      });

      then('output matches snapshot', () => {
        // the temp cache path carries a timestamp; pin it to a label
        expect(
          asStableSnapshot(
            result.stderr.split(scene.browsersPath).join('$BROWSERS_PATH'),
          ),
        ).toMatchSnapshot();
      });

      then('no chromium lands in the cache', () => {
        expect(
          existsSync(
            getChromiumPathUnder({ browsersPath: scene.browsersPath }),
          ),
        ).toBe(false);
      });
    });
  });

  given(
    '[case3d] a partial chromium: the binary landed, the full extract did not',
    () => {
      const scene = useBeforeAll(async () => {
        const browsersPath = genTempDir({ slug: 'bhrowser-partial' });
        const chromiumPath = plantFakeChromium({
          browsersPath,
          stderr: 'a partial chromium must never launch',
          exitCode: 1,
        });
        const revisionDir = chromiumPath.match(/^(.*\/[^/]+-\d+)\//)![1]!;
        rmSync(join(revisionDir, 'INSTALLATION_COMPLETE'));
        return { browsersPath };
      });

      when('[t0] browser.start is called', () => {
        const result = useThen('it nudges to install', () =>
          runWithBrowsersPath({
            cmd: 'browser.start --mode HEADLESS --session install-partial',
            browsersPath: scene.browsersPath,
          }),
        );

        then('it reads chromium as absent and names the cure', () => {
          expect(result.stderr).toContain(
            '✋ ConstraintError: chromium absent',
          );
          expect(result.stderr).toContain('rhx browser.install');
          expect(result.stderr).not.toContain(
            'a partial chromium must never launch',
          );
        });

        then('exit code is 2 (constraint)', () => {
          expect(result.exitCode).toBe(2);
        });

        then('output matches snapshot', () => {
          expect(
            asStableSnapshot(
              result.stderr.split(scene.browsersPath).join('$BROWSERS_PATH'),
            ),
          ).toMatchSnapshot();
        });
      });
    },
  );

  given('[case3c] --with-os-deps on a box where the human lacks root', () => {
    const scene = useBeforeAll(async () => {
      // .note = fake sudo + apt-get refuse as a non-root box would; no package is touched
      const fakeBin = genTempDir({ slug: 'bhrowser-no-root-bin' });
      const refusal = (input: { line: string; exitCode: number }) =>
        `#!/usr/bin/env bash\necho '${input.line}' >&2\nexit ${input.exitCode}\n`;
      writeFileSync(
        `${fakeBin}/sudo`,
        refusal({ line: 'sudo: a password is required', exitCode: 1 }),
        { mode: 0o755 },
      );
      writeFileSync(
        `${fakeBin}/apt-get`,
        refusal({
          line: 'E: Could not open lock file - open (13: Permission denied). are you root?',
          exitCode: 100,
        }),
        { mode: 0o755 },
      );
      return {
        fakeBin,
        browsersPath: genTempDir({ slug: 'bhrowser-no-root-cache' }),
      };
    });

    when('[t0] browser.install --with-os-deps is called', () => {
      const result = useThen('it fails loud', () =>
        skillAt({
          cmd: 'browser.install --with-os-deps',
          cwd: process.cwd(),
          env: {
            PATH: `${scene.fakeBin}:${process.env.PATH}`,
            PLAYWRIGHT_BROWSERS_PATH: scene.browsersPath,
            PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:1',
          },
        }),
      );

      then('output names root as the caller-fixable cause', () => {
        expect(result.stderr).toContain(
          '✋ ConstraintError: chromium os deps need root',
        );
        expect(result.stderr).toContain('run as a human with sudo');
        expect(result.stderr).toContain('rhx browser.install --with-os-deps');
      });

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given(
    '[case3e] --with-os-deps where root is in hand but the package manager fails',
    () => {
      const scene = useBeforeAll(async () => {
        // .note = fake sudo passes through; fake apt-get fails as a broken mirror would.
        //         no package is touched
        const fakeBin = genTempDir({ slug: 'bhrowser-deps-fail-bin' });
        writeFileSync(`${fakeBin}/sudo`, '#!/usr/bin/env bash\nexec "$@"\n', {
          mode: 0o755,
        });
        writeFileSync(
          `${fakeBin}/apt-get`,
          "#!/usr/bin/env bash\necho 'E: Unable to fetch some archives, maybe run apt-get update' >&2\nexit 100\n",
          { mode: 0o755 },
        );
        return {
          fakeBin,
          browsersPath: genTempDir({ slug: 'bhrowser-deps-fail-cache' }),
        };
      });

      when('[t0] browser.install --with-os-deps is called', () => {
        const result = useThen('it fails loud', () =>
          skillAt({
            cmd: 'browser.install --with-os-deps',
            cwd: process.cwd(),
            env: {
              PATH: `${scene.fakeBin}:${process.env.PATH}`,
              PLAYWRIGHT_BROWSERS_PATH: scene.browsersPath,
              PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:1',
            },
          }),
        );

        then('output names the package manager as the cause', () => {
          expect(result.stderr).toContain(
            '💥 MalfunctionError: chromium os deps install failed',
          );
          expect(result.stderr).toContain(
            '"cause":"E: Unable to fetch some archives, maybe run apt-get update"',
          );
          expect(result.stderr).toContain('fix its network / sources');
        });

        then('exit code is 1 (malfunction)', () => {
          expect(result.exitCode).toBe(1);
        });

        then('output matches snapshot', () => {
          expect(
            asStableSnapshot(
              result.stderr.split(scene.browsersPath).join('$BROWSERS_PATH'),
            ),
          ).toMatchSnapshot();
        });
      });
    },
  );

  given(
    '[case3f] the installer exits clean yet leaves no chromium binary',
    () => {
      const scene = useBeforeAll(async () => {
        // .note = a node shim fakes only the playwright installer call; every other
        //         node call passes through to the real node
        const fakeBin = genTempDir({ slug: 'bhrowser-hollow-install-bin' });
        writeFileSync(
          `${fakeBin}/node`,
          [
            '#!/usr/bin/env bash',
            'if [[ "${1:-}" == */playwright/cli.js && "${2:-}" == "install" ]]; then',
            "  echo 'fake installer: exited clean, wrote no binary'",
            '  exit 0',
            'fi',
            `exec ${process.execPath} "$@"`,
            '',
          ].join('\n'),
          { mode: 0o755 },
        );
        return {
          fakeBin,
          browsersPath: genTempDir({ slug: 'bhrowser-hollow-install-cache' }),
        };
      });

      when('[t0] browser.install is called', () => {
        const result = useThen('it fails loud', () =>
          skillAt({
            cmd: 'browser.install',
            cwd: process.cwd(),
            env: {
              PATH: `${scene.fakeBin}:${process.env.PATH}`,
              PLAYWRIGHT_BROWSERS_PATH: scene.browsersPath,
            },
          }),
        );

        then('output names the absent binary and the installer tail', () => {
          expect(result.stderr).toContain(
            '💥 MalfunctionError: chromium absent after install',
          );
          expect(result.stderr).toContain(
            '"tail":"fake installer: exited clean, wrote no binary"',
          );
        });

        then('the hint names a next step, not the same retry', () => {
          expect(result.stderr).toContain(`ls -la ${scene.browsersPath}`);
          expect(result.stderr).not.toMatch(/\n\s+rhx browser\.install\s*\n/);
        });

        then('exit code is 1 (malfunction)', () => {
          expect(result.exitCode).toBe(1);
        });

        then('output matches snapshot', () => {
          expect(
            asStableSnapshot(
              result.stderr.split(scene.browsersPath).join('$BROWSERS_PATH'),
            ),
          ).toMatchSnapshot();
        });
      });
    },
  );

  given('[case4] chromium present, but an os library absent', () => {
    const session = 'install-os-libs';
    const scene = useBeforeAll(async () => {
      const browsersPath = genTempDir({ slug: 'bhrowser-os-libs' });
      plantFakeChromium({
        browsersPath,
        stderr:
          'chrome: error while loading shared libraries: libnss3.so: cannot open shared object file: No such file or directory',
        exitCode: 127,
      });
      return { browsersPath };
    });

    when('[t0] browser.start is called', () => {
      const result = useThen('it names the absent library', () =>
        runWithBrowsersPath({
          cmd: `browser.start --mode HEADLESS --session ${session}`,
          browsersPath: scene.browsersPath,
        }),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output names the library and the root-needed cure', () => {
        expect(result.stderr).toContain('os libraries absent');
        expect(result.stderr).toContain('"absent":"libnss3.so"');
        expect(result.stderr).toContain('rhx browser.install --with-os-deps');
      });

      then('output matches snapshot', () => {
        expect(
          asStableSnapshot(
            result.stderr.split(scene.browsersPath).join('$BROWSERS_PATH'),
          ),
        ).toMatchSnapshot();
      });
    });
  });

  given('[case5] chromium dies at launch for another cause', () => {
    const session = 'install-launch-death';
    const scene = useBeforeAll(async () => {
      const browsersPath = genTempDir({ slug: 'bhrowser-launch-death' });
      plantFakeChromium({
        browsersPath,
        stderr: 'fake chromium: intentional launch failure',
        exitCode: 1,
      });
      return { browsersPath };
    });

    when('[t0] browser.start is called', () => {
      const result = useThen('it reports the malfunction', () =>
        runWithBrowsersPath({
          cmd: `browser.start --mode HEADLESS --session ${session}`,
          browsersPath: scene.browsersPath,
        }),
      );

      then('exit code is 1 (malfunction)', () => {
        expect(result.exitCode).toBe(1);
      });

      then('output carries the launch log tail and its path', () => {
        expect(result.stderr).toContain(
          '💥 MalfunctionError: chromium did not open its cdp port',
        );
        expect(result.stderr).toContain(
          'fake chromium: intentional launch failure',
        );
        expect(result.stderr).toContain('chromium.launch.log');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case6] --help', () => {
    when('[t0] browser.install is called with --help', () => {
      const result = useThen('shows help', () =>
        skillAt({ cmd: 'browser.install --help', cwd: process.cwd(), env: {} }),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output shows usage and the os deps flag', () => {
        expect(result.combined).toMatch(/usage:/i);
        expect(result.combined).toContain('--with-os-deps');
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.combined)).toMatchSnapshot();
      });
    });
  });
});
