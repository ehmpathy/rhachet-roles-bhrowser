#!/usr/bin/env bash
######################################################################
# .what = shared display operations for browser.start, browser.stop,
#         and browser.display
#
# .why  = a headful browser has one of two display states:
#         - ghost: chrome renders on a per-session virtual display (Xvfb)
#           that no human screen shows, so it never takes focus
#         - shown: a mirror window onto that virtual display, drawn on
#           the human's screen
#         chrome stays on its virtual display for its whole life, so a
#         switch between ghost and shown never restarts it
#
# usage:
#   source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"
#   source "$(dirname "${BASH_SOURCE[0]}")/browser.display.lib.sh"
#   browser_init_session "mysession"
#   browser_display_init
#
# guarantee:
#   - the virtual display and the mirror accept only the session owner:
#     the Xvfb takes an xauth cookie, the mirror takes a vnc password,
#     and both files are owner-only (umask 077)
#   - $SESSION_DIR/display.json records each process that start or a
#     switch made; teardown stops only those, verified by command name
######################################################################

# the closed set of --as values, declared once (the json form names them in errors)
BROWSER_DISPLAY_VALUE_LIST=(ghost shown)
BROWSER_DISPLAY_VALUES="[$(printf '"%s",' "${BROWSER_DISPLAY_VALUE_LIST[@]}" | sed 's/,$//')]"

# the virtual screen size (the per-session Xvfb, which both ghost and shown render on);
# it has no window manager, so the start pins chrome's window to fill it
BROWSER_VIRTUAL_SCREEN_WIDTH=1920
BROWSER_VIRTUAL_SCREEN_HEIGHT=1080

# init display paths for the current session (requires browser_init_session)
browser_display_init() {
  DISPLAY_RECORD_FILE="$SESSION_DIR/display.json"
  XVFB_AUTH_FILE="$SESSION_DIR/xvfb.xauth"
  XVFB_LOG_FILE="$SESSION_DIR/xvfb.log"
  MIRROR_PASSWD_FILE="$SESSION_DIR/mirror.passwd"
  MIRROR_LOG_FILE="$SESSION_DIR/mirror.log"
  VIEWER_LOG_FILE="$SESSION_DIR/viewer.log"
  CHROMIUM_LOG_FILE="$SESSION_DIR/chromium.log"
}

# named transformer: get the canonical mode for a --mode value (the given value, as given, if it names none)
# .note = headfull and headless are canonical; HEADFUL, HEADLESS, and headful still parse, so no
#         extant call or display record breaks. it lives here, beside the record read that needs it;
#         browser.start sources this lib before it parses --mode
get_mode_canonical() {
  local given="$1"
  case "${given,,}" in
    headfull | headful) echo "headfull" ;;
    headless) echo "headless" ;;
    *) echo "$given" ;;
  esac
}

# named transformer: check if a --as value is in the closed set
is_display_value_valid() {
  local value="$1"
  local valid
  for valid in "${BROWSER_DISPLAY_VALUE_LIST[@]}"; do
    [[ "$value" == "$valid" ]] && return 0
  done
  return 1
}

# fail loud on a display value outside the closed set (exit 2)
# .note = caller names the skill that asked: start (the default) or set (browser.display set); both read --as
# .note = the usage tree matches the one an invalid --mode prints: one copy-paste call per valid value
browser_display_fail_invalid() {
  local given="$1"
  local caller="${2:-start}"
  local flag="--as"
  local call="rhx browser.start --session $SESSION --mode headfull --as"
  local ghost_gloss="off every screen (the default)"
  if [[ "$caller" == "set" ]]; then
    call="rhx browser.display set --session $SESSION --as"
    ghost_gloss="off every screen"
  fi
  # an absent value is named as absent, not as an invalid empty one
  # .note = the context leads with "flag", as browser_require_flag_value's does; a closed set
  #         adds "valid" and a usage tree, since each valid value is a whole call to paste
  local header="invalid $flag"
  local context="{\"flag\":\"$flag\",\"given\":\"$given\",\"valid\":$BROWSER_DISPLAY_VALUES}"
  if [[ -z "$given" ]]; then
    header="$flag needs a value"
    context="{\"flag\":\"$flag\",\"valid\":$BROWSER_DISPLAY_VALUES}"
  fi
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: $header" >&2
  echo "   context: $context" >&2
  echo "   │" >&2
  echo "   └─ usage" >&2
  echo "      ├─ $call ghost   # $ghost_gloss" >&2
  echo "      └─ $call shown   # on your screen" >&2
  exit 2
}

