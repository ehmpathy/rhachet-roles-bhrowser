import { chromium } from 'playwright';
import { genTempDir, given, then, useBeforeAll, useThen, when } from 'test-fns';

import { spawn } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import {
  asStableSnapshot,
  type RhxResult,
  skillAt,
} from './.test/infra/browser';

/**
 * .what = integration tests for the per-tree browser namespace
 *
 * .why = peer git trees on one box must never share a browser, and
 *        every cwd inside one tree must find that tree's browser
 */

// named transformer: get the cdp port a skill printed
const asPortFromOutput = (input: { output: string }): number | null => {
  const found = input.output.match(/port: (\d+)/);
  return found ? Number(found[1]) : null;
};

// named communicator: run a skill in a tree, with the default <tree>/.cache namespace
const runInTree = (input: { cwd: string; cmd: string }): RhxResult =>
  skillAt({ cmd: input.cmd, cwd: input.cwd, env: { BHROWSER_CACHE_ROOT: '' } });

// named communicator: open a foreign tcp listener on a port
const holdPort = async (input: { port: number }): Promise<Server> =>
  new Promise((done, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(input.port, '127.0.0.1', () => done(server));
  });

// named transformer: get the pid that chromium's SingletonLock names as the profile holder
// .note = the lock is a symlink to "host-pid", a target that never exists, so read the
//         link itself; existsSync would follow it and always say absent
const asHolderPid = (input: { profileDir: string }): number | null => {
  const lockFile = join(input.profileDir, 'SingletonLock');
  if (!lstatSync(lockFile, { throwIfNoEntry: false })?.isSymbolicLink())
    return null;
  const found = readlinkSync(lockFile).match(/-(\d+)$/);
  return found ? Number(found[1]) : null;
};

// named transformer: check if a pid still lives
// .note = a zombie has exited; it waits only on this test process to reap it
const isPidAlive = (input: { pid: number }): boolean => {
  const statLine = existsSync(`/proc/${input.pid}/stat`)
    ? readFileSync(`/proc/${input.pid}/stat`, 'utf8')
    : '';
  const state = statLine.split(') ').pop()?.split(' ')[0];
  return statLine.length > 0 && state !== 'Z';
};

// named communicator: wait until a condition holds, or fail loud after 10s
const awaitCondition = async (input: {
  check: () => boolean;
  label: string;
}): Promise<void> => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (input.check()) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`condition never held within 10s: ${input.label}`);
};

// named communicator: wait for a pid to exit
const awaitPidExit = (input: { pid: number }): Promise<void> =>
  awaitCondition({
    check: () => !isPidAlive({ pid: input.pid }),
    label: `pid ${input.pid} exits`,
  });

// named communicator: wait for chromium to take its profile lock
const awaitProfileHolder = (input: { profileDir: string }): Promise<void> =>
  awaitCondition({
    check: () => asHolderPid({ profileDir: input.profileDir }) !== null,
    label: `a holder locks ${input.profileDir}`,
  });

