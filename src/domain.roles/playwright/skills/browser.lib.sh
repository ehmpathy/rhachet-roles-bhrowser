#!/usr/bin/env bash
######################################################################
# .what = shared library for browser skills
#
# .why  = DRY: common session/endpoint/output logic in one place
#
# usage:
#   source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"
#   browser_init_session "mysession"
#   browser_require_endpoint
#   browser_init_output 0
######################################################################

# failloud: trap errors and output exactly why we failed
# .why = set -e kills a skill silently; this trap names the failed top-level command
# .note = no set -E, so a failure inside a function never reaches this trap; each function
#         guards its own failures with an explicit ✋ or 💥 header
trap '_browser_failloud_handler $? $LINENO "$BASH_COMMAND"' ERR

_browser_failloud_handler() {
  local exit_code="$1"
  local line_number="$2"
  local failed_command="$3"
  local skill_file="${BASH_SOURCE[1]:-unknown}"

  echo "" >&2
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: command failed" >&2
  echo "   skill: $skill_file" >&2
  echo "   line: $line_number" >&2
  echo "   command: $failed_command" >&2
  echo "   exit_code: $exit_code" >&2
  echo "" >&2

  exit 1
}

# .what = physical dir of the role's skills, symlinks followed
# .why  = playwright and tsx must load from the role's own install;
#         the consumer's cwd may hold neither (pnpm does not hoist)
BROWSER_SKILLS_DIR="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd -P)"

# .what = hand paths and endpoints to inline node via the env, never spliced into its source
# .why  = a quote in a path or an endpoint would otherwise break the js it lands in
# .note = export on an unset name marks it, so each later assignment reaches node too
export BROWSER_SKILLS_DIR
# .note = an ambient BROWSER_WS_ENDPOINT is never trusted: it could name another tree's browser
BROWSER_WS_ENDPOINT=""
export BROWSER_WS_ENDPOINT

# .what = node expression that loads the role's own playwright
# .why  = a bare require('playwright') in `node -e` looks up from cwd, not from the role
BROWSER_PLAYWRIGHT_REQUIRE="require(require.resolve('playwright', { paths: [process.env.BROWSER_SKILLS_DIR] }))"

# named transformer: get the file path of a module, looked up from the role's own install
# .note = prints naught and returns 1 when the role cannot reach the module
browser_get_role_module_path() {
  local module="$1"
  node -e "
    try { process.stdout.write(require.resolve(process.argv[1], { paths: [process.argv[2]] })); }
    catch { process.exit(1); }
  " "$module" "$BROWSER_SKILLS_DIR"
}

# named guard: get a module path from the role's own install, or fail loud
# usage: module_path=$(browser_require_role_module tsx/cli) || exit $?
browser_require_role_module() {
  local module="$1"
  local module_path
  if ! module_path=$(browser_get_role_module_path "$module"); then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: ${module%%/*} package unreachable from the bhrowser role" >&2
    echo "   context: {\"module\":\"$module\",\"role\":\"$BROWSER_SKILLS_DIR\"}" >&2
    echo "   hint: reinstall the repo's deps so the role's own deps land, then retry:" >&2
    echo "     pnpm install   # or: npm install" >&2
    exit 2
  fi
  echo "$module_path"
}

# named executor: run a co-located .ts module via the role's own tsx
# .why = never the consumer's `npx tsx`; tsx ships as a runtime dep of the role
# .note = the color env stays with each call site; a default here collides with any
#         FORCE_COLOR the caller sets, and node then warns on stderr every run
browser_run_ts() {
  local tsx_cli
  tsx_cli=$(browser_require_role_module tsx/cli) || exit $?
  node "$tsx_cli" "$@"
}

# named transformer: get the chromium binary path the role's own playwright expects
# .why  = the role's pinned playwright names its own chromium revision; never scan the cache
# .note = honors PLAYWRIGHT_BROWSERS_PATH; the path may not exist yet (chromium absent)
# usage: chromium_bin=$(browser_get_chromium_path) || exit $?
browser_get_chromium_path() {
  browser_require_role_module playwright > /dev/null || exit $?
  node -e "
    const { chromium } = $BROWSER_PLAYWRIGHT_REQUIRE;
    process.stdout.write(chromium.executablePath());
  "
}

# named transformer
# .what = check if chromium is fully installed at the given binary path
# .why = an interrupted download can leave the binary without the rest of the build;
#        playwright writes INSTALLATION_COMPLETE into chromium-<rev>/ only after a full extract
is_chromium_installed() {
  local chromium_bin="$1"
  [[ -x "$chromium_bin" ]] || return 1
  [[ "$chromium_bin" =~ ^(.*/[^/]+-[0-9]+)/ ]] || return 1
  [[ -f "${BASH_REMATCH[1]}/INSTALLATION_COMPLETE" ]]
}

# named transformer
# .what = extract the chromium revision from its binary path
#         e.g. ~/.cache/ms-playwright/chromium-1223/chrome-linux/chrome → 1223
# .note = a path with no revision segment names itself rather than print a blank revision
as_chromium_revision() {
  local chromium_bin="$1"
  local revision
  revision=$(echo "$chromium_bin" | grep -oP 'chromium-\K\d+' | head -1 || true)
  echo "${revision:-unknown}"
}

