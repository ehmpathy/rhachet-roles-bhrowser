/**
 * .what = cast a thrown or spawn error to its errno code, if it has one
 * .why = spawnSync types its error as a plain Error, and a catch gets an unknown;
 *        the code is read by a guard, not a cast
 * .note = a shape check, not instanceof: node core errors come from another realm under jest
 */
export const asErrnoCode = (error: unknown): string | null =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  typeof error.code === 'string'
    ? error.code
    : null;
