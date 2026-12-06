/**
 * .what = extract the one line that says why a playbook failed to load
 * .why = node / esbuild bury the cause under a header line ("Transform failed with 1 error:")
 */
export const asPlaybookLoadCause = (input: { error: unknown }): string => {
  const name = input.error instanceof Error ? input.error.name : 'Error';
  const message =
    input.error instanceof Error ? input.error.message : String(input.error);
  // drop node's require stack, whose file paths may hold the word "error" themselves
  const [messageAboveRequireStack = ''] = message.split(/^Require stack:/m);
  const lines = messageAboveRequireStack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const causeLine =
    lines.find(
      (line) => /error/i.test(line) && !/^transform failed/i.test(line),
    ) ??
    lines[0] ??
    '(no message)';
  return causeLine.startsWith(name) ? causeLine : `${name}: ${causeLine}`;
};
