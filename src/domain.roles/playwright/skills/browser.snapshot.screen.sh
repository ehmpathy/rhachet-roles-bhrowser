#!/usr/bin/env bash
######################################################################
# .what = capture screenshot of browser tab
#
# .why  = visual record of page state
#
# .pit-of-success:
#   requires both --tab AND --url to prevent wrong-tab mistakes.
#   if unsure which tab, run browser.describe first.
#
# usage:
#   rhx browser.snapshot screen --tab -1 --url 'account.squarespace.com/domains'
#   rhx browser.snapshot screen --tab -1 --url 'account.squarespace.com/domains' --await domcontentloaded
#   rhx browser.snapshot screen --tab -1 --url 'account.squarespace.com/domains' --output .temp/debug
#
# flags:
#   --await <state>   wait for page state before capture (default: none)
#                     values: domcontentloaded, load, networkidle
#
# output:
#   $OUTPUT_PREFIX/snapshot.png
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  HELP_EXAMPLE="rhx browser.snapshot screen --tab 0 --url 'nature.com/articles'" \
  browser_emit_help \
    "browser.snapshot screen" \
    "capture screenshot of browser tab" \
    "browser.snapshot screen --focused | --tab N --url 'pattern' [--await STATE]" \
    "--help: show this message" \
    "--focused: snapshot the focused tab" \
    "--tab N: tab index (0-based, negative from end)" \
    "--url PATTERN: a fragment of the tab url, proves the tab" \
    "--url, ambiguous: a fragment two tabs share fails; pass a path or the full url" \
    "--await STATE: wait for page state (domcontentloaded, load, networkidle)" \
    "--session NAME: browser session name (default: default)" \
    "--output PATH: output directory prefix"
fi

browser_get_snapshot_args "$@"
OUTPUT_FILE="$OUTPUT_PREFIX/snapshot.png"

# determine skill directory path
SKILL_DIR="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd -P)"

# build CLI args for module invocation
STANDALONE_FLAG=""
if [[ "$STANDALONE_MODE" == "true" ]]; then
  STANDALONE_FLAG="--standalone"
fi

AWAIT_ARGS=()
if [[ -n "$AWAIT_STATE" ]]; then
  AWAIT_ARGS=(--awaitState "$AWAIT_STATE")
fi

# invoke co-located TypeScript module
PW_TEST_SCREENSHOT_NO_FONTS_READY=1 browser_run_ts "$SKILL_DIR/browser.snapshot.screen.ts" \
  --wsEndpoint "$BROWSER_WS_ENDPOINT" \
  --tabIndex "$TAB_PIN_INDEX" \
  --expectUrl "$TAB_URL" \
  --session "${SESSION:-default}" \
  --outputFile "$OUTPUT_FILE" \
  "${AWAIT_ARGS[@]}" \
  $STANDALONE_FLAG
