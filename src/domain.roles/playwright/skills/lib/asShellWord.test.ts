import { given, then, when } from 'test-fns';

import { asShellWord } from './asShellWord';

const TEST_CASES = [
  {
    description: 'leaves a plain path bare',
    given: { value: './plays/surf-lesson.play.ts' },
    expect: { output: './plays/surf-lesson.play.ts' },
  },
  {
    description: 'leaves a plain session name bare',
    given: { value: 'surf-school' },
    expect: { output: 'surf-school' },
  },
  {
    description: 'quotes a path with a space',
    given: { value: 'plays/surf lesson.play.ts' },
    expect: { output: `'plays/surf lesson.play.ts'` },
  },
  {
    description: 'quotes and escapes a single quote',
    given: { value: `bob's` },
    expect: { output: `'bob'\\''s'` },
  },
  {
    description: 'quotes a value that carries a command separator',
    given: { value: 'a;echo INJECTED' },
    expect: { output: `'a;echo INJECTED'` },
  },
];

describe('asShellWord', () => {
  TEST_CASES.map((thisCase, index) =>
    given(`[case${index + 1}] ${thisCase.description}`, () => {
      when('[t0] the value is cast to a shell word', () => {
        then('it reads as the expected word', () => {
          expect(asShellWord({ value: thisCase.given.value })).toEqual(
            thisCase.expect.output,
          );
        });
      });
    }),
  );
});
