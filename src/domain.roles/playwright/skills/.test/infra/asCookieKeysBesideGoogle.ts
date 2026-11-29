/**
 * .what = the [name, domain] of each exported cookie, google's own excluded
 * .why = chromium's background calls to google may set an NID cookie on .google.com at
 *        any moment after launch, even after a playbook clears the store; a test that
 *        proves what an export holds must not race on it
 * .note = the cause is caught as dream fix.new-tab-page-sets-a-google-cookie
 */
export const asCookieKeysBesideGoogle = (input: {
  cookies: { name: string; domain: string }[];
}): [string, string][] =>
  input.cookies
    .filter((cookie) => !cookie.domain.endsWith('google.com'))
    .map((cookie) => [cookie.name, cookie.domain]);
