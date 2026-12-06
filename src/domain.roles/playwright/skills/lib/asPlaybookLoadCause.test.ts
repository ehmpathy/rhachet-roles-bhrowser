import { given, then, when } from 'test-fns';

import { asPlaybookLoadCause } from './asPlaybookLoadCause';

/**
 * .what = unit tests for the playbook load cause extraction
 *
 * .why = the integration suite proves the whole error path; these cases pin the cause
 *        line against each input shape node / esbuild emit
 */
const TEST_CASES = [
  {
    description:
      'esbuild transform failure: skips the header, keeps the error line',
    given: {
      error: new Error(
        'Transform failed with 1 error:\n/x.play.ts:3:22: ERROR: Expected ")" but found ";"',
      ),
    },
    expect: {
      output: 'Error: /x.play.ts:3:22: ERROR: Expected ")" but found ";"',
    },
  },
  {
    description:
      'module not found: keeps the first line, drops the require stack',
    given: {
      error: new Error(
        "Cannot find module 'playwright'\nRequire stack:\n- /x.play.ts",
      ),
    },
    expect: { output: "Error: Cannot find module 'playwright'" },
  },
  {
    description:
      'module not found: a require stack path that holds "error" never wins',
    given: {
      error: new Error(
        "Cannot find module 'playwright'\nRequire stack:\n- /x/handle-error.play.ts",
      ),
    },
    expect: { output: "Error: Cannot find module 'playwright'" },
  },
  {
    description: 'a named error class keeps its own name, never doubled',
    given: { error: new TypeError('TypeError: page.goto is not a function') },
    expect: { output: 'TypeError: page.goto is not a function' },
  },
  {
    description: 'a thrown non-error value reads as an Error',
    given: { error: 'boom' },
    expect: { output: 'Error: boom' },
  },
  {
    description: 'an empty message names its absence',
    given: { error: new Error('') },
    expect: { output: 'Error: (no message)' },
  },
];

describe('asPlaybookLoadCause', () => {
  TEST_CASES.map((thisCase, index) =>
    given(`[case${index + 1}] ${thisCase.description}`, () => {
      when('[t0] the cause is extracted', () => {
        then('it names the expected cause line', () => {
          expect(asPlaybookLoadCause({ error: thisCase.given.error })).toEqual(
            thisCase.expect.output,
          );
        });
      });
    }),
  );
});
