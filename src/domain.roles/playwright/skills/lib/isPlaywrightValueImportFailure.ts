/**
 * .what = check if a load failure came from a value import of playwright
 * .why = a playbook is a consumer file; its imports look up from the consumer, where
 *        playwright may be absent. the playbook contract passes page + browser in, so
 *        `import type` suffices — the cure is never a consumer dep
 * .note = the end quote is anchored, so a peer package like playwright-extra never matches
 */
export const isPlaywrightValueImportFailure = (input: {
  cause: string;
}): boolean =>
  /cannot find (module|package) ['"]playwright['"]/i.test(input.cause);