# named transformer
# .what = get the physical root of the git tree that holds cwd
# .why = one browser namespace per git tree, from any subdir; outside git, the physical cwd
# .note = only "no git" and "not a git repository" mean outside a tree; any other git
#         failure is a broken repo, and fails loud rather than key the browser on cwd
browser_get_tree_root() {
  # no git on the box: no tree to key on, so the physical cwd is the root (F13)
  if ! command -v git > /dev/null 2>&1; then
    pwd -P
    return 0
  fi

  # ask git; LC_ALL=C keeps its message in english, so the check below holds in any locale
  local git_out git_exit=0
  git_out=$(LC_ALL=C git rev-parse --show-toplevel 2>&1) || git_exit=$?

  # inside a git tree: its physical root
  if [[ $git_exit -eq 0 ]]; then
    (cd "$git_out" && pwd -P)
    return 0
  fi

  # outside any git tree: the physical cwd (F13)
  # .note = git says "not a git repository (or any of the parent directories)" when it found no
  #         repo, or "(or any parent up to mount point …)" at a filesystem edge; a bare
  #         "not a git repository: <path>" is a broken .git pointer, so it falls through to 💥
  if [[ "$git_out" == *"not a git repository (or any "* ]]; then
    pwd -P
    return 0
  fi

  # a repo owned by another user (common on a mounted ci workspace): the caller trusts it once
  if [[ "$git_out" == *"dubious ownership"* ]]; then
    local repo_dir
    repo_dir=$(echo "$git_out" | grep -oP "dubious ownership in repository at '\K[^']+" | head -1 || true)
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: git refuses a repo another user owns" >&2
    echo "   cwd: $PWD" >&2
    echo "   hint: trust this repo once, then retry:" >&2
    echo "     git config --global --add safe.directory $(as_shell_quoted "${repo_dir:-$PWD}")" >&2
    return 2
  fi

  # any other failure is a broken repo, never "outside a tree"
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: git could not name the tree root" >&2
  echo "   cwd: $PWD" >&2
  echo "   git: $git_out" >&2
  echo "   hint: repair the repo (git status names the defect), then retry" >&2
  return 1
}

# named transformer: check if arg is a passthrough value (not a flag)
# returns 0 (true) if next arg exists and is not a flag, 1 (false) otherwise
is_passthrough_value() {
  local next_arg="${1:-}"
  [[ -n "$next_arg" && "$next_arg" != --* && "$next_arg" != -* ]]
}

# named guard: fail on a flag the skill does not know
# .why = a typo like --sesion would otherwise fall through to the default session, so a
#        browser.stop would stop the wrong browser
# .note = rhachet's own passthrough flags pass; their values are plain args, which the
#         parser shifts past
browser_fail_if_unknown_flag() {
  local arg="$1"
  [[ "$arg" == -* ]] || return 0
  case "$arg" in
    --repo|--role|--skill|--local|--global) return 0 ;;
  esac
  # .note = the skill's own file name, never the "browser.snapshot meta" form: that form's
  #         --help prints the parent's flags, not the flags of the skill that rejected the arg
  local skill_cmd
  skill_cmd=$(basename "$0" .sh)
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: unknown flag $arg" >&2
  echo "   hint: list the flags this skill takes:" >&2
  echo "     rhx $skill_cmd --help" >&2
  exit 2
}

