import { ConstraintError, MalfunctionError } from 'helpful-errors';
import { genTempDir, getError, given, then, when } from 'test-fns';

import * as fs from 'node:fs';
import * as path from 'node:path';
import { genFakeHostScreen, waitUntil } from './display';

/**
 * .what = the fail-loud paths of the fake host screen, which every display test rides on
 * .why = a seat with no Xvfb must fail loud with the fix, never skip and never crash on an
 *        unhandled spawn error; a host that already exited must stop clean, so its teardown
 *        never masks the error a caller raises after it
 */
describe('genFakeHostScreen (integration)', () => {
  given('[case1] a seat with bash but no Xvfb on PATH', () => {
    when('[t0] the fake host starts', () => {
      then('it fails loud with a ConstraintError that names the install', async () => {
        const binDir = genTempDir({ slug: 'fake-host-no-xvfb' });
        fs.symlinkSync('/bin/bash', path.join(binDir, 'bash'));

        const error = await getError(
          genFakeHostScreen({ env: { ...process.env, PATH: binDir } }),
        );
        expect(error).toBeInstanceOf(ConstraintError);
        expect(error.message).toContain(
          'Xvfb not found; the fake host screen cannot start',
        );
        expect(error.message).toContain('sudo apt-get install xvfb');
        expect(error.message).toMatchSnapshot();
      });
    });
  });

  given('[case2] a seat where the Xvfb probe cannot run, with no bash on PATH', () => {
    when('[t0] the fake host starts', () => {
      then('it fails loud with a MalfunctionError that blames the probe, not Xvfb', async () => {
        const binDir = genTempDir({ slug: 'fake-host-no-bash' });

        const error = await getError(
          genFakeHostScreen({ env: { ...process.env, PATH: binDir } }),
        );
        expect(error).toBeInstanceOf(MalfunctionError);
        expect(error.message).toContain('the probe for Xvfb could not run');
        expect(error.message).not.toContain('Xvfb not found');
        // the cause text comes from the runtime, so the snapshot masks it; the header and the hint are ours
        expect(error.message).toContain('ENOENT');
        expect(
          error.message.replace(/"error": ".*"/, '"error": "<cause>"'),
        ).toMatchSnapshot();
      });
    });
  });

  given('[case3] a fake host that already exited', () => {
    when('[t0] its stop runs a second time', () => {
      then('the stop returns clean', async () => {
        const host = await genFakeHostScreen();
        const socket = `/tmp/.X11-unix/X${host.display.slice(1)}`;
        host.stop();
        await waitUntil(() => !fs.existsSync(socket));

        expect(() => host.stop()).not.toThrow();
      });
    });
  });
});
