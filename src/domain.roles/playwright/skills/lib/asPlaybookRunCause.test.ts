import { given, then, when } from 'test-fns';

import { asPlaybookRunCause } from './asPlaybookRunCause';

/**
 * .what = unit tests for the playbook run cause summary
 *
 * .why = the selector a playwright call waited on sits in its call log, under the
 *        message; these cases pin that the summary keeps it
 */

// named transformer: build an error with a chosen class name, as playwright throws
const asNamedError = (input: { name: string; message: string }): Error => {
  const error = new Error(input.message);
  error.name = input.name;
  return error;
};

const TEST_CASES = [
  {
    description: 'a selector miss keeps the message and the call log entries',
    given: {
      error: asNamedError({
        name: 'TimeoutError',
        message:
          "page.click: Timeout 200ms exceeded.\nCall log:\n  - waiting for locator('#no-such-surfboard')\n",
      }),
    },
    expect: {
      output:
        "TimeoutError: page.click: Timeout 200ms exceeded. | waiting for locator('#no-such-surfboard')",
    },
  },
  {
    description: 'a long call log keeps only its first three entries',
    given: {
      error: asNamedError({
        name: 'TimeoutError',
        message:
          'page.goto: Timeout exceeded.\nCall log:\n  - one\n  - two\n  - three\n  - four',
      }),
    },
    expect: {
      output: 'TimeoutError: page.goto: Timeout exceeded. | one | two | three',
    },
  },
  {
    description: 'terminal color codes never reach the summary',
    given: {
      error: new Error('\u001b[31mred wave\u001b[39m'),
    },
    expect: { output: 'Error: red wave' },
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

describe('asPlaybookRunCause', () => {
  TEST_CASES.map((thisCase, index) =>
    given(`[case${index + 1}] ${thisCase.description}`, () => {
      when('[t0] the cause is summarized', () => {
        then('it names the expected summary', () => {
          expect(asPlaybookRunCause({ error: thisCase.given.error })).toEqual(
            thisCase.expect.output,
          );
        });
      });
    }),
  );
});
