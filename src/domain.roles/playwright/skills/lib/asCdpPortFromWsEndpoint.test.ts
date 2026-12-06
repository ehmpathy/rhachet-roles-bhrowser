import { given, then, when } from 'test-fns';

import { asCdpPortFromWsEndpoint } from './asCdpPortFromWsEndpoint';

/**
 * .what = unit tests for the cdp port extraction
 *
 * .why = describe prints this port beside tree + session; each endpoint shape must map
 *        to its port, or to null when no port is named
 */
const TEST_CASES = [
  {
    description: 'ws endpoint with a port',
    given: { wsEndpoint: 'ws://127.0.0.1:9222/devtools/browser/abc' },
    expect: { output: '9222' },
  },
  {
    description: 'wss endpoint with a port',
    given: { wsEndpoint: 'wss://cdp.example.com:443/devtools/browser/abc' },
    expect: { output: '443' },
  },
  {
    description: 'endpoint with no port',
    given: { wsEndpoint: 'ws://localhost/devtools/browser/abc' },
    expect: { output: null },
  },
  {
    description: 'empty endpoint',
    given: { wsEndpoint: '' },
    expect: { output: null },
  },
];

describe('asCdpPortFromWsEndpoint', () => {
  TEST_CASES.map((thisCase, index) =>
    given(`[case${index + 1}] ${thisCase.description}`, () => {
      when('[t0] the port is extracted', () => {
        then('it names the expected port, or null', () => {
          expect(
            asCdpPortFromWsEndpoint({ wsEndpoint: thisCase.given.wsEndpoint }),
          ).toEqual(thisCase.expect.output);
        });
      });
    }),
  );
});