# named guard: fail on a value flag given no value
# .why = `--session` as the last arg would otherwise die on `$2: unbound variable` (exit 1, no
#        cure); a flag followed by another flag would swallow that flag as its value
# .note = a value may start with one dash (`--tab -1`); only a `--` word reads as absent
browser_fail_if_flag_value_absent() {
  [[ $# -ge 2 && "$2" != --* ]] && return 0
  local skill_cmd
  skill_cmd=$(basename "$0" .sh)
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: $1 needs a value" >&2
  echo "   hint: pass a value after $1; list the flags this skill takes:" >&2
  echo "     rhx $skill_cmd --help" >&2
  exit 2
}

# named transformer: get session hash (first 4 chars of md5)
get_session_hash() {
  local session="$1"
  echo -n "$session" | md5sum | cut -c1-4
}

# named transformer: get absolute tab index from possibly negative index
get_absolute_tab_index() {
  local tab_index="$1"
  local tab_count="$2"
  if [[ "$tab_index" -lt 0 ]]; then
    echo $((tab_count + tab_index))
    return
  fi
  echo "$tab_index"
}

# named transformer: check if tab selection is absent (neither --tab nor --focused)
is_tab_selection_absent() {
  [[ -z "${TAB_INDEX:-}" && -z "${USE_FOCUSED_TAB:-}" ]]
}

# named transformer: check if focused tab index result is invalid
is_invalid_focused_tab_index() {
  local tab_index="$1"
  [[ -z "$tab_index" || "$tab_index" == "-1" ]]
}

# session namespace = (git tree root, session)
# .note = state lives at <tree root>/.cache/browser.$session/ (BHROWSER_CACHE_ROOT overridable for tests)
# .note = BHROWSER_CACHE_ROOT is a test hook; it is made absolute, so a relative value can
#         never yield a relative --user-data-dir that reads differently from another cwd
browser_init_session() {
  local session="${1:-default}"
  browser_fail_if_not_linux
  browser_fail_if_session_invalid "$session"
  browser_fail_if_tool_absent curl curl
  SESSION="$session"
  # the session reaches inline node via the env, never spliced into its source
  export BHROWSER_HINT_SESSION
  BHROWSER_HINT_SESSION="$(as_shell_word "$SESSION")"
  TREE_ROOT="$(browser_get_tree_root)" || exit $?
  BHROWSER_CACHE_ROOT="$(realpath -m -- "${BHROWSER_CACHE_ROOT:-$TREE_ROOT/.cache}")"
  SESSION_DIR="$BHROWSER_CACHE_ROOT/browser.$SESSION"
  WSENDPOINT_FILE="$SESSION_DIR/ws-endpoint"
  PROFILE_DIR="$SESSION_DIR/profile"
}

# named orchestrator: fail fast on a session name that is not one plain path segment
# .why = the name becomes a dir, `browser.$session`; `a/../../x` would land outside the cache,
#        and `a` and `a/b` would nest one browser's state inside another's
browser_fail_if_session_invalid() {
  local session="$1"
  [[ "$session" =~ ^[A-Za-z0-9._-]+$ && "$session" != "." && "$session" != ".." ]] && return 0
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: invalid --session name" >&2
  echo "   context: {\"session\":\"${session//\"/\\\"}\"}" >&2
  echo "   hint: a session name holds letters, digits, dot, dash, underscore only; e.g. --session research-1" >&2
  exit 2
}

# named orchestrator: fail fast off linux
# .why = the skills read /proc and lean on flock, md5sum, grep -P, and realpath -m; on
#        another os each fails quiet, so a live browser would read as absent
browser_fail_if_not_linux() {
  [[ "$(uname -s)" == "Linux" ]] && return 0
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: the browser skills run on linux only" >&2
  echo "   context: {\"os\":\"$(uname -s)\"}" >&2
  echo "   hint: run them on a linux box or in a linux container" >&2
  exit 2
}

# named orchestrator: fail fast when HOME is unset
# .why = the chromium cache (~/.cache/ms-playwright) and the cdp port lock (~/.cache/bhrowser)
#        live under HOME; with HOME empty, playwright resolves its cache to a relative path in
#        the cwd, so chromium would read as absent and an install would land in the cwd
browser_fail_if_home_unset() {
  [[ -n "${HOME:-}" ]] && return 0
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: HOME is unset" >&2
  echo "   hint: chromium and the cdp port lock live under \$HOME/.cache; set HOME, then retry" >&2
  exit 2
}

# named orchestrator: fail fast when a host tool the skills shell out to is absent
# .why = a probe that pipes an absent tool reads as "no answer", so absence must fail loud first
# .note = call from the main shell, never inside $(...), so the exit stops the skill
browser_fail_if_tool_absent() {
  local tool="$1"
  local package="$2"
  command -v "$tool" > /dev/null 2>&1 && return 0
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: $tool is absent on this box" >&2
  echo "   hint: the browser skills shell out to $tool. install it, then retry:" >&2
  echo "     sudo apt-get install $package" >&2
  exit 2
}

# named transformer: extract webSocketDebuggerUrl from the cdp version json on a port
# .note = empty when no cdp answers the port; curl's presence is checked at session init
# .note = --noproxy, so an http_proxy on the box never swallows a loopback probe
get_ws_endpoint_on_port() {
  local port="$1"
  curl -s --noproxy '*' --max-time 2 "http://localhost:$port/json/version" \
    | grep -oP '"webSocketDebuggerUrl"\s*:\s*"\K[^"]+' || true
}

# named transformer: get the cdp port of this namespace's live browser, if any
# .why = the profile holder's own command line names the port it was launched on.
#        a port belongs to this namespace only when the verified holder of this profile
#        bound it and it answers cdp, so a foreign listener never reads as ours
# .note = chromium writes no DevToolsActivePort file for a fixed --remote-debugging-port
# .note = browser.start serializes port pick → cdp ready under a per-user lock, so no two
#         chromium processes of one user launch on one port, and the port's answer is the holder's
browser_get_owned_port() {
  local holder_pid port
  holder_pid=$(browser_get_profile_holder_pid)
  [[ -n "$holder_pid" ]] || return 0
  # .note = unanchored: chromium rewrites its process title, so args may be space-joined
  port=$(grep -oaP -- '--remote-debugging-port=\K[0-9]+' "/proc/$holder_pid/cmdline" 2> /dev/null | head -1 || true)
  [[ -n "$port" ]] || return 0
  # .note = three probes: one slow answer on a loaded box must not read a live browser as an
  #         orphan, since the next browser.start reaps an orphan
  local attempt
  for attempt in 1 2 3; do
    if [[ -n "$(get_ws_endpoint_on_port "$port")" ]]; then
      echo "$port"
      return 0
    fi
    [[ $attempt -lt 3 ]] && sleep 0.5
  done
  return 0
}

# named transformer: get the pid of the live chromium that holds this namespace's profile, if any
# .why = chromium's SingletonLock (host-pid) names the profile's holder even when its cdp
#        port is gone; an orphan that holds the profile blocks every new launch on it
# .note = the holder must name this profile in its own command line, so a reused pid
#         from an unrelated process never reads as ours
# .note = a 0.1.x browser names its profile relative to the cwd it launched from;
#         that relative path, read from the holder's own cwd, is this profile too
browser_get_profile_holder_pid() {
  local lock_file="$PROFILE_DIR/SingletonLock"
  [[ -L "$lock_file" ]] || return 0
  local lock_target pid
  lock_target=$(readlink "$lock_file")
  pid="${lock_target##*-}"
  [[ "$pid" =~ ^[0-9]+$ ]] || return 0
  if grep -qaF -- "--user-data-dir=$PROFILE_DIR" "/proc/$pid/cmdline" 2> /dev/null; then
    echo "$pid"
    return 0
  fi
  local holder_cwd profile_dir_absolute
  holder_cwd=$(readlink "/proc/$pid/cwd" 2> /dev/null || true)
  profile_dir_absolute=$(realpath -m -- "$PROFILE_DIR")
  if [[ -n "$holder_cwd" && "$profile_dir_absolute" == "$holder_cwd/"* ]] \
    && grep -qaF -- "--user-data-dir=${profile_dir_absolute#"$holder_cwd/"}" "/proc/$pid/cmdline" 2> /dev/null; then
    echo "$pid"
  fi
  return 0
}

# named communicator: hold this namespace's lock until the skill exits
# .why = a start and a stop in one namespace must never interleave (a stop must not
#        kill a chromium mid-launch, nor two starts race to two chromium processes)
# .note = fd 9 stays open for the rest of the skill; browser.start closes it for chromium
browser_hold_namespace_lock() {
  browser_fail_if_tool_absent flock util-linux
  browser_findsert_session_dir
  exec 9> "$SESSION_DIR/.namespace.lock"
  flock 9
}

# named communicator: findsert this namespace's session dir, ignored by git
# .why = the dir holds a profile and cookies (storageState.json); a repo that does not
#        ignore .cache must never stage them, so each writer of the dir goes through here
# .note = mode 700 keeps the profile files from other users; it does not guard the live
#         browser: its cdp port takes no auth, so any local user can drive it while it runs
browser_findsert_session_dir() {
  mkdir -p "$SESSION_DIR"
  chmod 700 "$SESSION_DIR"
  if [[ ! -f "$SESSION_DIR/.gitignore" ]]; then
    echo '*' > "$SESSION_DIR/.gitignore"
  fi
}

# named orchestrator: stop the given pids, then wait for each to exit
# .why = a new chromium on a profile still held by the prior one hands off to it and exits
# .note = SIGTERM first, so chromium flushes cookies to the profile; SIGKILL after 5s
# .note = a pid that outlives SIGKILL for 10s fails loud; a silent return would let the
#         caller launch onto a profile that is still held
kill_pids_and_wait() {
  if [[ $# -eq 0 ]]; then
    return 0
  fi
  kill -TERM "$@" > /dev/null 2>&1 || true
  for _ in $(seq 1 50); do
    if ! is_any_pid_alive "$@"; then
      return 0
    fi
    sleep 0.1
  done
  kill -9 "$@" > /dev/null 2>&1 || true
  for _ in $(seq 1 100); do
    if ! is_any_pid_alive "$@"; then
      return 0
    fi
    sleep 0.1
  done
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: chromium did not exit after SIGKILL" >&2
  echo "   pids: $*" >&2
  echo "   hint: the process may be stuck in the kernel (state D). check it, then retry:" >&2
  echo "     ps -o pid,stat,cmd -p $*" >&2
  exit 1
}

# named transformer
# .what = check if any of the given pids still lives
# .why = kill_pids_and_wait polls it until every pid it killed is gone
# .note = a zombie (state Z) has exited and freed its profile + port; only its parent's
#         reap is left, which this skill cannot force, so a zombie reads as gone
is_any_pid_alive() {
  local pid stat_line state
  for pid in "$@"; do
    stat_line=$(cat "/proc/$pid/stat" 2> /dev/null || true)
    state="${stat_line##*) }"
    state="${state%% *}"
    if [[ -n "$stat_line" && "$state" != "Z" ]]; then
      return 0
    fi
  done
  return 1
}

# discover this namespace's ws endpoint from its live profile holder
# .why = the state file can outlive its browser (a closed window, a crash), and its port
#        can then answer for another tree; only the live holder of this profile is ours
# .note = the state file is rewritten from the holder, or removed when none lives
browser_discover_endpoint() {
  local owned_port
  owned_port=$(browser_get_owned_port)
  if [[ -z "$owned_port" ]]; then
    rm -f "$WSENDPOINT_FILE"
    return 0
  fi
  BROWSER_WS_ENDPOINT=$(get_ws_endpoint_on_port "$owned_port")
  echo "$BROWSER_WS_ENDPOINT" > "$WSENDPOINT_FILE"
}

# named transformer: get the start mode a hint should suggest on this box
# .note = a box with no display cannot open a HEADFUL window
as_hint_start_mode() {
  if [[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]]; then
    echo "HEADFUL"
    return 0
  fi
  echo "HEADLESS"
}

# require BROWSER_WS_ENDPOINT or fail
browser_require_endpoint() {
  browser_discover_endpoint
  if [[ -z "${BROWSER_WS_ENDPOINT:-}" ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: no browser found" >&2
    echo "   context: {\"tree\":\"$TREE_ROOT\",\"session\":\"$SESSION\"}" >&2
    echo "   hint: browsers live per git tree; start one in this tree first, then retry:" >&2
    echo "     rhx browser.start --session $(as_shell_word "$SESSION") --mode $(as_hint_start_mode)" >&2
    exit 2
  fi
}

# generate output prefix with timestamp
browser_init_output() {
  local tab_index="$1"
  if [[ -z "${OUTPUT_PREFIX:-}" ]]; then
    ISOTIME=$(date -u +%Y%m%dT%H%M%SZ)
    OUTPUT_PREFIX="$SESSION_DIR/snapshot.$ISOTIME.tab$tab_index"
    browser_findsert_session_dir
    mkdir -p "$OUTPUT_PREFIX"
  fi
}

# validate tab index exists
# .note - --tab is ABSOLUTE position in pages array
# .note - --url is VERIFICATION only (not a filter to find tabs)
browser_validate_tab() {
  local tab_index="$1"
  local urls_raw read_exit_code
  # .note = the count comes from the one tab reader, so it counts the list the guard checks
  # .note = capture exit code explicitly (command substitution swallows it)
  urls_raw=$(browser_get_all_tab_urls) || read_exit_code=$?
  if [[ ${read_exit_code:-0} -ne 0 ]]; then
    exit "${read_exit_code}"
  fi
  local -a tab_urls=()
  [[ -n "$urls_raw" ]] && mapfile -t tab_urls <<< "$urls_raw"
  local tab_count="${#tab_urls[@]}"

  # compute absolute index via named transformer
  local abs_index
  abs_index=$(get_absolute_tab_index "$tab_index" "$tab_count")

  # validate absolute index is in bounds
  if [[ "$abs_index" -lt 0 || "$abs_index" -ge "$tab_count" ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: tab not found" >&2
    echo "   context: {\"tabIndex\":$tab_index,\"absoluteIndex\":$abs_index,\"availableTabs\":\"0 to $((tab_count - 1))\"}" >&2
    echo "   hint: list the tabs, then retry with an index it shows:" >&2
    echo "     rhx browser.describe$(browser_get_session_flag)" >&2
    exit 2
  fi
}

# derive the first-guess cdp port for this namespace (9222-9999 range)
# .why  = keyed on the physical state dir, so two trees (or two sessions) derive apart
# .note = only browser.start reads this; every other skill reads the state file
# .note = realpath -m resolves the physical path with no need for the dir to exist, so the
#         derivation creates naught
browser_cdp_port() {
  local namespace_key
  namespace_key="$(realpath -m "$SESSION_DIR")"
  local hash
  hash=$(get_session_hash "$namespace_key")
  echo $((9222 + (16#$hash % 778)))
}

# get browser.action args
# sets: PLAYBOOK, TAB_INDEX, EXPECTED_URL, SESSION
browser_get_action_args() {
  PLAYBOOK=""
  TAB_INDEX="0"
  EXPECTED_URL=""
  SESSION="default"
  while [[ $# -gt 0 ]]; do
    case $1 in
      --play) browser_fail_if_flag_value_absent "$@"; PLAYBOOK="$2"; shift 2 ;;
      --tab) browser_fail_if_flag_value_absent "$@"; browser_fail_if_tab_invalid "$2"; TAB_INDEX="$2"; shift 2 ;;
      --url) browser_fail_if_flag_value_absent "$@"; EXPECTED_URL="$2"; shift 2 ;;
      --session) browser_fail_if_flag_value_absent "$@"; SESSION="$2"; shift 2 ;;
      --repo|--role|--skill|--local|--global)
        shift
        if is_passthrough_value "${1:-}"; then shift; fi
        ;;
      --) shift ;;
      *) browser_fail_if_unknown_flag "$1"; shift ;;
    esac
  done
}

# get browser.start args
# sets: MODE, SESSION, REFRESH
browser_get_start_args() {
  MODE=""
  SESSION="default"
  REFRESH=""
  while [[ $# -gt 0 ]]; do
    case $1 in
      --mode) browser_fail_if_flag_value_absent "$@"; MODE="$2"; shift 2 ;;
      --session) browser_fail_if_flag_value_absent "$@"; SESSION="$2"; shift 2 ;;
      --refresh) REFRESH="true"; shift ;;
      *) browser_fail_if_unknown_flag "$1"; shift ;;
    esac
  done
}

# get browser.stop args
# sets: SESSION
browser_get_stop_args() {
  SESSION="default"
  while [[ $# -gt 0 ]]; do
    case $1 in
      --session) browser_fail_if_flag_value_absent "$@"; SESSION="$2"; shift 2 ;;
      *) browser_fail_if_unknown_flag "$1"; shift ;;
    esac
  done
}

# get browser.describe args
# sets: SESSION
browser_get_describe_args() {
  SESSION="default"
  while [[ $# -gt 0 ]]; do
    case $1 in
      --session) browser_fail_if_flag_value_absent "$@"; SESSION="$2"; shift 2 ;;
      *) browser_fail_if_unknown_flag "$1"; shift ;;
    esac
  done
}

# get browser.session main args
# sets: SUBCOMMAND, SESSION, FROM_SOURCE
browser_get_session_main_args() {
  SUBCOMMAND=""
  SESSION=""
  FROM_SOURCE=""
  while [[ $# -gt 0 ]]; do
    case $1 in
      get|set|del)
        SUBCOMMAND="$1"
        shift
        ;;
      --session) browser_fail_if_flag_value_absent "$@"; SESSION="$2"; shift 2 ;;
      --from) browser_fail_if_flag_value_absent "$@"; FROM_SOURCE="$2"; shift 2 ;;
      --repo|--role|--skill|--local|--global)
        shift
        if is_passthrough_value "${1:-}"; then shift; fi
        ;;
      --) shift ;;
      *) browser_fail_if_unknown_flag "$1"; shift ;;
    esac
  done
}

