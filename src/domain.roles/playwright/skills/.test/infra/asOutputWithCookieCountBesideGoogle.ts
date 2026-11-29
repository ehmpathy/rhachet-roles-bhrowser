import { asCookieKeysBesideGoogle } from './asCookieKeysBesideGoogle';

/**
 * .what = rewrite a browser.session output's cookie count to the count beside google's own
 * .why = google's background NID cookie may or may not land before an export, so the raw
 *        count races; this keeps the snapshot's exact-count pin on the cookies the test set
 * .note = only a printed count equal to the file's count is rewritten, so a skill that
 *         miscounts still shows its wrong number in the snapshot
 */
export const asOutputWithCookieCountBesideGoogle = (input: {
  output: string;
  cookies: { name: string; domain: string }[];
}): string => {
  const countAll = input.cookies.length;
  const countBesideGoogle = asCookieKeysBesideGoogle({
    cookies: input.cookies,
  }).length;
  return input.output.replace(
    `cookies: ${countAll}\n`,
    `cookies: ${countBesideGoogle}\n`,
  );
};
