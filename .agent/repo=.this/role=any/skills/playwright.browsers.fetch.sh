#!/usr/bin/env bash
######################################################################
# .what = fetch the chromium builds the installed playwright expects,
#         into the user's playwright cache, with no sudo
#
# .why  = a reinstall or upgrade can pin a playwright whose chromium
#         build is absent from ~/.cache/ms-playwright; every browser
#         test then dies at launch with "Executable doesn't exist"
#
# usage:
#   rhx playwright.browsers.fetch
#
# guarantee:
#   - no sudo, no system deps: `playwright install chromium` alone
#   - uses the repo's own playwright, so the build matches the pin
#   - idempotent: a build already cached is reused by playwright itself
#   - fails loud (exit 1) if the fetch fails
######################################################################

set -euo pipefail

# named transformer: check if --help or -h is among the args (rhx passes its own args first)
has_help_flag() {
  local arg
  for arg in "$@"; do
    [[ "$arg" == "--help" || "$arg" == "-h" ]] && return 0
  done
  return 1
}

# handle --help flag
if has_help_flag "$@"; then
  echo "🐢 playwright.browsers.fetch — fetch the chromium builds the installed playwright expects, with no sudo"
  echo ""
  echo "🐚 playwright.browsers.fetch"
  echo "   ├─ usage: rhx playwright.browsers.fetch"
  echo "   ├─ inputs: none"
  echo "   ├─ output: chromium + chromium headless shell in ~/.cache/ms-playwright"
  echo "   └─ example: rhx playwright.browsers.fetch && rhx git.repo.test --what unit --mode apply"
  exit 0
fi

# fetch via the repo's own playwright, so the build matches its pin
# .note = not npx: on a pnpm host npx is pnpm's, which takes no --no-install
PLAYWRIGHT_BIN="$(git rev-parse --show-toplevel)/node_modules/.bin/playwright"
if ! "$PLAYWRIGHT_BIN" install chromium; then
  echo "🐢 bummer dude" >&2
  echo "" >&2
  echo "💥 MalfunctionError: playwright could not fetch chromium" >&2
  echo "   hint: check network access to the playwright cdn, then rerun: rhx playwright.browsers.fetch" >&2
  exit 1
fi

echo "🐢 shell yeah"
echo ""
echo "🐚 playwright.browsers.fetch"
echo "   ├─ chromium: fetched"
echo "   └─ playwright: $("$PLAYWRIGHT_BIN" --version)"
