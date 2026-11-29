/**
 * .what = cast a spawn error to its errno code, if it has one
 * .why = spawnSync types its error as a plain Error; the code is read by a guard, not a cast
 */
export const asErrnoCode = (error: Error): string | null =>
  'code' in error && typeof error.code === 'string' ? error.code : null;
