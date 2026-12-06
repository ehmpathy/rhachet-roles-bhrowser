#!/usr/bin/env bash
######################################################################
# .what = do browser work by hand via playbooks
#
# .when = use this skill whenever you need to:
#         - explore UI to discover selectors or URLs
#         - toggle settings or click buttons manually
#         - verify UI state (enabled vs disabled)
#         - perform one-off operations without full scrapers
#         - figure things out before you write production code
#
# .why  = enables manual browser interaction via reusable playbooks:
#         - playbooks are TypeScript files with full playwright access
#         - stored in .play/temporary/ for scratch work (gitignored)
#         - stored in .play/permanent/ for reusable sequences
#
# usage:
#   rhx browser.action --play .play/temporary/toggle-renewal.play.ts
#   rhx browser.action --play .play/permanent/goto-domains-list.play.ts
#   rhx browser.action --play .play/temporary/my-action.play.ts --tab 2 --url 'example.com/cart'
#
# playbook format (.play.ts):
#   import type { Page, Browser } from 'playwright';
#   export const action = async (input: { page: Page; browser: Browser }) => {
#     await input.page.goto('https://example.com');
#     await input.page.click('button');
#     return { success: true };
#   };
#
# guarantee:
#   - finds the browser from its live profile holder
#   - fail-fast if no browser found
#   - fail-fast if playbook not found
#   - uses tab 0 by default (override with --tab)
#   - with more than one tab open, requires --url to prove which tab it drives
#
# see also:
#   - howto.browser-action-playbooks.md (brief)
#   - browser.snapshot (take screenshots/html)
#   - browser.describe (list tabs)
######################################################################

set -euo pipefail

SKILL_DIR="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd -P)"
source "$SKILL_DIR/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  HELP_EXAMPLE="rhx browser.action --play .play/temporary/open-source.play.ts --tab 0 --url 'nature.com/articles'" \
  browser_emit_help \
    "browser.action" \
    "execute browser automation playbook" \
    "browser.action --play <playbook.play.ts> [--tab N --url PATTERN] [--session NAME]" \
    "--help: show this message" \
    "--play PATH: playbook file to execute (required)" \
    "--tab N: tab index to operate on (default: 0)" \
    "--url PATTERN: a fragment of the tab url, proves the tab (required with 2+ tabs)" \
    "--session NAME: browser session name (default: default)"
fi

# parse args via named function
browser_get_action_args "$@"

# require --play
if [[ -z "$PLAYBOOK" ]]; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: --play required" >&2
  echo "   context: {\"session\":\"${SESSION:-default}\",\"tab\":${TAB_INDEX:-0}}" >&2
  echo "   │" >&2
  echo "   ├─ usage" >&2
  echo "   │  ├─ rhx browser.action --play .play/permanent/my-playbook.play.ts" >&2
  echo "   │  └─ rhx browser.action --play .play/permanent/my-playbook.play.ts --tab 2 --url 'example.com/cart'" >&2
  echo "   │" >&2
  echo "   └─ playbook format (.play.ts)" >&2
  echo "      ├─" >&2
  echo "      │" >&2
  echo "      │  import type { Page, Browser } from 'playwright';" >&2
  echo "      │  export const action = async (input: { page: Page; browser: Browser }) => {" >&2
  echo "      │    await input.page.goto('https://example.com');" >&2
  echo "      │    return { success: true };" >&2
  echo "      │  };" >&2
  echo "      │" >&2
  echo "      └─" >&2
  exit 2
fi

# expand the playbook path against the caller's cwd, once, before any check
# .why = the existence check and the import must see the same absolute path;
#        a bare relative path reads as a package name to import()
PLAYBOOK_GIVEN="$PLAYBOOK"
PLAYBOOK="$(realpath -m "$PLAYBOOK_GIVEN")"

# require playbook file exists
if [[ ! -f "$PLAYBOOK" ]]; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: playbook not found" >&2
  echo "   context: {\"play\":\"$PLAYBOOK_GIVEN\",\"path\":\"$PLAYBOOK\",\"cwd\":\"$PWD\"}" >&2
  echo "   hint: verify the playbook file exists at the specified path" >&2
  exit 2
fi

browser_init_session "$SESSION"
browser_require_endpoint

# prove + pin the tab: --url verifies it; with no --url, only a lone tab passes. each sets
# TAB_PIN_INDEX + TAB_URL from the read that proves it; the playbook re-checks the url where it acts
if [[ -n "$EXPECTED_URL" ]]; then
  browser_validate_tab "$TAB_INDEX"
  browser_verify_tab_url "$TAB_INDEX" "$EXPECTED_URL"
fi
if [[ -z "$EXPECTED_URL" ]]; then
  browser_fail_if_tab_unpinned
  browser_validate_tab "$TAB_INDEX"
fi

# run playbook via co-located typescript module
echo "🦎 run playbook"
echo "   ├─ file: $PLAYBOOK"
echo "   ├─ tab: $TAB_PIN_INDEX"
echo "   │"

# .note = the TypeScript module emits its own error output; drop the ERR trap so it does not
#         print a second, generic 💥. set -e then exits with the module's own code
trap - ERR
NO_COLOR=1 FORCE_COLOR=0 browser_run_ts "$SKILL_DIR/browser.action.ts" \
  --wsEndpoint "$BROWSER_WS_ENDPOINT" \
  --tabIndex "$TAB_PIN_INDEX" \
  --expectUrl "$TAB_URL" \
  --playbook "$PLAYBOOK" \
  --session "$SESSION"
