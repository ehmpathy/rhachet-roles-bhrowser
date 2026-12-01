import { given, then, when } from 'test-fns';

import { asPlaybookModuleUrl } from './shared';

const TEST_CASES = [
  {
    description:
      'a cwd-relative path with no ./ (read as a package name by import) becomes a file url under cwd',
    given: {
      playbook: '.temp/.cache/test-playbooks/goto-blank.play.ts',
      cwd: '/repo',
    },
    expect: {
      output: 'file:///repo/.temp/.cache/test-playbooks/goto-blank.play.ts',
    },
  },
  {
    description: 'a ./ relative path becomes a file url under cwd',
    given: { playbook: './plays/login.play.ts', cwd: '/repo' },
    expect: { output: 'file:///repo/plays/login.play.ts' },
  },
  {
    description:
      'an absolute path keeps its own location, never re-anchored at cwd',
    given: { playbook: '/elsewhere/login.play.ts', cwd: '/repo' },
    expect: { output: 'file:///elsewhere/login.play.ts' },
  },
];

describe('asPlaybookModuleUrl', () => {
  given('a playbook path and the caller cwd', () => {
    TEST_CASES.forEach((thisCase) =>
      when(thisCase.description, () => {
        then('it returns the file url import() loads', () => {
          expect(asPlaybookModuleUrl(thisCase.given)).toEqual(
            thisCase.expect.output,
          );
        });
      }),
    );
  });
});
