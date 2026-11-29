#!/usr/bin/env bash
######################################################################
# .what = read or switch where a live headful browser is seen:
#         ghost (off every screen) or shown (on your screen)
#
# .why  = a human can take a look at a clone's browser mid-flow (a
#         captcha, a login), then send it back off their screen, with
#         no restart, no lost page, and the same cdp endpoint
#
# usage:
#   rhx browser.display get --session S
#   rhx browser.display set --session S --to shown
#   rhx browser.display set --session S --to ghost
#
# guarantee:
#   - chrome never restarts: it stays on its per-session Xvfb; shown
#     is a mirror window onto that Xvfb, drawn on your screen
#   - get reads the live processes and changes none: a mirror you
#     closed by hand reads as ghost (its x11vnc exits with the window),
#     and a dead chromium reads as gone, with the stop that cleans up
#   - set --to shown runs only from a human terminal (a tty); a clone
#     asks the human to run it, since a window on their screen is their call
#   - set --to ghost is open to all; it only removes a window
#   - set is idempotent: a switch to the current state changes no process
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"
source "$(dirname "${BASH_SOURCE[0]}")/browser.display.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  browser_emit_help \
    "browser.display" \
    "read or switch where a live headful browser is seen" \
    "browser.display get [--session NAME] | set --to ghost|shown [--session NAME]" \
    "--help: show this message" \
    "--session NAME: browser session name (default: default)" \
    "get: report display: ghost | shown | none (HEADLESS), or browser: gone" \
    "set --to shown: show the browser on your screen (from your own terminal)" \
    "set --to ghost: take the browser off your screen" \
    "run it from the directory the session started in; from any other, it exits 2 and changes no process"
fi

# parse args via named function
browser_get_display_args "$@"

# require a subcommand
if [[ "$SUBCOMMAND" != "get" && "$SUBCOMMAND" != "set" ]]; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: get or set required" >&2
  echo "   context: {\"valid\":[\"get\",\"set\"]}" >&2
  echo "   │" >&2
  echo "   └─ usage" >&2
  echo "      ├─ rhx browser.display get --session $SESSION" >&2
  echo "      └─ rhx browser.display set --session $SESSION --to shown" >&2
  exit 2
fi

# validate --to before any process changes
if [[ "$SUBCOMMAND" == "set" ]] && ! is_display_value_valid "$DISPLAY_TO"; then
  browser_display_fail_invalid "$DISPLAY_TO" "--to"
fi

browser_init_session "$SESSION"
browser_display_init
CDP_PORT=$(browser_cdp_port)

# a live browser on the port, but this dir holds no state of the session: run from the wrong dir
# .note = session state is relative to the dir the session started in; a --refresh here would lose its pages
# .note = a record with no endpoint is a start under way, not a wrong dir; the record decides below
if [[ ! -f "$WSENDPOINT_FILE" && ! -f "$DISPLAY_RECORD_FILE" ]] && is_browser_alive_on_port "$CDP_PORT"; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: this directory holds no record of the session" >&2
  echo "   context: {\"session\":\"$SESSION\",\"port\":$CDP_PORT,\"dir\":\"$PWD\"}" >&2
  echo "   hint: run it from the directory the session started in; its start output names it (to show it: cd <dir> && rhx browser.display set --session $SESSION --to shown)" >&2
  exit 2
fi

# a live browser with state but no display record was started by a version that kept none
if [[ ! -f "$DISPLAY_RECORD_FILE" ]] && is_browser_alive_on_port "$CDP_PORT"; then
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: this browser has no display record" >&2
  echo "   context: {\"session\":\"$SESSION\",\"port\":$CDP_PORT,\"cause\":\"a start from a prior version, which kept no record\"}" >&2
  echo "   hint: restart it, so it gets one: rhx browser.start --session $SESSION --mode HEADFUL --refresh" >&2
  exit 2
fi

# require a display record (a start made it)
if [[ ! -f "$DISPLAY_RECORD_FILE" ]]; then
  browser_fail_no_browser
fi
browser_display_read_record

# a record whose browser died: name it gone, and point to the stop that cleans up
# .note = the recorded pid decides, so a slow probe never reads a live browser as gone
if ! is_session_browser_alive; then
  if [[ "$SUBCOMMAND" == "get" ]]; then
    # .note = a get keeps the read vibe; the gone status rides on the browser field, never the mood line
    echo "🦎 rock solid"
    echo ""
    echo "📽️ browser.display get"
    echo "   ├─ session: $SESSION"
    echo "   ├─ browser: gone (chromium no longer answers)"
    echo "   └─ to clean up: $(get_display_cmd_prefix)rhx browser.stop --session $SESSION"
    exit 0
  fi
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: the browser is gone; there is no window to show or hide" >&2
  echo "   context: {\"session\":\"$SESSION\",\"browser\":\"gone\"}" >&2
  echo "   hint: clean up, then start anew: $(get_display_cmd_prefix)rhx browser.stop --session $SESSION && rhx browser.start --session $SESSION --mode HEADFUL" >&2
  exit 2
fi

# the live state, read from the processes; a read changes no process
DISPLAY_BEFORE=$(get_display_state_live)

