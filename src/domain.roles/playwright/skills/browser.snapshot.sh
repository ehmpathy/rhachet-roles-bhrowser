#!/usr/bin/env bash
######################################################################
# .what = capture diagnostic snapshot of browser tab
#
# .why  = single command captures full debug context:
#         - screenshot, html, console, network, storage, metadata
#         - collocated files for easy correlation
#         - enables async debug (snapshot now, analyze later)
#
# .pit-of-success:
#   requires --focused OR (--tab AND --url) to prevent wrong-tab mistakes.
#   if unsure which tab, run browser.describe first.
#
# .important:
#   --tab N    = absolute index (tab 4 means the 4th tab, period)
#   --url 'x'  = verification key (asserts tab N has this url, fails if not)
#   --url is not a filter; it does not search for tabs that match the url
#
# usage:
#   rhx browser.snapshot --focused                                               # snapshot focused tab
#   rhx browser.snapshot --tab -1 --url 'account.squarespace.com/domains'        # snapshot by index
#   rhx browser.snapshot screen --focused                                        # just screenshot
#
# output:
#   .cache/browser.$session/snapshot.$isotime.tab$tab/
#   ├── snapshot.meta.json
#   ├── snapshot.png
#   ├── snapshot.html
#   ├── snapshot.console.json
#   ├── snapshot.network.json
#   └── snapshot.storage.json
#
# guarantee:
#   - finds the browser from its live profile holder
#   - fail-fast if --tab not supplied
#   - fail-fast if --url not supplied (run browser.describe first)
#   - fail-fast if tab url does not contain --url
#   - fail-fast if no browser found
######################################################################

set -euo pipefail

SKILL_DIR="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd -P)"
source "$SKILL_DIR/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  HELP_EXAMPLE="rhx browser.snapshot --tab 0 --url 'nature.com/articles'" \
  browser_emit_help \
    "browser.snapshot" \
    "capture diagnostic snapshot of browser tab" \
    "browser.snapshot [subcommand] --focused | --tab N --url 'pattern'" \
    "--help: show this message" \
    "--focused: snapshot the focused tab" \
    "--tab N: tab index (0-based, negative from end)" \
    "--url PATTERN: a fragment of the tab url, proves the tab (required with --tab)" \
    "--url, ambiguous: a fragment two tabs share fails; pass a path or the full url" \
    "--session NAME: browser session name (default: default)" \
    "--output PATH: output directory prefix" \
    "subcommands: screen, html, meta, console, network, storage"
fi

# named transformer: get tree prefix for index in array
get_tree_prefix() {
  local index="$1"
  local total="$2"
  if [[ $index -eq $((total - 1)) ]]; then
    echo "   │  └─"
    return
  fi
  echo "   │  ├─"
}

