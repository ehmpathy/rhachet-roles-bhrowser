#!/usr/bin/env bash
######################################################################
# .what = mark files inside this repo executable (chmod +x)
#
# .why  = `rhachet repo introspect` (the last build step) refuses a skill
#         .sh file that lacks its execute bit; a new skill file needs +x,
#         and raw chmod is not paved
#
# usage:
#   rhx chmod.exec --path src/domain.roles/x/skills/y.sh [--path ...]
#
# guarantee:
#   - touches only regular files inside this repo; any other path fails (exit 2)
#   - validates every path before it changes any
#   - idempotent: a file already executable stays so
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

if has_help_flag "$@"; then
  echo "🐢 chmod.exec — mark files inside this repo executable"
  echo ""
  echo "🐚 chmod.exec"
  echo "   ├─ usage: rhx chmod.exec --path <file> [--path <file> ...]"
  echo "   ├─ inputs: --path (required, repeatable): a regular file inside this repo"
  echo "   └─ example: rhx chmod.exec --path src/domain.roles/playwright/skills/browser.display.sh"
  exit 0
fi

# collect each --path; other args (rhx's own) pass
PATHS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --path) PATHS+=("${2:-}"); shift 2 ;;
    *) shift ;;
  esac
done

if [[ ${#PATHS[@]} -eq 0 ]]; then
  echo "✋ ConstraintError: --path required" >&2
  echo "   hint: rhx chmod.exec --path <file>" >&2
  exit 2
fi

REPO_ROOT=$(git rev-parse --show-toplevel)

# named transformer: check if a path is a regular file inside this repo
is_repo_file() {
  local target="$1"
  local resolved
  [[ -f "$target" ]] || return 1
  resolved=$(realpath "$target")
  [[ "$resolved" == "$REPO_ROOT"/* ]]
}

# validate every path before any change
for target in "${PATHS[@]}"; do
  if ! is_repo_file "$target"; then
    echo "✋ ConstraintError: not a file inside this repo" >&2
    echo "   context: {\"path\":\"$target\",\"repo\":\"$REPO_ROOT\"}" >&2
    echo "   hint: pass a regular file path inside the repo" >&2
    exit 2
  fi
done

chmod +x "${PATHS[@]}"

echo "🐢 shell yeah"
echo ""
echo "🐚 chmod.exec"
LAST_INDEX=$((${#PATHS[@]} - 1))
for i in "${!PATHS[@]}"; do
  if [[ $i -eq $LAST_INDEX ]]; then
    echo "   └─ +x: ${PATHS[$i]}"
  else
    echo "   ├─ +x: ${PATHS[$i]}"
  fi
done
