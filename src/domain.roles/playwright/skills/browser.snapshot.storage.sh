#!/usr/bin/env bash
######################################################################
# .what = capture localStorage and sessionStorage from browser tab
#
# .why  = storage state for auth and app state debug
#
# .pit-of-success:
#   requires both --tab AND --url to prevent wrong-tab mistakes.
#   if unsure which tab, run browser.describe first.
#
# usage:
#   rhx browser.snapshot storage --tab -1 --url 'account.squarespace.com/domains'
#   rhx browser.snapshot storage --tab -1 --url 'account.squarespace.com/domains' --output .temp/debug
#
# output:
#   $OUTPUT_PREFIX/snapshot.storage.json
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  HELP_EXAMPLE="rhx browser.snapshot storage --tab 0 --url 'nature.com/articles'" \
  browser_emit_help \
    "browser.snapshot storage" \
    "capture localStorage and sessionStorage from browser tab" \
    "browser.snapshot storage --focused | --tab N --url 'pattern'" \
    "--help: show this message" \
    "--focused: snapshot the focused tab" \
    "--tab N: tab index (0-based, negative from end)" \
    "--url PATTERN: a fragment of the tab url, proves the tab" \
    "--url, ambiguous: a fragment two tabs share fails; pass a path or the full url" \
    "--session NAME: browser session name (default: default)" \
    "--output PATH: output directory prefix"
fi

browser_get_snapshot_args "$@"
OUTPUT_FILE="$OUTPUT_PREFIX/snapshot.storage.json"

# determine skill directory path
SKILL_DIR="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd -P)"

# build CLI args for module invocation
STANDALONE_FLAG=""
if [[ "$STANDALONE_MODE" == "true" ]]; then
  STANDALONE_FLAG="--standalone"
fi

# invoke co-located TypeScript module
browser_run_ts "$SKILL_DIR/browser.snapshot.storage.ts" \
  --wsEndpoint "$BROWSER_WS_ENDPOINT" \
  --tabIndex "$TAB_PIN_INDEX" \
  --expectUrl "$TAB_URL" \
  --session "${SESSION:-default}" \
  --outputFile "$OUTPUT_FILE" \
  $STANDALONE_FLAG