# emit the display report
# .note = change: "" for a get, "switched" for a set that switched, "unchanged" for a no-op set
emit_display_report() {
  local vibe="$1"
  local display_now="$2"
  local change="$3"
  echo "🦎 $vibe"
  echo ""
  echo "📽️ browser.display $SUBCOMMAND"
  echo "   ├─ session: $SESSION"
  echo "   ├─ mode: $RECORD_MODE"
  if [[ "$change" == "switched" ]]; then
    echo "   ├─ was: $DISPLAY_BEFORE"
  fi
  if [[ "$change" == "unchanged" ]]; then
    echo "   ├─ unchanged: already $DISPLAY_BEFORE"
  fi
  browser_display_emit_state_lines display="$display_now" ends_tree="true"
}

#######################################
# named orchestrator: handle display get
#######################################
handle_display_get() {
  emit_display_report "rock solid" "$DISPLAY_BEFORE" ""
  exit 0
}

# report a signal mid-switch, then exit 130; the caller's trap already stopped the half-made mirror
fail_interrupted_switch() {
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: the switch was interrupted, so the session stays a ghost" >&2
  echo "   context: {\"session\":\"$SESSION\",\"display\":\"ghost\"}" >&2
  echo "   hint: rerun it: $(get_display_cmd_prefix)rhx browser.display set --session $SESSION --to shown" >&2
  exit 130
}

#######################################
# named orchestrator: handle display set
#######################################
handle_display_set() {
  # a HEADLESS browser has no window to show or hide
  if [[ "$RECORD_MODE" != "HEADFUL" ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: a HEADLESS browser has no window to show or hide" >&2
    echo "   context: {\"session\":\"$SESSION\",\"mode\":\"$RECORD_MODE\"}" >&2
    echo "   hint: restart it headful via: rhx browser.start --session $SESSION --mode HEADFUL --refresh" >&2
    exit 2
  fi

  # a mirror closed by hand may leave a record (and, for a moment, an x11vnc) behind; clear it first
  browser_display_heal_record

  # already in the asked state, so no process changes
  if [[ "$DISPLAY_TO" == "$DISPLAY_BEFORE" ]]; then
    emit_display_report "basked" "$DISPLAY_BEFORE" "unchanged"
    exit 0
  fi

  # --to ghost: close the mirror; chrome stays as it is
  if [[ "$DISPLAY_TO" == "ghost" ]]; then
    browser_display_stop_mirror "$RECORD_X11VNC_PID" "$RECORD_VIEWER_PID"
    browser_display_write_record mode="$RECORD_MODE" display="ghost" chromium_pid="$RECORD_CHROMIUM_PID" \
      xvfb_display="$RECORD_XVFB_DISPLAY" xvfb_pid="$RECORD_XVFB_PID"
    emit_display_report "back to the shade" "ghost" "switched"
    exit 0
  fi

  # --to shown: only a human at their own terminal may put a window on their screen
  if [[ ! -t 0 ]]; then
    echo "🦎 cold snap" >&2
    echo "" >&2
    echo "✋ ConstraintError: only a human at their own terminal may turn a session shown" >&2
    echo "   context: {\"session\":\"$SESSION\",\"tty\":false}" >&2
    echo "   hint: ask the human to run it in a terminal of their own (not via a clone's shell): $(get_display_cmd_prefix)rhx browser.display set --session $SESSION --to shown" >&2
    exit 2
  fi
  browser_display_require_host_screen \
    hint="this terminal has no X screen, so the session stays a ghost; run it from a terminal with a screen on the host the session runs on. a host with no screen at all (a cloud or ci host) has no such terminal; an untested option is ssh -X from your desktop"
  browser_display_require_mirror_tools

  # a signal or any other exit mid-switch stops what the switch spawned, so no unrecorded
  # window stays on their screen; the stop is idempotent, so a signal's exit may run it twice
  MIRROR_X11VNC_PID=""
  MIRROR_VIEWER_PID=""
  trap 'browser_display_stop_mirror "$MIRROR_X11VNC_PID" "$MIRROR_VIEWER_PID"; fail_interrupted_switch' INT TERM HUP
  trap 'browser_display_stop_mirror "$MIRROR_X11VNC_PID" "$MIRROR_VIEWER_PID"' EXIT

  # open the mirror (a hand-closed one was already healed away above)
  browser_display_start_mirror xvfb_display="$RECORD_XVFB_DISPLAY" cdp_port="$CDP_PORT" \
    hint="the browser stays a ghost; fix the cause, then: $(get_display_cmd_prefix)rhx browser.display set --session $SESSION --to shown"
  browser_display_write_record mode="$RECORD_MODE" display="shown" chromium_pid="$RECORD_CHROMIUM_PID" \
    xvfb_display="$RECORD_XVFB_DISPLAY" xvfb_pid="$RECORD_XVFB_PID" \
    x11vnc_pid="$MIRROR_X11VNC_PID" viewer_pid="$MIRROR_VIEWER_PID" mirror_port="$MIRROR_PORT"
  trap - INT TERM HUP EXIT
  emit_display_report "into the sun" "shown" "switched"
  exit 0
}

# dispatch to named handler
case "$SUBCOMMAND" in
  get) handle_display_get ;;
  set) handle_display_set ;;
esac