# get browser.snapshot main args
# sets: SUBCOMMAND, TAB_INDEX, EXPECTED_URL, SESSION, OUTPUT_PREFIX, USE_FOCUSED_TAB
browser_get_snapshot_main_args() {
  SUBCOMMAND=""
  TAB_INDEX=""
  EXPECTED_URL=""
  SESSION="default"
  OUTPUT_PREFIX=""
  USE_FOCUSED_TAB=""
  AWAIT_STATE=""
  while [[ $# -gt 0 ]]; do
    case $1 in
      screenshot|screen|html|meta|console|network|storage)
        SUBCOMMAND="$1"
        shift
        ;;
      --await) browser_fail_if_flag_value_absent "$@"; browser_fail_if_await_invalid "$2"; AWAIT_STATE="$2"; shift 2 ;;
      --tab) browser_fail_if_flag_value_absent "$@"; browser_fail_if_tab_invalid "$2"; TAB_INDEX="$2"; shift 2 ;;
      --focused) USE_FOCUSED_TAB="true"; shift ;;
      --url) browser_fail_if_flag_value_absent "$@"; EXPECTED_URL="$2"; shift 2 ;;
      --session) browser_fail_if_flag_value_absent "$@"; SESSION="$2"; shift 2 ;;
      --output) browser_fail_if_flag_value_absent "$@"; OUTPUT_PREFIX="$2"; shift 2 ;;
      --repo|--role|--skill|--local|--global)
        shift
        if is_passthrough_value "${1:-}"; then shift; fi
        ;;
      --) shift ;;
      *) browser_fail_if_unknown_flag "$1"; shift ;;
    esac
  done
}

