import { MalfunctionError } from 'helpful-errors';

/**
 * .what = cast browser.action stdout to the value its playbook returned
 * .why = a test asserts on the playbook's structured result, not on a fragment of the report text
 * .note = browser.action prints the return value as one json line: "├─ result: <json>"
 */
export const asActionResult = (input: { stdout: string }): unknown => {
  // .decode = the json after "result: " on its report line
  const json = input.stdout.match(/├─ result: (.+)$/m)?.[1];
  if (!json)
    throw new MalfunctionError('browser.action stdout holds no result line', {
      stdout: input.stdout,
      hint: 'the playbook must return a value for browser.action to report it',
    });
  return JSON.parse(json);
};
