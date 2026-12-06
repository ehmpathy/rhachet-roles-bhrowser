import { given, then, useThen, when } from 'test-fns';

import { asStableSnapshot, skillNoThrow } from './.test/infra/browser';

/**
 * .what = integration tests for how every skill treats a flag it does not know
 *
 * .why = a typo such as --sesion must fail loud and name --help, never run against the
 *        default session in silence
 */
const TEST_CASES = [
  {
    skill: 'browser.start',
    args: '--mode HEADLESS --sesion surf-typo',
    flag: '--sesion',
  },
  { skill: 'browser.stop', args: '--sesion surf-typo', flag: '--sesion' },
  { skill: 'browser.describe', args: '--sesion surf-typo', flag: '--sesion' },
  {
    skill: 'browser.action',
    args: '--play x.play.ts --sesion surf-typo',
    flag: '--sesion',
  },
  {
    skill: 'browser.session',
    args: 'get --sesion surf-typo',
    flag: '--sesion',
  },
  {
    skill: 'browser.snapshot',
    args: '--focused --sesion surf-typo',
    flag: '--sesion',
  },
  {
    skill: 'browser.snapshot.meta',
    args: '--focused --sesion surf-typo',
    flag: '--sesion',
  },
  { skill: 'browser.install', args: '--with-os-depz', flag: '--with-os-depz' },
];

/**
 * .what = a value flag at the end of the args, or followed by another flag
 * .why = `$2` was read unchecked, so a bare `--session` died as `unbound variable`, exit 1
 */
const VALUE_ABSENT_CASES = [
  { skill: 'browser.describe', args: '--session', flag: '--session' },
  { skill: 'browser.start', args: '--mode --refresh', flag: '--mode' },
  { skill: 'browser.action', args: '--play', flag: '--play' },
  {
    skill: 'browser.snapshot',
    args: '--tab 0 --url',
    flag: '--url',
  },
  { skill: 'browser.session', args: 'set --from', flag: '--from' },
];

/**
 * .what = every skill that takes --help
 * .why = help must teach the command with one copy-paste call, not only list its flags
 */
const HELP_CASES = [
  'browser.install',
  'browser.start',
  'browser.stop',
  'browser.describe',
  'browser.action',
  'browser.session',
  'browser.snapshot',
  'browser.snapshot.meta',
  'browser.snapshot.html',
  'browser.snapshot.screen',
  'browser.snapshot.console',
  'browser.snapshot.network',
  'browser.snapshot.storage',
];

describe('browser skill flags', () => {
  HELP_CASES.map((skill) =>
    given(`[case] ${skill} --help`, () => {
      when('[t0] the skill is invoked with --help', () => {
        const result = useThen('it prints help', () =>
          skillNoThrow(`${skill} --help`),
        );

        then('exit code is 0, with a copy-paste example of the call', () => {
          expect(result.exitCode).toBe(0);
          expect(result.stdout).toMatch(/├─ example: rhx browser\./);
        });
      });
    }),
  );

  TEST_CASES.map((thisCase) =>
    given(`[case] ${thisCase.skill} with an unknown flag`, () => {
      when('[t0] the skill is invoked', () => {
        const result = useThen('returns constraint error', () =>
          skillNoThrow(`${thisCase.skill} ${thisCase.args}`),
        );

        then('exit code is 2 (constraint)', () => {
          expect(result.exitCode).toBe(2);
        });

        then('the error names the flag and the --help cure', () => {
          expect(result.stderr).toContain(
            `✋ ConstraintError: unknown flag ${thisCase.flag}`,
          );
          expect(result.stderr).toContain(`rhx ${thisCase.skill} --help`);
        });

        then('output matches snapshot', () => {
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        });
      });
    }),
  );

  VALUE_ABSENT_CASES.map((thisCase) =>
    given(
      `[case] ${thisCase.skill} with ${thisCase.flag} given no value`,
      () => {
        when('[t0] the skill is invoked', () => {
          const result = useThen('returns constraint error', () =>
            skillNoThrow(`${thisCase.skill} ${thisCase.args}`),
          );

          then('exit code is 2 (constraint), never an unbound variable', () => {
            expect(result.exitCode).toBe(2);
            expect(result.stderr).not.toContain('unbound variable');
          });

          then('the error names the flag and the --help cure', () => {
            expect(result.stderr).toContain(
              `✋ ConstraintError: ${thisCase.flag} needs a value`,
            );
            expect(result.stderr).toContain('--help');
          });

          then('output matches snapshot', () => {
            expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
          });
        });
      },
    ),
  );

  given('[case] a --session name that walks out of the cache', () => {
    when('[t0] browser.describe is invoked with it', () => {
      const result = useThen('returns constraint error', () =>
        skillNoThrow("browser.describe --session 'surf/../../escape'"),
      );

      then('exit code is 2 (constraint), and the rule is named', () => {
        expect(result.exitCode).toBe(2);
        expect(result.stderr).toContain(
          '✋ ConstraintError: invalid --session name',
        );
        expect(result.stderr).toContain(
          'letters, digits, dot, dash, underscore only',
        );
      });

      then('output matches snapshot', () => {
        expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
      });
    });
  });

  // --await reaches the capture through the main parser and the standalone parser alike;
  // a typo once read as "no wait" and captured early with no signal
  const AWAIT_TYPO_CASES = [
    { skill: 'browser.snapshot', args: 'screen --focused --await lod' },
    { skill: 'browser.snapshot.screen', args: '--focused --await lod' },
  ];
  AWAIT_TYPO_CASES.map((thisCase) =>
    given(`[case] ${thisCase.skill} with an --await typo`, () => {
      when('[t0] the skill is invoked', () => {
        const result = useThen('returns constraint error', () =>
          skillNoThrow(`${thisCase.skill} ${thisCase.args}`),
        );

        then('exit code is 2, and the three states are named', () => {
          expect(result.exitCode).toBe(2);
          expect(result.stderr).toContain(
            '✋ ConstraintError: --await must be domcontentloaded, load, or networkidle',
          );
          expect(result.stderr).not.toContain('unknown flag');
        });

        then('output matches snapshot', () => {
          expect(asStableSnapshot(result.stderr)).toMatchSnapshot();
        });
      });
    }),
  );
});