# get common snapshot subcommand args
# sets: TAB_INDEX, OUTPUT_PREFIX, SESSION, STANDALONE_MODE, AWAIT_STATE, EXPECTED_URL, USE_FOCUSED_TAB
browser_get_snapshot_args() {
  STANDALONE_MODE=""
  AWAIT_STATE=""
  EXPECTED_URL=""
  USE_FOCUSED_TAB=""

  # composite mode: the parent snapshot hands over this namespace's endpoint, the tab as an
  # absolute index, and that tab's full url, under internal names only. each child re-checks
  # the url, so a tab that moved between children fails loud instead of a wrong capture
  if [[ -n "${BHROWSER_HANDOFF_TAB_INDEX:-}" ]]; then
    BROWSER_WS_ENDPOINT="${BHROWSER_HANDOFF_WS_ENDPOINT:-}"
    TAB_INDEX="$BHROWSER_HANDOFF_TAB_INDEX"
    EXPECTED_URL="${BHROWSER_HANDOFF_URL:-}"
    OUTPUT_PREFIX="${BHROWSER_HANDOFF_OUTPUT_PREFIX:-}"
    SESSION="${BHROWSER_HANDOFF_SESSION:-default}"
    AWAIT_STATE="${BHROWSER_HANDOFF_AWAIT_STATE:-}"
    browser_verify_tab_url "$TAB_INDEX" "$EXPECTED_URL"
    return 0
  fi

  # standalone mode: the tab comes from args only, never from the env
  STANDALONE_MODE="true"
  TAB_INDEX=""
  OUTPUT_PREFIX=""
  while [[ $# -gt 0 ]]; do
    case $1 in
      --tab) browser_fail_if_flag_value_absent "$@"; browser_fail_if_tab_invalid "$2"; TAB_INDEX="$2"; shift 2 ;;
      --focused) USE_FOCUSED_TAB="true"; shift ;;
      --output) browser_fail_if_flag_value_absent "$@"; OUTPUT_PREFIX="$2"; shift 2 ;;
      --session) browser_fail_if_flag_value_absent "$@"; SESSION="$2"; shift 2 ;;
      --await) browser_fail_if_flag_value_absent "$@"; browser_fail_if_await_invalid "$2"; AWAIT_STATE="$2"; shift 2 ;;
      --url) browser_fail_if_flag_value_absent "$@"; EXPECTED_URL="$2"; shift 2 ;;
      *) browser_fail_if_unknown_flag "$1"; shift ;;
    esac
  done

  # require --tab+--url OR --focused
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

  browser_init_session "${SESSION:-default}"
  browser_require_endpoint

  # pick the tab: --focused finds it; --tab must carry --url to verify it
  if [[ -n "${USE_FOCUSED_TAB:-}" ]]; then
    browser_set_focused_tab_selection
  fi
  if [[ -z "${USE_FOCUSED_TAB:-}" ]]; then
    browser_set_verified_tab_selection
  fi

  browser_init_output "$TAB_INDEX"
}

