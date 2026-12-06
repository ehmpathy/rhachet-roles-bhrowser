/**
 * .what = summarize, on one line, why a playbook's action threw
 * .why = playwright puts the selector it waited on in its "Call log", under the message;
 *        a cause cut to the first line would drop the one fact the caller must fix
 * .note = keeps the message, then the first three call-log entries, joined by " | "
 */
export const asPlaybookRunCause = (input: { error: unknown }): string => {
  const name = input.error instanceof Error ? input.error.name : 'Error';
  const message =
    input.error instanceof Error ? input.error.message : String(input.error);
  const [messageHead = '', callLog = ''] = message.split(/^\s*Call log:\s*$/m);
  const headLines = asNonEmptyLines({ text: messageHead });
  const callLogLines = asNonEmptyLines({ text: callLog })
    .map((line) => line.replace(/^-\s*/, ''))
    .slice(0, 3);
  const head = headLines.join(' ') || '(no message)';
  const summary = [
    head.startsWith(name) ? head : `${name}: ${head}`,
    ...callLogLines,
  ].join(' | ');
  return stripAnsiCodes({ text: summary });
};

// named transformer: get the trimmed, non-empty lines of a text
const asNonEmptyLines = (input: { text: string }): string[] =>
  input.text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

// named transformer: strip terminal color codes, which playwright adds to some messages
const stripAnsiCodes = (input: { text: string }): string =>
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the escape byte is what an ansi code opens with
  input.text.replace(/\u001b\[[0-9;]*m/g, '');