# named transformer: check if the human has an X screen this process can reach
# .note = the vnc viewer is an X11 client, so only DISPLAY counts; a wayland desktop
#         sets DISPLAY too, via XWayland, while a wayland-only session has none to offer
has_host_screen() {
  [[ -n "${DISPLAY:-}" ]]
}

# fail loud when shown is asked for on a host with no X screen (exit 2)
# args (named, key=value): hint = the way out for this caller (start and set differ)
browser_display_require_host_screen() {
  local hint=""
  local "$@"
  if has_host_screen; then
    return 0
  fi
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: no screen to show the browser on" >&2
  echo "   context: {\"DISPLAY\":\"\",\"WAYLAND_DISPLAY\":\"${WAYLAND_DISPLAY:-}\",\"needs\":\"an X screen (DISPLAY), which the viewer draws on\"}" >&2
  # .note = the wayland note shows only on a wayland host, and leads, so a paste-ready call at the end of the hint stays last
  local wayland_note=""
  [[ -n "${WAYLAND_DISPLAY:-}" ]] && wayland_note="on wayland, enable XWayland for DISPLAY; "
  echo "   hint: $wayland_note$hint" >&2
  exit 2
}

# fail loud when Xvfb (or xauth, which locks it to the owner) is absent (exit 2)
browser_display_require_xvfb() {
  # .note = absent has package names (for apt); tools has the command names (for the header)
  local absent=()
  local tools=()
  if ! command -v Xvfb > /dev/null 2>&1; then absent+=("xvfb"); tools+=("Xvfb"); fi
  if ! command -v xauth > /dev/null 2>&1; then absent+=("xauth"); tools+=("xauth"); fi
  if [[ ${#absent[@]} -eq 0 ]]; then
    return 0
  fi
  local tools_named="${tools[0]}"
  if [[ ${#tools[@]} -eq 2 ]]; then tools_named="${tools[0]} and ${tools[1]}"; fi
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: $tools_named not found" >&2
  echo "   context: {\"absent\":$(get_names_as_json_array "${absent[@]}"),\"for\":\"a headful browser off every screen\"}" >&2
  echo "   hint: install it via: sudo apt-get install ${absent[*]}" >&2
  exit 2
}

# named transformer: find the vnc viewer binary on PATH (empty if absent)
get_viewer_bin() {
  command -v xtigervncviewer 2> /dev/null || command -v vncviewer 2> /dev/null || true
}

# fail loud when the mirror tools are absent (exit 2)
browser_display_require_mirror_tools() {
  local absent=()
  if ! command -v x11vnc > /dev/null 2>&1; then absent+=("x11vnc"); fi
  if [[ -z "$(get_viewer_bin)" ]]; then absent+=("tigervnc-viewer"); fi
  if [[ ${#absent[@]} -eq 0 ]]; then
    return 0
  fi
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "✋ ConstraintError: mirror tools not found" >&2
  echo "   context: {\"absent\":$(get_names_as_json_array "${absent[@]}"),\"for\":\"a shown browser\"}" >&2
  echo "   hint: install them via: sudo apt-get install ${absent[*]}" >&2
  exit 2
}

# named transformer: check if a pid is alive, runs the named command, and belongs to this session
# .note = each process a session makes names its session dir in its argv (a cookie, a passwd
#         file, a profile dir), so a pid reused by another session's process never matches
is_pid_alive_as() {
  local pid="$1"
  local name="$2"
  local cmdline
  [[ -n "$pid" && "$pid" != "null" && -r "/proc/$pid/cmdline" ]] || return 1
  cmdline=$(tr '\0' ' ' < "/proc/$pid/cmdline" 2> /dev/null) || return 1
  [[ "$cmdline" == *"$name"* && "$cmdline" == *"$SESSION_DIR/"* ]]
}

# named transformer: check if a pid has fully exited (absent, or a zombie that awaits its reaper)
# .note = a process mid-exit has already dropped its cmdline, so a cmdline check alone reads it dead too soon
# .note = the launch waits use this, not is_pid_alive_as: a fresh $! is a forked bash until nohup execs,
#         so its cmdline lacks the command name for a few ms; a fresh pid also cannot be a reused one
is_pid_exited() {
  local pid="$1"
  local stat
  stat=$(cat "/proc/$pid/stat" 2> /dev/null) || return 0
  [[ "${stat##*) }" == Z* ]]
}

# named transformer: check if this session's own browser is alive
# .note = the record is the ledger, so it decides first: the recorded chromium pid, with no port
#         collision and no probe time threshold. it holds even before the endpoint is written
#         (a start under way). with an endpoint but no record (a start from the prior version),
#         only the port probe can decide
is_session_browser_alive() {
  if [[ -f "$DISPLAY_RECORD_FILE" ]]; then
    is_recorded_chromium_alive
    return
  fi
  [[ -f "$WSENDPOINT_FILE" ]] || return 1
  is_browser_alive_on_port "$(browser_cdp_port)"
}

# named transformer: check if the chromium this session's record names is alive
# .note = no record, or a record with no chromium pid, reads as not alive
is_recorded_chromium_alive() {
  [[ -f "$DISPLAY_RECORD_FILE" ]] || return 1
  browser_display_read_record
  [[ -n "$RECORD_CHROMIUM_PID" ]] || return 1
  is_pid_alive_as "$RECORD_CHROMIUM_PID" "chrome"
}

# stop a pid only if it still runs the named command (pid reuse guard), then wait for its exit
stop_pid_if_alive_as() {
  local pid="$1"
  local name="$2"
  if is_pid_alive_as "$pid" "$name"; then
    kill "$pid" 2> /dev/null || true
    for _ in $(seq 1 20); do
      is_pid_exited "$pid" && return 0
      sleep 0.1
    done
    kill -9 "$pid" 2> /dev/null || true
    for _ in $(seq 1 20); do
      is_pid_exited "$pid" && return 0
      sleep 0.1
    done
  fi
}

# named transformer: generate a random hex token of N bytes
get_random_hex() {
  local bytes="$1"
  head -c "$bytes" /dev/urandom | od -An -tx1 | tr -d ' \n'
}

# named transformer: generate a random vnc password at the vnc max of 8 chars
# .note = base64 of 6 random bytes is 8 chars and 48 bits, the most a vnc password can hold
get_mirror_password() {
  head -c 6 /dev/urandom | base64
}

# named transformer: encode an ascii value as hex
get_ascii_as_hex() {
  local value="$1"
  printf '%s' "$value" | od -An -tx1 | tr -d ' \n'
}

# write an owner-only xauth file whose cookie fits any display number
# .why = the display number is unknown until Xvfb picks one (-displayfd),
#        so the entry uses the wild family and an empty display number
browser_display_write_xauth() {
  local cookie proto
  cookie=$(get_random_hex 16)
  proto=$(get_ascii_as_hex "MIT-MAGIC-COOKIE-1")
  rm -f "$XVFB_AUTH_FILE"
  (umask 077 && touch "$XVFB_AUTH_FILE")
  echo "ffff 0000  0000  0012 $proto 0010 $cookie" | xauth -q -f "$XVFB_AUTH_FILE" nmerge -
}

# start a per-session Xvfb; sets XVFB_DISPLAY and XVFB_PID
# .note = -displayfd picks a free display number and writes it to fd 3
browser_display_start_xvfb() {
  local fd_file="$SESSION_DIR/xvfb.displayfd"
  rm -f "$XVFB_LOG_FILE"
  rm -f "$fd_file"
  browser_display_write_xauth
  nohup setsid Xvfb -displayfd 3 -auth "$XVFB_AUTH_FILE" -nolisten tcp \
    -screen 0 "${BROWSER_VIRTUAL_SCREEN_WIDTH}x${BROWSER_VIRTUAL_SCREEN_HEIGHT}x24" 3> "$fd_file" > "$XVFB_LOG_FILE" 2>&1 &
  XVFB_PID=$!
  for _ in $(seq 1 50); do
    if [[ -s "$fd_file" ]]; then
      XVFB_DISPLAY=":$(tr -d ' \n' < "$fd_file")"
      rm -f "$fd_file"
      return 0
    fi
    if is_pid_exited "$XVFB_PID"; then
      break
    fi
    sleep 0.1
  done
  local xvfb_state="exited at launch"
  if ! is_pid_exited "$XVFB_PID"; then
    xvfb_state="alive, but wrote no display number"
  fi
  stop_pid_if_alive_as "$XVFB_PID" "Xvfb"
  rm -f "$XVFB_AUTH_FILE" "$fd_file"
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: Xvfb did not start" >&2
  echo "   context: {\"xvfb\":\"$xvfb_state\",\"log\":\"$XVFB_LOG_FILE\"}" >&2
  emit_log_tail "$XVFB_LOG_FILE"
  if [[ "$xvfb_state" == "exited at launch" ]]; then
    echo "   hint: the log tail names the cause; check the Xvfb install (sudo apt-get install --reinstall xvfb), then rerun the start" >&2
  else
    echo "   hint: Xvfb hung before it chose a display; it was stopped, so rerun the start: $(get_display_cmd_prefix)rhx browser.start --mode headfull --session $SESSION" >&2
  fi
  exit 1
}

# named transformer: derive the mirror port from the cdp port
get_mirror_port() {
  local cdp_port="$1"
  echo $((15900 + cdp_port - 9222))
}

# named transformer: check if x11vnc logged that the mirror port is open
is_mirror_port_open() {
  grep -q "^PORT=$MIRROR_PORT\$" "$MIRROR_LOG_FILE" 2> /dev/null
}

# named transformer: check if x11vnc logged an authenticated client
# .note = a client sends its encodings only after the password check passes
is_mirror_client_authenticated() {
  grep -q 'encoding for client' "$MIRROR_LOG_FILE" 2> /dev/null
}

# named transformer: the prefix that lets a display command run from any terminal
# .note = session state lives under CACHE_ROOT, relative to the dir the session started in;
#         the human runs `set --as shown` from a terminal of their own, rarely in that dir
get_display_cmd_prefix() {
  local dir_quoted
  printf -v dir_quoted '%q' "$PWD"
  echo "cd $dir_quoted && "
}

# emit the display state lines of a report tree: the state, and how to switch it
# args (named, key=value): display (ghost | shown | none), ends_tree (true: the last line closes the tree)
browser_display_emit_state_lines() {
  local display="" ends_tree="false"
  local "$@"
  local glyph_last="├─"
  if [[ "$ends_tree" == "true" ]]; then glyph_last="└─"; fi
  case "$display" in
    ghost)
      echo "   ├─ display: ghost (off every screen)"
      echo "   $glyph_last to show it: $(get_display_cmd_prefix)rhx browser.display set --session $SESSION --as shown"
      ;;
    shown)
      echo "   ├─ display: shown (on your screen)"
      echo "   $glyph_last to hide it: $(get_display_cmd_prefix)rhx browser.display set --session $SESSION --as ghost"
      ;;
    *)
      echo "   $glyph_last display: none (headless draws no window)"
      ;;
  esac
}

# start the mirror onto the session's Xvfb; sets MIRROR_X11VNC_PID, MIRROR_VIEWER_PID, MIRROR_PORT
# args (named, key=value):
#   xvfb_display, cdp_port
#   hint      = the recovery line a failure prints (the caller knows what state it leaves)
# .note = a failure exits 1; the caller's EXIT trap undoes what the caller made
# .note = x11vnc listens on localhost only, behind an owner-only vnc password
# .note = -once: x11vnc exits when its viewer disconnects, so a window closed by hand
#         leaves no server behind
# .note = the viewer draws on the human's screen, from this process's DISPLAY
browser_display_start_mirror() {
  local xvfb_display="" cdp_port="" hint=""
  local "$@"
  local viewer_bin password
  viewer_bin=$(get_viewer_bin)
  MIRROR_PORT=$(get_mirror_port "$cdp_port")
  password=$(get_mirror_password)
  rm -f "$MIRROR_PASSWD_FILE"

  # clear the prior logs here, in this process: the `>` below truncates only once the
  # background child runs, and the waits that grep these logs would read the prior run's lines
  rm -f "$MIRROR_LOG_FILE" "$VIEWER_LOG_FILE"

  # store the owner-only vnc password; a failure is named here, since a set -e abort inside
  # a function bypasses the ERR trap and would exit with no words
  if ! (umask 077 && x11vnc -storepasswd "$password" "$MIRROR_PASSWD_FILE" > "$MIRROR_LOG_FILE" 2>&1); then
    browser_display_fail_mirror cause="x11vnc could not store the vnc password" log_file="$MIRROR_LOG_FILE" \
      hint="$hint"
  fi
  rm -f "$MIRROR_LOG_FILE"

  # serve the virtual display, owner-only
  # .note = x11vnc exits on a wayland host env; it serves an X display (the Xvfb), so unset it
  # .note = -desktop names the session, which the viewer shows as its window title
  nohup setsid env -u WAYLAND_DISPLAY -u XDG_SESSION_TYPE \
    x11vnc -display "$xvfb_display" -auth "$XVFB_AUTH_FILE" \
    -localhost -rfbport "$MIRROR_PORT" -rfbauth "$MIRROR_PASSWD_FILE" \
    -desktop "browser:$SESSION" \
    -once -shared -noxdamage > "$MIRROR_LOG_FILE" 2>&1 &
  MIRROR_X11VNC_PID=$!
  # .note = x11vnc logs "PORT=N" once it listens
  for _ in $(seq 1 50); do
    is_mirror_port_open && break
    is_pid_exited "$MIRROR_X11VNC_PID" && break
    sleep 0.1
  done
  if ! is_mirror_port_open; then
    stop_pid_if_alive_as "$MIRROR_X11VNC_PID" "x11vnc"
    browser_display_fail_mirror cause="x11vnc did not open its port" log_file="$MIRROR_LOG_FILE" \
      hint="$hint"
  fi

  # draw the mirror on the human's screen
  nohup setsid "$viewer_bin" -passwd "$MIRROR_PASSWD_FILE" -Shared \
    "127.0.0.1::$MIRROR_PORT" > "$VIEWER_LOG_FILE" 2>&1 &
  MIRROR_VIEWER_PID=$!

  # wait until the viewer has passed the password check, so "shown" is true when reported
  for _ in $(seq 1 100); do
    is_mirror_client_authenticated && return 0
    is_pid_exited "$MIRROR_VIEWER_PID" && break
    sleep 0.1
  done
  stop_pid_if_alive_as "$MIRROR_VIEWER_PID" "vncviewer"
  stop_pid_if_alive_as "$MIRROR_X11VNC_PID" "x11vnc"
  # .note = the viewer is named, since a non-tigervnc `vncviewer` passes the tools check but rejects -passwd and -Shared
  browser_display_fail_mirror cause="the vnc viewer (${viewer_bin##*/}) did not connect; the mirror needs tigervnc's viewer" log_file="$VIEWER_LOG_FILE" \
    hint="$hint"
}

# fail loud when the mirror cannot start (exit 1)
# args (named, key=value): cause log_file hint (see browser_display_start_mirror)
# .note = the report goes first; the caller's EXIT trap then undoes, so an undo slip cannot hide the cause
browser_display_fail_mirror() {
  local cause="" log_file="" hint=""
  local "$@"
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: mirror did not start: $cause" >&2
  echo "   context: {\"session\":\"$SESSION\",\"log\":\"$log_file\"}" >&2
  emit_log_tail "$log_file"
  echo "   hint: $hint" >&2
  exit 1
}

# stop the mirror recorded for this session, if any
browser_display_stop_mirror() {
  local x11vnc_pid="$1"
  local viewer_pid="$2"
  stop_pid_if_alive_as "$viewer_pid" "vncviewer"
  stop_pid_if_alive_as "$x11vnc_pid" "x11vnc"
  rm -f "$MIRROR_PASSWD_FILE"
}

# write the display record
# args (named, key=value): mode display chromium_pid xvfb_display xvfb_pid x11vnc_pid viewer_pid mirror_port
# .note = an omitted key reads as "": no xvfb_pid → "xvfb": null, no x11vnc_pid → "mirror": null
browser_display_write_record() {
  local mode="" display="" chromium_pid="" xvfb_display="" xvfb_pid=""
  local x11vnc_pid="" viewer_pid="" mirror_port=""
  local "$@"
  # one codec (node's JSON) writes and reads the record, so no path or name can break its shape
  # .note = write to a temp file, then rename: a reader sees the prior record or the new one, never half of one
  node -e '
    const [file, mode, display, chromiumPid, xvfbDisplay, xvfbPid, xvfbAuth, x11vncPid, viewerPid, mirrorPort] = process.argv.slice(1);
    const asPid = (value) => (value ? Number(value) : null);
    const record = {
      mode,
      display,
      chromiumPid: asPid(chromiumPid),
      xvfb: xvfbPid ? { display: xvfbDisplay, pid: Number(xvfbPid), auth: xvfbAuth } : null,
      mirror: x11vncPid ? { x11vncPid: Number(x11vncPid), viewerPid: Number(viewerPid), port: Number(mirrorPort) } : null,
    };
    require("fs").writeFileSync(file + ".tmp", JSON.stringify(record) + "\n");
    require("fs").renameSync(file + ".tmp", file);
  ' "$DISPLAY_RECORD_FILE" "$mode" "$display" "$chromium_pid" "$xvfb_display" "$xvfb_pid" \
    "$XVFB_AUTH_FILE" "$x11vnc_pid" "$viewer_pid" "$mirror_port"
}

# load the display record into RECORD_* vars ("" for each key the record lacks), in one read
# .note = fields join on the unit separator (\x1f), a non-blank IFS char, so an empty field stays a field
# .note = an absent record reads as no record, even one removed between the -f check and the read:
#         an interrupted start's undo drops it while a stop of the same session reads it
browser_display_read_record() {
  RECORD_MODE="" RECORD_CHROMIUM_PID="" RECORD_XVFB_DISPLAY="" RECORD_XVFB_PID=""
  RECORD_X11VNC_PID="" RECORD_VIEWER_PID=""
  [[ -f "$DISPLAY_RECORD_FILE" ]] || return 0
  local fields
  fields=$(node -e '
    const fs = require("fs");
    const raw = (() => {
      try {
        return fs.readFileSync(process.argv[1], "utf-8");
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    })();
    if (raw === null) process.exit(0);
    const record = JSON.parse(raw);
    const asText = (value) => (value == null ? "" : String(value));
    process.stdout.write([
      record.mode, record.chromiumPid, record.xvfb?.display, record.xvfb?.pid,
      record.mirror?.x11vncPid, record.mirror?.viewerPid,
    ].map(asText).join("\x1f"));
  ' "$DISPLAY_RECORD_FILE")
  IFS=$'\x1f' read -r RECORD_MODE RECORD_CHROMIUM_PID RECORD_XVFB_DISPLAY RECORD_XVFB_PID \
    RECORD_X11VNC_PID RECORD_VIEWER_PID <<< "$fields" || true
  # a record from a prior start may say HEADFUL; read it as the canonical headfull
  RECORD_MODE="$(get_mode_canonical "$RECORD_MODE")"
}

# named transformer: the live display state, read from the processes themselves
# .note = shown needs both halves of the mirror: a viewer closed by hand, or an x11vnc that
#         died under an open viewer (a frozen frame), reads as ghost
get_display_state_live() {
  if [[ "$RECORD_MODE" != "headfull" ]]; then
    echo "none"
    return 0
  fi
  if is_pid_alive_as "$RECORD_VIEWER_PID" "vncviewer" && is_pid_alive_as "$RECORD_X11VNC_PID" "x11vnc"; then
    echo "shown"
    return 0
  fi
  echo "ghost"
}

# heal a record whose mirror window the human closed by hand: stop any leftover
# x11vnc and record the session as ghost, before a switch builds on the record
# .note = only a mutation calls this; a read derives the live state and changes no process
browser_display_heal_record() {
  if [[ -z "$RECORD_X11VNC_PID" ]] || [[ "$(get_display_state_live)" == "shown" ]]; then
    return 0
  fi
  browser_display_stop_mirror "$RECORD_X11VNC_PID" "$RECORD_VIEWER_PID"
  browser_display_write_record mode="$RECORD_MODE" display="ghost" chromium_pid="$RECORD_CHROMIUM_PID" \
    xvfb_display="$RECORD_XVFB_DISPLAY" xvfb_pid="$RECORD_XVFB_PID"
  browser_display_read_record
}

# named transformer: check if any mirror process from the record still runs
is_mirror_alive() {
  is_pid_alive_as "$RECORD_X11VNC_PID" "x11vnc" || is_pid_alive_as "$RECORD_VIEWER_PID" "vncviewer"
}

# stop each process the record says start or a switch made, then drop the record
# sets: TEARDOWN_MIRROR ("none" | "stopped" | "already gone" | "still alive (pids P Q)"),
#       TEARDOWN_XVFB ("none" | "stopped (:N)" | "already gone (:N)" | "still alive (:N, pid P)")
# .note = "none" = the record names no such process, so stop touched none
# .note = a survivor keeps the record, so a rerun of the stop can still find it
browser_display_teardown() {
  TEARDOWN_XVFB="none"
  TEARDOWN_MIRROR="none"
  if [[ ! -f "$DISPLAY_RECORD_FILE" ]]; then
    return 0
  fi
  browser_display_read_record

  # the mirror, if a switch or a shown start made one
  if [[ -n "$RECORD_X11VNC_PID" ]]; then
    TEARDOWN_MIRROR="already gone"
    if is_mirror_alive; then TEARDOWN_MIRROR="stopped"; fi
    browser_display_stop_mirror "$RECORD_X11VNC_PID" "$RECORD_VIEWER_PID"
    if is_mirror_alive; then
      TEARDOWN_MIRROR="still alive (pids $RECORD_X11VNC_PID $RECORD_VIEWER_PID)"
    fi
  fi

  # the Xvfb, if this session's start made one
  if [[ -n "$RECORD_XVFB_PID" ]]; then
    TEARDOWN_XVFB="already gone ($RECORD_XVFB_DISPLAY)"
    if is_pid_alive_as "$RECORD_XVFB_PID" "Xvfb"; then TEARDOWN_XVFB="stopped ($RECORD_XVFB_DISPLAY)"; fi
    stop_pid_if_alive_as "$RECORD_XVFB_PID" "Xvfb"
    if is_pid_alive_as "$RECORD_XVFB_PID" "Xvfb"; then
      TEARDOWN_XVFB="still alive ($RECORD_XVFB_DISPLAY, pid $RECORD_XVFB_PID)"
    fi
  fi

  # keep the record while a process it names survives
  if is_teardown_survived; then
    return 0
  fi
  rm -f "$DISPLAY_RECORD_FILE" "$XVFB_AUTH_FILE" "$MIRROR_PASSWD_FILE"
}

# named transformer: check if the last teardown left a process alive
is_teardown_survived() {
  [[ "$TEARDOWN_MIRROR" == "still alive"* || "$TEARDOWN_XVFB" == "still alive"* ]]
}

# fail loud when the last teardown left a process alive (exit 1), so no caller trusts a false "stopped"
browser_display_fail_if_teardown_survived() {
  if ! is_teardown_survived; then
    return 0
  fi
  echo "🦎 cold snap" >&2
  echo "" >&2
  echo "💥 MalfunctionError: a display process survived its stop" >&2
  echo "   context: {\"session\":\"$SESSION\",\"mirror\":\"$TEARDOWN_MIRROR\",\"xvfb\":\"$TEARDOWN_XVFB\"}" >&2
  echo "   record: $DISPLAY_RECORD_FILE (kept, so a rerun can find it)" >&2
  echo "   hint: if a rerun fails too, kill those pids by hand; rerun it: $(get_display_cmd_prefix)rhx browser.stop --session $SESSION" >&2
  exit 1
}