# named orchestrator: find the focused tab and its url
# sets: TAB_INDEX, EXPECTED_URL
browser_set_focused_tab_selection() {
  local find_exit_code get_url_exit_code
  # .note = capture exit code explicitly (command substitution swallows it)
  TAB_INDEX=$(browser_find_focused_tab) || find_exit_code=$?
  if [[ ${find_exit_code:-0} -ne 0 ]]; then
    exit "${find_exit_code}"
  fi

  # no tab holds focus: fail, as browser.describe shows no ← focused marker
  if is_invalid_focused_tab_index "$TAB_INDEX"; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: no focused tab found" >&2
    echo "   hint: run browser.describe to list tabs or specify --tab N --url pattern" >&2
    exit 2
  fi

  # get the url of the focused tab for output
  # .note = capture exit code explicitly (command substitution swallows it)
  EXPECTED_URL=$(browser_get_tab_url "$TAB_INDEX") || get_url_exit_code=$?
  if [[ ${get_url_exit_code:-0} -ne 0 ]]; then
    exit "${get_url_exit_code}"
  fi

  # pin the focused tab; the ts entry re-checks its url on the connection that captures
  TAB_PIN_INDEX="$TAB_INDEX"
  TAB_URL="$EXPECTED_URL"
}

# named orchestrator: verify the --tab selection against its --url
browser_set_verified_tab_selection() {
  # require --url with --tab (pit-of-success)
  if [[ -z "${EXPECTED_URL:-}" ]]; then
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

# find the focused tab index
# .note = -1 when no tab holds focus, as browser.describe reports it; the caller fails with a ✋
browser_find_focused_tab() {
  browser_read_tabs focused
}

# named orchestrator: get the url of one tab, scheme stripped (empty if no such tab)
# .note = reads through browser_get_all_tab_urls, so one cdp read serves both lookups
browser_get_tab_url() {
  local tab_index="$1"
  local urls_raw
  urls_raw=$(browser_get_all_tab_urls) || return $?
  local -a tab_urls=()
  [[ -n "$urls_raw" ]] && mapfile -t tab_urls <<< "$urls_raw"
  local abs_index
  abs_index=$(get_absolute_tab_index "$tab_index" "${#tab_urls[@]}")
  if [[ "$abs_index" -lt 0 || "$abs_index" -ge "${#tab_urls[@]}" ]]; then
    return 0
  fi
  as_url_without_scheme "${tab_urls[$abs_index]}"
}

# named communicator: list every tab url, one per line, in tab order
browser_get_all_tab_urls() {
  browser_read_tabs urls
}

# named communicator: read the tab list through the one tab reader, browser.tabs.ts
# .why  = the guard, describe and every capture read tabs through getPagesFromPrimaryContext,
#         so they name a tab alike by construction, never by copies of one expression
# .note = the reader prints its own ✋ / 💥 on stderr and exits 2 / 1; the caller relays it
browser_read_tabs() {
  local read="$1"
  # .note = a handoff child may run with no init; its session then comes from the handoff
  local hint_session="${BHROWSER_HINT_SESSION:-$(as_shell_word "${SESSION:-default}")}"
  NO_COLOR=1 FORCE_COLOR=0 browser_run_ts "$BROWSER_SKILLS_DIR/browser.tabs.ts" "$read" \
    --wsEndpoint "$BROWSER_WS_ENDPOINT" \
    --session "$hint_session"
}

# named transformer: strip the http(s) scheme from a url
as_url_without_scheme() {
  local url="$1"
  url="${url#https://}"
  echo "${url#http://}"
}

# named transformer: quote a value as one single-quoted shell word
# .why = hints print tab urls a page controls (history.replaceState can set any path or
#        fragment); a raw quote in that url must never split the pasted hint into two commands
as_shell_quoted() {
  local value="$1"
  local quote_escaped="'\\''"
  printf "'%s'" "${value//\'/$quote_escaped}"
}

# named transformer: a shell word as-is when it holds only safe characters, else quoted
# .why = keeps common hints legible (--session test) while a hostile value stays one word
as_shell_word() {
  local value="$1"
  if [[ "$value" =~ ^[A-Za-z0-9._/@%+=,:-]+$ ]]; then
    printf '%s' "$value"
    return 0
  fi
  as_shell_quoted "$value"
}

# named transformer: get the rhx command name of the skill that runs now
# .why = the hint prints a corrected command the caller can copy as-is
browser_get_skill_cmd() {
  local name
  name=$(basename "$0" .sh)
  if [[ "$name" == "browser.snapshot" && -n "${SUBCOMMAND:-}" ]]; then
    echo "browser.snapshot $SUBCOMMAND"
    return 0
  fi
  # .note = a playbook retry must carry its --play, or the pasted hint fails on --play required
  if [[ "$name" == "browser.action" && -n "${PLAYBOOK_GIVEN:-}" ]]; then
    echo "browser.action --play $(as_shell_word "$PLAYBOOK_GIVEN")"
    return 0
  fi
  echo "${name/browser.snapshot./browser.snapshot }"
}

# named transformer: get the --session suffix for a hint command (empty for default)
browser_get_session_flag() {
  if [[ "$SESSION" == "default" ]]; then
    return 0
  fi
  echo " --session $(as_shell_word "$SESSION")"
}

# named communicator
# .what = emit the candidate tabs (index + url) as a tree branch on stderr
# .why = a --url miss or ambiguity names the tabs to pick from, so the retry is one edit
emit_url_candidates() {
  local -n candidate_indexes_ref=$1
  local -n tab_urls_ref=$2
  if [[ ${#candidate_indexes_ref[@]} -eq 0 ]]; then
    echo "   ├─ candidates: none" >&2
    return 0
  fi
  echo "   ├─ candidates" >&2
  local last_position=$((${#candidate_indexes_ref[@]} - 1))
  local position=0
  for candidate_index in "${candidate_indexes_ref[@]}"; do
    local branch="├─"
    if [[ $position -eq $last_position ]]; then branch="└─"; fi
    echo "   │  $branch tab $candidate_index: $(as_url_without_scheme "${tab_urls_ref[$candidate_index]}")" >&2
    position=$((position + 1))
  done
}

# verify the tab's url contains --url, and that no other tab does (VERIFICATION, not filter)
# .note - --url is a VERIFICATION KEY to confirm you have the right tab
# .note - --url does NOT search/filter tabs; --tab is the ABSOLUTE index
# .note - contains match; more than one tab with the fragment = ambiguous, fail fast
#         (else a citation could land on the wrong article)
# .note - the selected tab's full url always passes, and so do tabs that share it,
#         so the ambiguity hint's retry (the full url) can never fail the same way
browser_verify_tab_url() {
  local tab_index="$1"
  local expected_url="$2"
  local urls_raw node_exit_code
  # .note = capture exit code explicitly (command substitution swallows it)
  urls_raw=$(browser_get_all_tab_urls) || node_exit_code=$?

  # propagate node exit code if it failed
  # .note = node already emitted error to stderr, just propagate code
  if [[ ${node_exit_code:-0} -ne 0 ]]; then
    exit "${node_exit_code}"
  fi

  # compare without the scheme, so 'example.com' and 'https://example.com' both match
  local -a tab_urls=()
  mapfile -t tab_urls <<< "$urls_raw"
  local abs_index expected actual
  abs_index=$(get_absolute_tab_index "$tab_index" "${#tab_urls[@]}")
  expected=$(as_url_without_scheme "$expected_url")
  actual=$(as_url_without_scheme "${tab_urls[$abs_index]:-}")

  # pin the tab from the read that proves it; the ts entry re-checks TAB_URL on its own
  # connection, so a tab list that changes after this read fails loud, never lands elsewhere
  TAB_PIN_INDEX="$abs_index"
  TAB_URL="${tab_urls[$abs_index]:-}"

  # collect every tab whose url contains --url
  local -a candidate_indexes=()
  local index
  for index in "${!tab_urls[@]}"; do
    if [[ "$(as_url_without_scheme "${tab_urls[$index]}")" == *"$expected"* ]]; then
      candidate_indexes+=("$index")
    fi
  done

  local skill_cmd session_flag
  skill_cmd=$(browser_get_skill_cmd)
  session_flag=$(browser_get_session_flag)

  # reject: the selected tab does not hold the fragment
  if [[ "$actual" != *"$expected"* ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: tab url does not contain --url" >&2
    echo "   ├─ tab: $tab_index" >&2
    echo "   ├─ --url: $expected" >&2
    echo "   ├─ actual: $actual" >&2
    emit_url_candidates candidate_indexes tab_urls
    if [[ ${#candidate_indexes[@]} -eq 1 ]]; then
      echo "   └─ hint: the pattern lives on tab ${candidate_indexes[0]}:" >&2
      echo "        rhx $skill_cmd --tab ${candidate_indexes[0]} --url $(as_shell_quoted "$expected_url")$session_flag" >&2
      exit 2
    fi
    # several tabs hold the fragment: one copy-paste retry per tab, each by its full url
    if [[ ${#candidate_indexes[@]} -gt 1 ]]; then
      echo "   └─ hint: the pattern lives on ${#candidate_indexes[@]} tabs; retry with the one you mean:" >&2
      for index in "${candidate_indexes[@]}"; do
        echo "        rhx $skill_cmd --tab $index --url $(as_shell_quoted "${tab_urls[$index]}")$session_flag" >&2
      done
      exit 2
    fi
    echo "   └─ hint: list tabs, then pass the index whose url holds the pattern:" >&2
    echo "        rhx browser.describe --session $(as_shell_word "$SESSION")" >&2
    exit 2
  fi

  # accept: --url names the selected tab's full url, so no other tab can be the one meant
  if [[ "${expected%/}" == "${actual%/}" ]]; then
    return 0
  fi

  # accept: every tab that holds the fragment holds the selected tab's url, so each is the same page
  local -a rival_indexes=()
  for index in "${candidate_indexes[@]}"; do
    if [[ "$(as_url_without_scheme "${tab_urls[$index]}")" != "$actual" ]]; then
      rival_indexes+=("$index")
    fi
  done
  if [[ ${#rival_indexes[@]} -eq 0 ]]; then
    return 0
  fi

  # reject: another tab also holds the fragment, so the guard cannot prove which tab was meant
  if [[ ${#candidate_indexes[@]} -gt 1 ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: --url is ambiguous — ${#candidate_indexes[@]} tabs contain it" >&2
    echo "   ├─ tab: $tab_index" >&2
    echo "   ├─ --url: $expected" >&2
    emit_url_candidates candidate_indexes tab_urls
    echo "   └─ hint: pass a --url fragment that only one tab holds, e.g.:" >&2
    echo "        rhx $skill_cmd --tab $tab_index --url $(as_shell_quoted "$actual")$session_flag" >&2
    exit 2
  fi
}

# named guard: --await takes one of the three page load states
# .why = a typo once read as "no wait", so the capture ran early with no signal
browser_fail_if_await_invalid() {
  [[ "$1" == "domcontentloaded" || "$1" == "load" || "$1" == "networkidle" ]] && return 0
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: --await must be domcontentloaded, load, or networkidle" >&2
  echo "   ├─ --await: $(as_shell_word "$1")" >&2
  echo "   └─ hint: retry with one of the three, e.g. --await load" >&2
  exit 2
}

# named guard: --tab takes a whole number, negative from the end
# .why = a bare word or a decimal reached bash arithmetic and died as `unbound variable`, exit 1
browser_fail_if_tab_invalid() {
  [[ "$1" =~ ^-?[0-9]+$ ]] && return 0
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: --tab must be a whole number" >&2
  echo "   ├─ --tab: $(as_shell_word "$1")" >&2
  echo "   └─ hint: pass a tab index from browser.describe (0, 1, ...; -1 is the last)" >&2
  exit 2
}

# named guard: a playbook on one of several tabs needs a --url that names its tab
# .why = tab order over cdp is not open order (a new tab need not land last), so a bare
#        --tab N can land on any tab; a playbook mutates, so it must prove its tab, as a
#        snapshot does
# .note = one tab needs no proof: there is no other tab to land on. it is pinned from this
#         read, so a second tab that opens after it fails the act-time url check
# sets: TAB_PIN_INDEX, TAB_URL (when one tab is open)
browser_fail_if_tab_unpinned() {
  local urls_raw read_exit_code
  # .note = capture exit code explicitly (command substitution swallows it)
  urls_raw=$(browser_get_all_tab_urls) || read_exit_code=$?
  if [[ ${read_exit_code:-0} -ne 0 ]]; then
    exit "${read_exit_code}"
  fi
  local -a tab_urls=()
  [[ -n "$urls_raw" ]] && mapfile -t tab_urls <<< "$urls_raw"
  if [[ ${#tab_urls[@]} -le 1 ]]; then
    TAB_PIN_INDEX=$(get_absolute_tab_index "$TAB_INDEX" "${#tab_urls[@]}")
    TAB_URL="${tab_urls[$TAB_PIN_INDEX]:-}"
    return 0
  fi

  local -a candidate_indexes=("${!tab_urls[@]}")
  local skill_cmd session_flag index
  skill_cmd=$(browser_get_skill_cmd)
  session_flag=$(browser_get_session_flag)
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: --url required — ${#tab_urls[@]} tabs open" >&2
  echo "   ├─ why: tab order is not open order; --url proves which tab the playbook drives" >&2
  emit_url_candidates candidate_indexes tab_urls
  echo "   └─ hint: retry with the tab you mean:" >&2
  for index in "${candidate_indexes[@]}"; do
    echo "        rhx $skill_cmd --tab $index --url $(as_shell_quoted "${tab_urls[$index]}")$session_flag" >&2
  done
  exit 2
}

# check if --help flag is present in args
browser_has_help_flag() {
  for arg in "$@"; do
    if [[ "$arg" == "--help" || "$arg" == "-h" ]]; then
      return 0
    fi
  done
  return 1
}

# emit help for a skill
# usage: HELP_EXAMPLE='rhx …' browser_emit_help "skill-name" "purpose" "usage" "options..."
# options format: "  --flag: description"
# HELP_EXAMPLE = one copy-paste call for the common case; printed above the options
browser_emit_help() {
  local skill_name="$1"
  local purpose="$2"
  local usage="$3"
  shift 3

  echo "🦎 lets get some sun..."
  echo ""
  echo "📽️ $skill_name --help"
  echo "   ├─ purpose: $purpose"
  echo "   ├─ usage: $usage"
  if [[ -n "${HELP_EXAMPLE:-}" ]]; then
    echo "   ├─ example: $HELP_EXAMPLE"
  fi
  echo "   └─ options"

  local last_index=$(($# - 1))
  local i=0
  for option in "$@"; do
    if [[ $i -eq $last_index ]]; then
      echo "      └─ $option"
    else
      echo "      ├─ $option"
    fi
    i=$((i + 1))
  done

  exit 0
}
