import { given, then, when } from 'test-fns';

import { asPlaybookLoadHint } from './asPlaybookLoadHint';

/**
 * .what = unit tests for the playbook load hint
 *
 * .why = each failure gets exactly one diagnosis: the `import type` cure for a value
 *        import of playwright, else a pointer at the playbook file
 */
const TEST_CASES = [
  {
    description: 'a value import of playwright gets the import type cure',
    given: { cause: "Error: Cannot find module 'playwright'" },
    expect: {
      contains:
        "swap the value import for `import type { Page, Browser } from 'playwright'`",
      lines: 1,
    },
  },
  {
    description: 'any other load failure points at the playbook file',
    given: { cause: 'Error: /x.play.ts:3:22: ERROR: Expected ")"' },
    expect: { contains: 'the defect is in the playbook file', lines: 1 },
  },
];

describe('asPlaybookLoadHint', () => {
  TEST_CASES.map((thisCase, index) =>
    given(`[case${index + 1}] ${thisCase.description}`, () => {
      when('[t0] the hint is composed', () => {
        then('it carries the expected diagnosis', () => {
          const hint = asPlaybookLoadHint({ cause: thisCase.given.cause });
          expect(hint.join('\n')).toContain(thisCase.expect.contains);
        });
        then('it holds the expected line count', () => {
          const hint = asPlaybookLoadHint({ cause: thisCase.given.cause });
          expect(hint).toHaveLength(thisCase.expect.lines);
        });
      });
    }),
  );
});
