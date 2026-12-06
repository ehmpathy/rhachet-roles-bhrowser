/**
 * .what = classify a failed chromium install as a cache fault or a network fault
 * .why = each names a different cure (move the cache vs fix the network); an errno word alone
 *        misleads, since `connect EACCES 1.2.3.4:443` is an egress block, not a cache fault
 */
import * as fs from 'fs';

import { getCliArg } from './shared';

// errnos that name a filesystem fault when they ride a file operation
const FS_ERRNO = /\b(EACCES|EPERM|EROFS|ENOSPC)\b/;

// words that mark the errno line as a socket operation, never a file one
const SOCKET_OP = /\b(connect|getaddrinfo|socket|listen|bind)\b/i;

/**
 * .what = check if one installer log line names a filesystem fault
 * .why = an fs errno on a socket line is a network fault in disguise
 */
const isFsFaultLine = (input: { line: string }): boolean =>
  FS_ERRNO.test(input.line) && !SOCKET_OP.test(input.line);

/**
 * .what = classify the failure: state first, then the log text
 * .why = an unwritable cache is a cache fault whatever the log says; past that, only an fs
 *        errno on a file operation is a cache fault, and all else is the network
 */
export const asInstallFailureKind = (input: {
  log: string;
  cacheWritable: boolean;
}): 'fs' | 'net' => {
  if (!input.cacheWritable) return 'fs';
  const hasFsFaultLine = input.log
    .split('\n')
    .some((line) => isFsFaultLine({ line }));
  return hasFsFaultLine ? 'fs' : 'net';
};

// cli entry point: invoke when run directly via tsx
// usage: tsx asInstallFailureKind.ts --log PATH --cacheWritable true|false
if (require.main === module) {
  const args = process.argv.slice(2);
  const logPath = getCliArg({ args, name: 'log' });
  const cacheWritable = getCliArg({ args, name: 'cacheWritable' });
  if (!logPath || (cacheWritable !== 'true' && cacheWritable !== 'false')) {
    console.error(
      'usage: tsx asInstallFailureKind.ts --log PATH --cacheWritable true|false',
    );
    process.exit(2);
  }
  process.stdout.write(
    asInstallFailureKind({
      log: fs.readFileSync(logPath, 'utf-8'),
      cacheWritable: cacheWritable === 'true',
    }),
  );
}
