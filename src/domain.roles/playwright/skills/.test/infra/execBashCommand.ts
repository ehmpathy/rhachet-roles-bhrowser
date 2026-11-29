import { spawnSync } from 'child_process';
import { MalfunctionError } from 'helpful-errors';

import { asErrnoCode } from './asErrnoCode';

// the bound on one command; a skill's own waits cap well under it
const COMMAND_TIMEOUT_MS = 300_000;

/**
 * .what = run a bash command under the given env; return its streams and exit code
 * .why = one place for the spawn, its bound, its spawn-error guard, and the result shape
 * .note = spawnSync blocks the event loop, so a jest timeout cannot fire on a hung skill; this bound does
 */
export const execBashCommand = (input: {
  cmd: string;
  env: NodeJS.ProcessEnv;
}): { stdout: string; stderr: string; combined: string; exitCode: number } => {
  const result = spawnSync('bash', ['-c', input.cmd], {
    encoding: 'utf-8',
    env: input.env,
    timeout: COMMAND_TIMEOUT_MS,
  });

  // the bound fired: the command hung
  if (result.error && asErrnoCode(result.error) === 'ETIMEDOUT')
    throw new MalfunctionError('command timed out', {
      command: input.cmd,
      timeoutMs: COMMAND_TIMEOUT_MS,
      stderr: result.stderr,
      hint: 'the command hung; run it by hand to see where it waits',
    });

  // spawn failed - infrastructure malfunction
  if (result.error)
    throw new MalfunctionError('spawn failed', {
      error: result.error.message,
      code: asErrnoCode(result.error),
      hint: 'check if bash and required commands are available',
    });

  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  return {
    stdout,
    stderr,
    combined: `${stdout}${stderr}`,
    exitCode: result.status ?? 1,
  };
};