describe('browser namespace', () => {
  given('[case1] two git trees on one box', () => {
    const scene = useBeforeAll(async () => {
      const treeA = genTempDir({ slug: 'bhrowser-tree-a', git: true });
      const treeB = genTempDir({ slug: 'bhrowser-tree-b', git: true });
      const subdirA = join(treeA, 'src', 'deep');
      mkdirSync(subdirA, { recursive: true });
      return {
        treeA,
        treeB,
        subdirA,
        rootA: realpathSync(treeA),
        rootB: realpathSync(treeB),
      };
    });

    afterAll(() => {
      runInTree({ cwd: scene.treeA, cmd: 'browser.stop' });
      runInTree({ cwd: scene.treeA, cmd: 'browser.stop --session peer' });
      runInTree({ cwd: scene.treeB, cmd: 'browser.stop' });
    });

    when('[t0] each tree starts its default browser', () => {
      const startA = useThen('tree a starts', () =>
        runInTree({ cwd: scene.treeA, cmd: 'browser.start --mode HEADLESS' }),
      );
      const startB = useThen('tree b starts', () =>
        runInTree({ cwd: scene.treeB, cmd: 'browser.start --mode HEADLESS' }),
      );

      then('both exit 0', () => {
        expect(startA.exitCode).toBe(0);
        expect(startB.exitCode).toBe(0);
      });

      then('each output names its own tree', () => {
        expect(startA.stdout).toContain(`tree: ${scene.rootA}`);
        expect(startB.stdout).toContain(`tree: ${scene.rootB}`);
      });

      then('each tree holds its own state file', () => {
        expect(
          existsSync(join(scene.rootA, '.cache/browser.default/ws-endpoint')),
        ).toBe(true);
        expect(
          existsSync(join(scene.rootB, '.cache/browser.default/ws-endpoint')),
        ).toBe(true);
      });

      then(
        'each session dir ignores itself, so no profile lands in a commit',
        () => {
          expect(
            readFileSync(
              join(scene.rootA, '.cache/browser.default/.gitignore'),
              'utf8',
            ).trim(),
          ).toEqual('*');
        },
      );

      then('the two trees bind different ports', () => {
        const portA = asPortFromOutput({ output: startA.stdout });
        const portB = asPortFromOutput({ output: startB.stdout });
        expect(portA).not.toBeNull();
        expect(portB).not.toBeNull();
        expect(portA).not.toEqual(portB);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(startA.stdout)).toMatchSnapshot();
      });
    });

    when('[t1] a start runs again from a subdir of tree a', () => {
      const result = useThen('it finds tree a browser', () =>
        runInTree({ cwd: scene.subdirA, cmd: 'browser.start --mode HEADLESS' }),
      );

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('output names the live browser of tree a', () => {
        expect(result.stderr).toContain('browser already active');
        expect(result.stderr).toContain(`"tree":"${scene.rootA}"`);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });

    when('[t2] tree b describes its browser', () => {
      const result = useThen('describe succeeds', () =>
        runInTree({ cwd: scene.treeB, cmd: 'browser.describe' }),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then('output names tree b, never tree a', () => {
        expect(result.stdout).toContain(`tree: ${scene.rootB}`);
        expect(result.stdout).not.toContain(scene.rootA);
      });
    });

    when('[t2b] tree b describes under an ambient endpoint of tree a', () => {
      const attempt = useThen('describe succeeds', () => {
        const endpointA = readFileSync(
          join(scene.rootA, '.cache/browser.default/ws-endpoint'),
          'utf8',
        ).trim();
        const described = skillAt({
          cmd: 'browser.describe',
          cwd: scene.treeB,
          env: { BHROWSER_CACHE_ROOT: '', BROWSER_WS_ENDPOINT: endpointA },
        });
        const describedA = runInTree({
          cwd: scene.treeA,
          cmd: 'browser.describe',
        });
        return { described, describedA };
      });

      then('it drives tree b own browser, never tree a', () => {
        expect(attempt.described.exitCode).toBe(0);
        expect(attempt.described.stdout).toContain(`tree: ${scene.rootB}`);
        expect(
          asPortFromOutput({ output: attempt.described.stdout }),
        ).not.toEqual(asPortFromOutput({ output: attempt.describedA.stdout }));
      });
    });

    when('[t3] a peer session starts inside tree a', () => {
      const result = useThen('peer starts', () =>
        runInTree({
          cwd: scene.treeA,
          cmd: 'browser.start --mode HEADLESS --session peer',
        }),
      );
      const describeDefault = useThen('default still answers', () =>
        runInTree({ cwd: scene.treeA, cmd: 'browser.describe' }),
      );

      then('the peer starts beside the default browser', () => {
        expect(result.exitCode).toBe(0);
        expect(result.stdout).toContain('session: peer');
        expect(describeDefault.exitCode).toBe(0);
      });

      then('the peer binds its own port', () => {
        expect(asPortFromOutput({ output: result.stdout })).not.toEqual(
          asPortFromOutput({ output: describeDefault.stdout }),
        );
      });
    });
  });

  given('[case2] a foreign process holds the derived port', () => {
    const scene = useBeforeAll(async () => {
      const tree = genTempDir({ slug: 'bhrowser-tree-walk', git: true });

      // learn the namespace's port, then free it
      const first = runInTree({
        cwd: tree,
        cmd: 'browser.start --mode HEADLESS',
      });
      const portFirst = asPortFromOutput({ output: first.stdout });
      runInTree({ cwd: tree, cmd: 'browser.stop' });
      if (portFirst === null)
        throw new Error(`first start bound no port: ${first.combined}`);

      // a foreign listener takes that port
      const foreign = await holdPort({ port: portFirst });
      return { tree, root: realpathSync(tree), portFirst, foreign };
    });

    afterAll(() => {
      runInTree({ cwd: scene.tree, cmd: 'browser.stop' });
      scene.foreign.close();
    });

    when('[t0] the tree starts its browser', () => {
      const result = useThen('start succeeds', () =>
        runInTree({ cwd: scene.tree, cmd: 'browser.start --mode HEADLESS' }),
      );
      const describe = useThen('describe finds it', () =>
        runInTree({ cwd: scene.tree, cmd: 'browser.describe' }),
      );

      then('start walks past the held port', () => {
        expect(result.exitCode).toBe(0);
        expect(asPortFromOutput({ output: result.stdout })).not.toEqual(
          scene.portFirst,
        );
      });

      then('the state file records the walked port', () => {
        const wsEndpoint = readFileSync(
          join(scene.root, '.cache/browser.default/ws-endpoint'),
          'utf-8',
        );
        expect(wsEndpoint).toContain(
          `:${asPortFromOutput({ output: result.stdout })}/`,
        );
      });

      then(
        'describe finds the walked browser, not the foreign listener',
        () => {
          expect(describe.exitCode).toBe(0);
          expect(asPortFromOutput({ output: describe.stdout })).toEqual(
            asPortFromOutput({ output: result.stdout }),
          );
        },
      );
    });
  });

  given('[case2b] foreign processes hold every port the walk may try', () => {
    const scene = useBeforeAll(async () => {
      const tree = genTempDir({ slug: 'bhrowser-tree-full', git: true });

      // learn the namespace's derived port, then free it
      const first = runInTree({
        cwd: tree,
        cmd: 'browser.start --mode HEADLESS',
      });
      const portFirst = asPortFromOutput({ output: first.stdout });
      runInTree({ cwd: tree, cmd: 'browser.stop' });
      if (portFirst === null)
        throw new Error(`first start bound no port: ${first.combined}`);

      // hold the whole walk: the derived port and the 99 after it, wrapped in 9222-9999
      // .note = a port another process already holds stays held, so its listen may fail
      const ports = Array.from(
        { length: 100 },
        (_, offset) => 9222 + ((portFirst - 9222 + offset) % 778),
      );
      const servers = await Promise.all(
        ports.map((port) => holdPort({ port }).catch(() => null)),
      );
      return { tree, root: realpathSync(tree), portFirst, servers };
    });

    afterAll(() => {
      runInTree({ cwd: scene.tree, cmd: 'browser.stop' });
      scene.servers.forEach((server) => {
        server?.close();
      });
    });

    when('[t0] the tree starts its browser', () => {
      const result = useThen('start is refused', () =>
        runInTree({ cwd: scene.tree, cmd: 'browser.start --mode HEADLESS' }),
      );

      then('it exits 2 and names the walk it tried', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain('✋ ConstraintError: no free cdp port');
        expect(result.stderr).toContain(
          `"derived":${scene.portFirst},"walked":100`,
        );
      });

      then('the hint names browser.stop', () => {
        expect(result.stderr).toContain('rhx browser.stop');
      });

      then('no state file is written', () => {
        expect(
          existsSync(join(scene.root, '.cache/browser.default/ws-endpoint')),
        ).toBe(false);
      });

      then('the refusal matches its snapshot', () => {
        expect(
          asStableSnapshot(
            result.stderr.split(String(scene.portFirst)).join('$PORT_DERIVED'),
          ),
        ).toMatchSnapshot();
      });
    });
  });

  given('[case3] a cwd outside any git tree', () => {
    const scene = useBeforeAll(async () => ({
      dir: realpathSync(genTempDir({ slug: 'bhrowser-no-git' })),
    }));

    // .note = stop prints its namespace even with no browser alive, so it reads the root bare
    when('[t0] stop runs there', () => {
      const result = useThen('stop runs', () =>
        runInTree({ cwd: scene.dir, cmd: 'browser.stop' }),
      );

      then('the namespace root is the physical cwd', () => {
        expect(result.stdout).toContain(`tree: ${scene.dir}`);
        expect(result.exitCode).toBe(0);
      });
    });
  });

  given('[case3b] a state file that outlives its browser', () => {
    const scene = useBeforeAll(async () => {
      const tree = genTempDir({ slug: 'bhrowser-tree-stale', git: true });
      const root = realpathSync(tree);
      const start = runInTree({
        cwd: tree,
        cmd: 'browser.start --mode HEADLESS',
      });
      const holderPid = asHolderPid({
        profileDir: join(root, '.cache/browser.default/profile'),
      });
      if (holderPid === null)
        throw new Error(`start left no profile holder: ${start.combined}`);

      // the browser dies hard, as a crash or a closed window would; the state file stays
      process.kill(holderPid, 'SIGKILL');
      await awaitPidExit({ pid: holderPid });
      return { tree, root };
    });

    afterAll(() => {
      runInTree({ cwd: scene.tree, cmd: 'browser.stop' });
    });

    when('[t0] describe runs after the browser died', () => {
      const stateFileBefore = useThen('the stale state file is there', () => ({
        present: existsSync(
          join(scene.root, '.cache/browser.default/ws-endpoint'),
        ),
      }));
      const result = useThen('describe fails', () =>
        runInTree({ cwd: scene.tree, cmd: 'browser.describe' }),
      );

      then('the state file was stale before the call', () => {
        expect(stateFileBefore.present).toBe(true);
      });

      then('exit code is 2 (constraint)', () => {
        expect(result.exitCode).toBe(2);
      });

      then(
        'output says no browser, names the tree, and the start to run',
        () => {
          expect(result.stderr).toContain(
            '✋ ConstraintError: no browser found',
          );
          expect(result.stderr).toContain(`"tree":"${scene.root}"`);
          expect(result.stderr).toContain(
            'rhx browser.start --session default',
          );
        },
      );

      then('the stale state file is removed', () => {
        expect(
          existsSync(join(scene.root, '.cache/browser.default/ws-endpoint')),
        ).toBe(false);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given(
    '[case3c] a live 0.1.x browser, its profile named relative to the tree',
    () => {
      const scene = useBeforeAll(async () => {
        const tree = genTempDir({ slug: 'bhrowser-tree-legacy', git: true });
        const root = realpathSync(tree);
        const profileRelative = '.cache/browser.default/profile';
        mkdirSync(join(root, profileRelative), { recursive: true });

        // launch chromium as 0.1.x did: from the tree root, with a relative profile path
        const legacy = spawn(
          chromium.executablePath(),
          [
            '--headless',
            '--no-sandbox',
            '--remote-debugging-port=0',
            `--user-data-dir=${profileRelative}`,
            'about:blank',
          ],
          { cwd: root, detached: true, stdio: 'ignore' },
        );
        legacy.unref();
        if (legacy.pid === undefined)
          throw new Error('the legacy chromium did not spawn');
        await awaitProfileHolder({ profileDir: join(root, profileRelative) });
        return { tree, root, legacyPid: legacy.pid };
      });

      afterAll(() => {
        runInTree({ cwd: scene.tree, cmd: 'browser.stop' });
        if (isPidAlive({ pid: scene.legacyPid }))
          process.kill(scene.legacyPid, 'SIGKILL');
      });

      when('[t0] browser.start --refresh runs in that tree', () => {
        const result = useThen('start succeeds', () =>
          runInTree({
            cwd: scene.tree,
            cmd: 'browser.start --mode HEADLESS --refresh',
          }),
        );

        then('the start succeeds with a browser of its own', () => {
          expect(result.exitCode).toBe(0);
          expect(result.stdout).toContain(`tree: ${scene.root}`);
        });

        then('the 0.1.x browser is reaped, never handed off to', () => {
          expect(isPidAlive({ pid: scene.legacyPid })).toBe(false);
        });

        then('describe finds the new browser', () => {
          const describe = runInTree({
            cwd: scene.tree,
            cmd: 'browser.describe',
          });
          expect(describe.exitCode).toBe(0);
        });
      });
    },
  );

  given('[case3d] a session saved into a tree with no session dir yet', () => {
    const scene = useBeforeAll(async () => {
      const tree = genTempDir({ slug: 'bhrowser-tree-saved', git: true });
      const root = realpathSync(tree);
      const sourceFile = join(root, 'state.json');
      writeFileSync(sourceFile, JSON.stringify({ cookies: [], origins: [] }));
      return { tree, root, sourceFile };
    });

    when('[t0] browser.session set copies a state file in', () => {
      const result = useThen('set succeeds', () =>
        runInTree({
          cwd: scene.tree,
          cmd: `browser.session set --session saved --from ${scene.sourceFile}`,
        }),
      );

      then('exit code is 0', () => {
        expect(result.exitCode).toBe(0);
      });

      then(
        'the session dir ignores itself, so cookies never land in a commit',
        () => {
          expect(
            readFileSync(
              join(scene.root, '.cache/browser.saved/.gitignore'),
              'utf8',
            ).trim(),
          ).toEqual('*');
        },
      );
    });
  });

  given('[case4] a git repo that git cannot read', () => {
    const scene = useBeforeAll(async () => {
      const dir = realpathSync(
        genTempDir({ slug: 'bhrowser-broken-git', git: true }),
      );
      writeFileSync(join(dir, '.git/config'), '[[[ not a config\n');
      return { dir };
    });

    when('[t0] describe runs there', () => {
      const result = useThen('describe fails', () =>
        runInTree({ cwd: scene.dir, cmd: 'browser.describe' }),
      );

      then('it names the broken repo, never falls back to the cwd', () => {
        expect(result.stderr).toContain(
          '💥 MalfunctionError: git could not name the tree root',
        );
        expect(result.stderr).toContain('bad config');
        expect(result.stdout).not.toContain('tree:');
      });

      then('exit code is 1 (malfunction)', () => {
        expect(result.exitCode).toBe(1);
      });

      then('output matches snapshot', () => {
        expect(
          asStableSnapshot(result.stderr.split(scene.dir).join('$DIR')),
        ).toMatchSnapshot();
      });
    });
  });

  given('[case4c] a linked worktree whose .git points nowhere', () => {
    const scene = useBeforeAll(async () => {
      const dir = realpathSync(genTempDir({ slug: 'bhrowser-stale-worktree' }));
      // a worktree whose main repo moved or was pruned: git says "not a git repository: <path>"
      writeFileSync(
        join(dir, '.git'),
        `gitdir: ${join(dir, 'gone/.git/worktrees/x')}\n`,
      );
      return { dir };
    });

    when('[t0] stop runs there', () => {
      const result = useThen('stop fails', () =>
        runInTree({ cwd: scene.dir, cmd: 'browser.stop' }),
      );

      then(
        'it names the broken repo, never keys the browser on the cwd',
        () => {
          expect(result.stderr).toContain(
            '💥 MalfunctionError: git could not name the tree root',
          );
          expect(result.stdout).not.toContain('tree:');
        },
      );

      then('exit code is 1 (malfunction)', () => {
        expect(result.exitCode).toBe(1);
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  given('[case4b] a git repo another user owns', () => {
    const scene = useBeforeAll(async () => {
      const dir = realpathSync(
        genTempDir({ slug: 'bhrowser-foreign-git', git: true }),
      );
      return { dir };
    });

    when('[t0] describe runs there', () => {
      const result = useThen('describe fails', () =>
        skillAt({
          cmd: 'browser.describe',
          cwd: scene.dir,
          // git's own test hook: read every repo as owned by another user
          env: {
            BHROWSER_CACHE_ROOT: '',
            GIT_TEST_ASSUME_DIFFERENT_OWNER: '1',
          },
        }),
      );

      then('exit code is 2 (the caller trusts the repo)', () => {
        expect(result.exitCode).toBe(2);
      });

      then('it names the cure: trust the repo once', () => {
        expect(result.stderr).toContain(
          '✋ ConstraintError: git refuses a repo another user owns',
        );
        expect(result.stderr).toContain(
          `git config --global --add safe.directory '${scene.dir}'`,
        );
        expect(result.stdout).not.toContain('tree:');
      });

      then('output matches snapshot', () => {
        expect(
          asStableSnapshot(result.stderr.split(scene.dir).join('$DIR')),
        ).toMatchSnapshot();
      });
    });
  });
});
