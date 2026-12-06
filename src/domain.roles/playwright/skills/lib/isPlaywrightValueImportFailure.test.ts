import { given, then, when } from 'test-fns';

import { isPlaywrightValueImportFailure } from './isPlaywrightValueImportFailure';

/**
 * .what = unit tests for the playwright value-import diagnosis
 *
 * .why = the `import type` hint is only the cure when playwright itself is the absent
 *        package; a peer such as playwright-extra must never match (clamped edge case)
 */
const TEST_CASES = [
  {
    description: 'cjs: cannot find module playwright',
    given: { cause: "Error: Cannot find module 'playwright'" },
    expect: { output: true },
  },
  {
    description: 'esm: cannot find package playwright',
    given: {
      cause:
        'Error [ERR_MODULE_NOT_FOUND]: Cannot find package "playwright" imported from /x.play.ts',
    },
    expect: { output: true },
  },
  {
    description:
      'a peer package whose name starts with playwright is not playwright',
    given: { cause: "Error: Cannot find module 'playwright-extra'" },
    expect: { output: false },
  },
  {
    description: 'an unrelated absent module',
    given: { cause: "Error: Cannot find module 'lodash'" },
    expect: { output: false },
  },
  {
    description: 'a syntax defect',
    given: { cause: 'Error: /x.play.ts:3:22: ERROR: Expected ")"' },
    expect: { output: false },
  },
];

describe('isPlaywrightValueImportFailure', () => {
  TEST_CASES.map((thisCase, index) =>
    given(`[case${index + 1}] ${thisCase.description}`, () => {
      when('[t0] the cause is checked', () => {
        then('it reads as the expected verdict', () => {
          expect(
            isPlaywrightValueImportFailure({ cause: thisCase.given.cause }),
          ).toEqual(thisCase.expect.output);
        });
      });
    }),
  );
});
