/**
 * .what = render a value as one shell word: bare when safe, else single-quoted
 * .why = a printed retry hint must paste back as one arg; a space or a quote in a playbook
 *        path or a session name would otherwise split the command or run part of it
 * .note = the twin of as_shell_word in browser.lib.sh, so ts and bash hints quote alike
 */
export const asShellWord = (input: { value: string }): string => {
  if (/^[A-Za-z0-9._/@%+=,:-]+$/.test(input.value)) return input.value;
  return `'${input.value.replace(/'/g, `'\\''`)}'`;
};