# named transformer: format items as tree list
format_as_tree_list() {
  local items=("$@")
  local count=${#items[@]}
  for i in "${!items[@]}"; do
    local prefix
    prefix=$(get_tree_prefix "$i" "$count")
    echo "$prefix ${items[$i]}"
  done
}

# named transformer: check if array has any elements
has_any_elements() {
  local -n arr_ref=$1
  [[ ${#arr_ref[@]} -gt 0 ]]
}

# named transformer: join array elements with space separator
as_space_joined() {
  local -n arr_ref=$1
  echo "${arr_ref[*]}"
}

# parse args via named function
browser_get_snapshot_main_args "$@"

# named transformer: check if tab selection is absent
is_tab_selection_absent() {
  [[ -z "$TAB_INDEX" && -z "$USE_FOCUSED_TAB" ]]
}

# named orchestrator: validate args and determine tab selection
# sets: TAB_INDEX, EXPECTED_URL
validate_and_set_tab_selection() {
  # require --focused OR --tab
  if is_tab_selection_absent; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: --focused OR (--tab + --url) required" >&2
    echo "   hint: use --focused for active tab or --tab N --url 'pattern' for specific tab" >&2
    echo "   │" >&2
    echo "   └─ usage" >&2
    echo "      ├─ rhx browser.snapshot --focused                     # snapshot focused tab" >&2
    echo "      └─ rhx browser.snapshot --tab 0 --url 'example.com'   # snapshot by index" >&2
    exit 2
  fi

  browser_init_session "$SESSION"
  browser_require_endpoint

  # handle --focused mode
  if [[ -n "$USE_FOCUSED_TAB" ]]; then
    TAB_INDEX=$(browser_find_focused_tab)
    if is_invalid_focused_tab_index "$TAB_INDEX"; then
      echo "🦎 cold snap" >&2
      echo "" >&2
      echo "✋ ConstraintError: no focused tab found" >&2
      echo "   hint: run browser.describe to list tabs or specify --tab N --url pattern" >&2
      exit 2
    fi
    EXPECTED_URL=$(browser_get_tab_url "$TAB_INDEX")
    return
  fi

  # handle --tab mode (requires --url for verification)
  if [[ -z "$EXPECTED_URL" ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: --url required with --tab" >&2
    echo "   hint: run browser.describe to find the tab url" >&2
    echo "   │" >&2
    echo "   └─ usage" >&2
    echo "      ├─ rhx browser.describe                               # find the tab url" >&2
    echo "      └─ rhx browser.snapshot --focused                     # or use focused tab" >&2
    exit 2
  fi
  browser_validate_tab "$TAB_INDEX"
  browser_verify_tab_url "$TAB_INDEX" "$EXPECTED_URL"
}

# named orchestrator: pin the selected tab as an absolute index plus its full url
# sets: TAB_INDEX, EXPECTED_URL
# .note = every later read (each sub-skill) names the tab by this pair, so a tab that opens or
#         moves mid-snapshot fails the child's url check instead of a capture of another page.
#         if the pinned tab no longer holds the caller's --url, the tab moved since the check:
#         re-run the check, which fails loud and lists the candidates
pin_tab_selection() {
  local fragment="$EXPECTED_URL"
  local urls_raw
  urls_raw=$(browser_get_all_tab_urls) || exit $?
  local -a tab_urls=()
  mapfile -t tab_urls <<< "$urls_raw"
  TAB_INDEX=$(get_absolute_tab_index "$TAB_INDEX" "${#tab_urls[@]}")
  EXPECTED_URL="${tab_urls[$TAB_INDEX]:-}"

  # the tab moved since the check: fail loud via the check itself
  if [[ "$(as_url_without_scheme "$EXPECTED_URL")" != *"$(as_url_without_scheme "$fragment")"* ]]; then
    browser_verify_tab_url "$TAB_INDEX" "$fragment"
  fi
}

validate_and_set_tab_selection
pin_tab_selection

browser_init_output "$TAB_INDEX"

# named transformer: canonicalize snapshot subcommand alias
as_canonical_snapshot_subcommand() {
  local subcommand="$1"
  case "$subcommand" in
    screenshot) echo "screen" ;;
    *) echo "$subcommand" ;;
  esac
}

# canonicalize subcommand alias via named transformer
SUBCOMMAND=$(as_canonical_snapshot_subcommand "$SUBCOMMAND")

# track constraint failures for summary (module-level for orchestrators)
CONSTRAINT_FAILURES=()

# named executor: run sub-skill (output flows through, returns exit code)
run_subskill() {
  local skill="$1"
  bash "$SKILL_DIR/browser.snapshot.$skill.sh"
}

# named transformer: check if exit code indicates malfunction
is_malfunction_exit() {
  local exit_code="$1"
  [[ "$exit_code" -eq 1 ]]
}

# named transformer: check if exit code indicates constraint
is_constraint_exit() {
  local exit_code="$1"
  [[ "$exit_code" -eq 2 ]]
}

# named transformer: check if exit code indicates success
is_success_exit() {
  local exit_code="$1"
  [[ "$exit_code" -eq 0 ]]
}

# named transformer: append skill to constraint failures list
# .note = deliberate mutation: accumulates failure state across sub-skill calls
append_constraint_failure() {
  local skill="$1"
  CONSTRAINT_FAILURES+=("$skill")
}

# named orchestrator: run critical sub-skill (exits on any failure)
run_critical_subskill() {
  local skill="$1"
  local exit_code=0
  run_subskill "$skill" || exit_code=$?
  if ! is_success_exit "$exit_code"; then
    exit "$exit_code"
  fi
}

# named orchestrator: run non-critical sub-skill (continues on constraint, fails on malfunction)
run_noncritical_subskill() {
  local skill="$1"
  local exit_code=0
  run_subskill "$skill" || exit_code=$?

  if is_malfunction_exit "$exit_code"; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "💥 MalfunctionError: browser.snapshot.$skill failed" >&2
    echo "   hint: check sub-skill output above for details" >&2
    exit 1
  fi

  if is_constraint_exit "$exit_code"; then
    append_constraint_failure "$skill"
  fi
}

# named orchestrator: run all critical sub-skills
run_all_critical_subskills() {
  run_critical_subskill "meta"
  run_critical_subskill "screen"
  run_critical_subskill "html"
}

# named orchestrator: run all non-critical sub-skills
run_all_noncritical_subskills() {
  run_noncritical_subskill "console"
  run_noncritical_subskill "storage"
  run_noncritical_subskill "network"
}

# named transformer: emit header for all-subskills mode
emit_snapshot_header() {
  echo "🦎 toasty"
  echo ""
  echo "📽️ browser.snapshot"
  echo "   ├─ session: $SESSION"
  echo "   ├─ tab: $TAB_INDEX"
  echo "   ├─ url: $EXPECTED_URL"
  echo "   │"
}

# named transformer: emit output file list
emit_output_file_list() {
  echo "   │"
  echo "   ├─ output"
  local files=("$OUTPUT_PREFIX/"*)
  format_as_tree_list "${files[@]}"
  echo "   │"
}

# named transformer: emit partial completion status with failures
emit_partial_completion() {
  local failures_list
  failures_list=$(as_space_joined CONSTRAINT_FAILURES)
  echo "   ├─ unavailable: $failures_list" >&2
  echo "   │  hint: some data sources were not accessible" >&2
  echo "   │" >&2
  echo "   └─ partial (exit 2)" >&2
}

# named orchestrator: emit completion status and exit appropriately
emit_completion_and_exit() {
  if has_any_elements CONSTRAINT_FAILURES; then
    emit_partial_completion
    exit 2
  fi
  echo "   └─ done"
}

# named orchestrator: run single sub-skill by name
# .note = passes parsed args so sub-skill runs standalone with full headers
# .note = the sub-skill gets the tab this skill already resolved, pinned by --tab and its
#         full url, so a focus move between the two reads never captures another tab
#         into this tab's output dir; a full url always passes the ambiguity guard
run_single_subskill() {
  local subcommand="$1"
  local args=(--tab "$TAB_INDEX" --url "$EXPECTED_URL")
  args+=(--session "$SESSION")
  args+=(--output "$OUTPUT_PREFIX")
  if [[ -n "${AWAIT_STATE:-}" ]]; then
    args+=(--await "$AWAIT_STATE")
  fi
  bash "$SKILL_DIR/browser.snapshot.$subcommand.sh" "${args[@]}"
}

# named orchestrator: run all sub-skills with full output
run_all_subskills() {
  emit_snapshot_header
  run_all_critical_subskills
  run_all_noncritical_subskills
  emit_output_file_list
  emit_completion_and_exit
}

# named transformer: check if subcommand is specified
has_subcommand() {
  [[ -n "$SUBCOMMAND" ]]
}

# dispatch: run single subcommand or all subskills
# .note = single subcommand mode: no handoff, so the sub-skill runs standalone (full headers
#         like 🦎 toasty). composite mode: the BHROWSER_HANDOFF_* names put sub-skills in
#         tree-item mode (the parent prints the headers).
if has_subcommand; then
  run_single_subskill "$SUBCOMMAND"
  exit
fi

# hand the pinned tab to the sub-skills, composite mode only
# .note = internal names only, so no ambient TAB_INDEX, OUTPUT_PREFIX, or BROWSER_WS_ENDPOINT
#         can flip a child into composite mode or stand in for this tree's browser
export BHROWSER_HANDOFF_WS_ENDPOINT="$BROWSER_WS_ENDPOINT"
export BHROWSER_HANDOFF_TAB_INDEX="$TAB_INDEX"
export BHROWSER_HANDOFF_URL="$EXPECTED_URL"
export BHROWSER_HANDOFF_OUTPUT_PREFIX="$OUTPUT_PREFIX"
export BHROWSER_HANDOFF_SESSION="$SESSION"
export BHROWSER_HANDOFF_AWAIT_STATE="${AWAIT_STATE:-}"

run_all_subskills
