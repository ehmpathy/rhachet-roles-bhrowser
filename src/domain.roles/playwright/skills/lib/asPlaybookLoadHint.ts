import { isPlaywrightValueImportFailure } from './isPlaywrightValueImportFailure';

/**
 * .what = get the hint lines for a playbook load failure
 * .why = one diagnosis per failure; a value import of playwright has its own cure
 */
export const asPlaybookLoadHint = (input: { cause: string }): string[] => {
  if (isPlaywrightValueImportFailure({ cause: input.cause }))
    return [
      "   hint: swap the value import for `import type { Page, Browser } from 'playwright'` (page + browser arrive as args), then retry:",
    ];
  return [
    '   hint: the defect is in the playbook file, not in bhrowser. fix it, then retry:',
  ];
};
