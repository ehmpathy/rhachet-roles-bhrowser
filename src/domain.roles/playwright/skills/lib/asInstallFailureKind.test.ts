import { given, then, when } from 'test-fns';

import { asInstallFailureKind } from './asInstallFailureKind';

const TEST_CASES = [
  {
    description: 'an unwritable cache is a cache fault, whatever the log says',
    given: {
      log: 'Error: connect ECONNREFUSED 127.0.0.1:1',
      cacheWritable: false,
    },
    expect: { kind: 'fs' },
  },
  {
    description: 'an EACCES on a file write is a cache fault',
    given: {
      log: "Error: EACCES: permission denied, mkdir '/cache/chromium-1217'",
      cacheWritable: true,
    },
    expect: { kind: 'fs' },
  },
  {
    description: 'a full disk is a cache fault',
    given: {
      log: 'Error: ENOSPC: no space left on device, write',
      cacheWritable: true,
    },
    expect: { kind: 'fs' },
  },
  {
    description:
      'an EACCES on a socket connect is a network fault (egress block)',
    given: { log: 'Error: connect EACCES 1.2.3.4:443', cacheWritable: true },
    expect: { kind: 'net' },
  },
  {
    description: 'a refused connection is a network fault',
    given: {
      log: 'Error: connect ECONNREFUSED 127.0.0.1:1\nDownload failure',
      cacheWritable: true,
    },
    expect: { kind: 'net' },
  },
  {
    description: 'a dns miss is a network fault',
    given: {
      log: 'Error: getaddrinfo ENOTFOUND cdn.playwright.dev',
      cacheWritable: true,
    },
    expect: { kind: 'net' },
  },
];

describe('asInstallFailureKind', () => {
  TEST_CASES.map((thisCase, index) =>
    given(`[case${index + 1}] ${thisCase.description}`, () => {
      when('[t0] the failure is classified', () => {
        then('it names the expected kind', () => {
          expect(asInstallFailureKind(thisCase.given)).toEqual(
            thisCase.expect.kind,
          );
        });
      });
    }),
  );
});
