#!/usr/bin/env bash
######################################################################
# .what = stop the persistent browser started via browser.start
#
# .why  = clean shutdown of browser and state file
#
# usage:
#   rhx browser.stop
#   rhx browser.stop --session test1   # specific session
#
# guarantee:
#   - kills this session's browser: the chromium its record names (endpoint
#     written or not), else, for a prior-version start, whatever holds its
#     CDP port; exits 1, before any success line or state removal, if it
#     outlives the kill
#   - a port held by a browser this session never started (two names that
#     hash to one port) is left alone, and said so
#   - run from a dir with no state of the session while its port is held,
#     exits 2: that holder may be this session, run from elsewhere
#   - stops the Xvfb and mirror only where this session's start or switch
#     made them (read from display.json); a host display is never touched
#   - exits 1, before any success line, if one of them survives its stop
#   - removes state file
#   - idempotent (safe to run if browser already stopped)
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"
source "$(dirname "${BASH_SOURCE[0]}")/browser.display.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  browser_emit_help \
    "browser.stop" \
    "stop a persistent browser" \
    "browser.stop [--session NAME]" \
    "--help: show this message" \
    "--session NAME: browser session name (default: default)" \
    "run it from the directory the session started in; from any other, it exits 2 and leaves the browser alone"
fi

# parse args via named function
browser_get_stop_args "$@"

browser_init_session "$SESSION"
browser_display_init
CDP_PORT=$(browser_cdp_port)

# named transformer: check if any process holds the CDP port
is_port_held() {
  fuser "$CDP_PORT/tcp" > /dev/null 2>&1
}

# named transformer: check if this session's own browser is alive
# .note = two session names can hash to one port; a browser this session never started is not
#         this stop's to kill. the record decides first (its chromium alive as this session's),
#         endpoint written or not; with no record (a start from the prior version), the port's
#         browser must answer with the very browser id the endpoint names, so a stale endpoint
#         never licenses a kill of another session's browser
is_browser_active() {
  if [[ -f "$DISPLAY_RECORD_FILE" ]]; then
    is_recorded_chromium_alive
    return
  fi
  [[ -f "$WSENDPOINT_FILE" ]] && is_port_held && is_endpoint_answered_on_port "$(cat "$WSENDPOINT_FILE")" "$CDP_PORT"
}

# named transformer: kill this session's browser if active
# .note = with a record, the recorded chromium pid is killed, whether or not it holds the port yet,
#         so a port another session holds is never touched; a port kill is for a prior-version
#         start alone, which recorded no pid
kill_browser_if_active() {
  if ! is_browser_active; then
    return 1
  fi
  if [[ -f "$DISPLAY_RECORD_FILE" ]]; then
    browser_display_read_record
    stop_pid_if_alive_as "$RECORD_CHROMIUM_PID" "chrome"
    return 0
  fi
  fuser -k "$CDP_PORT/tcp" > /dev/null 2>&1 || true
  return 0
}

# named transformer: remove state file if present
remove_state_file_if_present() {
  if [[ -f "$WSENDPOINT_FILE" ]]; then
    rm -f "$WSENDPOINT_FILE"
    return 0
  fi
  return 1
}

# named transformer: check if this directory holds no state of the session at all
# .note = session state lives under the dir the session started in; from any other dir, the
#         port's holder may be this very session, so it cannot be called foreign
has_no_session_state_here() {
  [[ ! -f "$WSENDPOINT_FILE" && ! -f "$DISPLAY_RECORD_FILE" ]]
}

# a held port with no state here: this session from another dir, or another session on its
# port; either way, not ours to kill from here, and not safe to call stopped
if is_port_held && has_no_session_state_here; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: this directory holds no record of the session; the browser on its port was left alone" >&2
  echo "   context: {\"session\":\"$SESSION\",\"port\":$CDP_PORT,\"dir\":\"$PWD\"}" >&2
  echo "   hint: run it from the directory the session started in; its start output names it (to stop: cd <dir> && rhx browser.stop --session $SESSION). if the port is another session's (two names that hash to one port), stop that session instead" >&2
  exit 2
fi

# determine status before action
BROWSER_ACTIVE=""
BROWSER_FOREIGN=""
if is_browser_active; then
  BROWSER_ACTIVE="true"
elif is_port_held; then
  BROWSER_FOREIGN="true"
fi

# named orchestrator: wait up to 2s for the cdp port to free; return 1 if a process still holds it
await_browser_gone() {
  for _ in $(seq 1 20); do
    is_browser_active || return 0
    sleep 0.1
  done
  return 1
}

# named orchestrator: check if a browser was active before the kill and still holds its port after
# args (named, key=value): was_active ("true" if a browser held the port before the kill)
is_browser_survived_kill() {
  local was_active=""
  local "$@"
  [[ "$was_active" == "true" ]] && ! await_browser_gone
}

# emit the survived-stop failure: cause, context, hint
# args (named, key=value): session cdp_port
emit_browser_survived() {
  local session="" cdp_port=""
  local "$@"
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: the browser survived its stop" >&2
  echo "   context: {\"session\":\"$session\",\"port\":$cdp_port}" >&2
  echo "   hint: if a rerun fails too, find the holder via fuser -v $cdp_port/tcp; rerun it: $(get_display_cmd_prefix)rhx browser.stop --session $session" >&2
}

# kill browser
# .note = || true because return 1 means "no browser found", not failure
kill_browser_if_active || true

# fail loud (exit 1) before any state removal if the browser outlived its kill, so a rerun still finds it
if is_browser_survived_kill was_active="$BROWSER_ACTIVE"; then
  emit_browser_survived session="$SESSION" cdp_port="$CDP_PORT"
  exit 1
fi

# clean up state
STATE_FILE_REMOVED=""
if remove_state_file_if_present; then
  STATE_FILE_REMOVED="true"
fi

# stop the mirror and Xvfb this session made, if any
browser_display_teardown

# fail loud before any success line, if a display process survived its stop
browser_display_fail_if_teardown_survived

# turtle shell header
echo "🦎 suns down"
echo ""
echo "📽️ browser.stop"
echo "   ├─ session: $SESSION"
echo "   ├─ port: $CDP_PORT"
echo "   │"
if [[ -n "$BROWSER_ACTIVE" ]]; then
  echo "   ├─ browser: stopped"
elif [[ -n "$BROWSER_FOREIGN" ]]; then
  echo "   ├─ browser: not this session's (another browser holds the port; left alone)"
else
  echo "   ├─ browser: no browser found"
fi
echo "   ├─ mirror: $TEARDOWN_MIRROR"
echo "   ├─ xvfb: $TEARDOWN_XVFB"
if [[ -n "$STATE_FILE_REMOVED" ]]; then
  echo "   └─ state: removed"
else
  echo "   └─ state: no state file"
fi
