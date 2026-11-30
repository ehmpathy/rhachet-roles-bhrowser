#!/usr/bin/env bash
######################################################################
# .what = get which window has the human's focus on a host screen,
#         and how many windows that screen draws
#
# .why  = the proof that a headful browser start steals no focus is one
#         read before the start and one after; equal reads = no theft.
#         any seat reruns it, so the proof never rests on one clone's word
#
# usage:
#   rhx screen.focus.get                  # the screen in $DISPLAY / $WAYLAND_DISPLAY
#   rhx screen.focus.get --display :1     # a named X screen
#   rhx screen.focus.get --names          # show window names (private: never paste them)
#   rhx screen.focus.get --pid PID        # the screen a process was launched toward
#
# guarantee:
#   - read-only: never draws, raises, or focuses a window
#   - x11: the active window (_NET_ACTIVE_WINDOW) and each viewable top-level window
#   - wayland: the activated window and every top-level window, read from the
#     compositor over its own socket (ext_foreign_toplevel_list_v1 +
#     zcosmic_toplevel_info_v1, the cosmic desktop); any other compositor exits 2
#   - window names are private: by default each prints as `name#<8 hex>`, a
#     hash that stays equal across two reads, so before and after compare
#     with no name shown
#   - no screen to read, or an absent tool, exits 2 with the fix
######################################################################

set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/browser.lib.sh"

# handle --help flag
if browser_has_help_flag "$@"; then
  browser_emit_help \
    "screen.focus.get" \
    "get which window has focus on a host screen, and how many windows it draws" \
    "screen.focus.get [--display :N] [--names] | --pid PID" \
    "--help: show this message" \
    "--display :N: the X screen to read (default: \$DISPLAY)" \
    "--names: show window names, not their hashes (private: never paste them)" \
    "--pid PID: the screen and bus a process was launched toward" \
    "a proof of no focus theft: run it, run the headful start, run it again; equal reads = no theft. e.g. rhx screen.focus.get; rhx browser.start --mode headfull; rhx screen.focus.get"
fi

# parse args
TARGET_DISPLAY="${DISPLAY:-}"
TARGET_PID=""
SHOW_NAMES=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --display) TARGET_DISPLAY="${2:-}"; shift 2 ;;
    --names) SHOW_NAMES=1; shift ;;
    --pid) TARGET_PID="${2:-}"; shift 2 ;;
    --skill | --repo | --role) shift 2 ;;
    *)
      echo "✋ ConstraintError: unknown flag: $1" >&2
      echo "   hint: run rhx screen.focus.get --help to see each flag" >&2
      exit 2
      ;;
  esac
done

# named transformer: a private name as a hash that compares equal across reads
as_name_shown() {
  local name="$1"
  if [[ -n "$SHOW_NAMES" ]]; then
    echo "${name:-(untitled)}"
    return
  fi
  echo "name#$(printf '%s' "$name" | sha256sum | cut -c1-8)"
}

# named transformer: one env var of a process ("" if unset)
get_process_env_var() {
  local pid="$1" var="$2"
  tr '\0' '\n' < "/proc/$pid/environ" | grep -E "^$var=" | head -1 | cut -d= -f2- || true
}

# --pid: the screen and bus a process was launched toward (display vars alone, no secrets)
if [[ -n "$TARGET_PID" ]]; then
  if [[ ! -r "/proc/$TARGET_PID/environ" ]]; then
    echo "✋ ConstraintError: no readable process $TARGET_PID" >&2
    echo "   hint: pass the pid of a live process you own, e.g. the chromiumPid in .cache/browser.<session>/display.json" >&2
    exit 2
  fi
  echo "🦎 heres the view"
  echo ""
  echo "📽️ screen.focus.get --pid $TARGET_PID"
  for var in DISPLAY WAYLAND_DISPLAY XAUTHORITY DBUS_SESSION_BUS_ADDRESS; do
    value=$(get_process_env_var "$TARGET_PID" "$var")
    echo "   ├─ $var: ${value:-(unset)}"
  done
  echo "   └─ ozone: $(tr '\0' '\n' < "/proc/$TARGET_PID/cmdline" | grep -E '^--ozone-platform=' || echo '(unset)')"
  exit 0
fi

# no screen at all: naught to read
if [[ -z "$TARGET_DISPLAY" && -z "${WAYLAND_DISPLAY:-}" ]]; then
  echo "✋ ConstraintError: no screen to read" >&2
  echo "   hint: run it from the human's desktop, or name an X screen: rhx screen.focus.get --display :1" >&2
  exit 2
fi

# named transformer: is a command on PATH
has_command() {
  command -v "$1" > /dev/null 2>&1
}

# an X read needs xprop and xwininfo
if [[ -n "$TARGET_DISPLAY" ]] && { ! has_command xprop || ! has_command xwininfo; }; then
  echo "✋ ConstraintError: xprop or xwininfo not found; the X screen cannot be read" >&2
  echo "   hint: sudo apt-get install x11-utils" >&2
  exit 2
fi

# named transformer: the id of the active window ("" if none)
get_active_window_id() {
  xprop -display "$TARGET_DISPLAY" -root _NET_ACTIVE_WINDOW 2>/dev/null | grep -oE '0x[0-9a-f]+' | head -1 || true
}

# named transformer: the name of a window ("" if untitled)
get_window_name() {
  xprop -display "$TARGET_DISPLAY" -id "$1" _NET_WM_NAME WM_NAME 2>/dev/null \
    | grep -m1 -oE '= ".*"' | sed -E 's/^= "(.*)"$/\1/' || true
}

# named transformer: the id of every viewable top-level window, one per line
get_all_viewable_window_ids() {
  local id
  for id in $(xwininfo -display "$TARGET_DISPLAY" -root -children | grep -oE '^ +0x[0-9a-f]+' | tr -d ' '); do
    if xwininfo -display "$TARGET_DISPLAY" -id "$id" 2>/dev/null | grep -q 'IsViewable'; then
      echo "$id"
    fi
  done
}

# a named X screen that does not answer: fail before any output
if [[ -n "$TARGET_DISPLAY" ]] && ! xwininfo -display "$TARGET_DISPLAY" -root > /dev/null 2>&1; then
  echo "✋ ConstraintError: the X screen $TARGET_DISPLAY does not answer" >&2
  echo "   hint: name a live screen, e.g. rhx screen.focus.get --display :1" >&2
  exit 2
fi

echo "🦎 heres the view"
echo ""
echo "📽️ screen.focus.get"

# the X side
if [[ -n "$TARGET_DISPLAY" ]]; then
  ACTIVE_ID=$(get_active_window_id)
  ACTIVE_SHOWN="none"
  if [[ -n "$ACTIVE_ID" && "$ACTIVE_ID" != "0x0" ]]; then ACTIVE_SHOWN="$ACTIVE_ID $(as_name_shown "$(get_window_name "$ACTIVE_ID")")"; fi
  mapfile -t WINDOW_IDS < <(get_all_viewable_window_ids)
  X_BRANCH="├─"
  X_TRUNK="│ "
  if [[ -z "${WAYLAND_DISPLAY:-}" ]]; then X_BRANCH="└─"; X_TRUNK="  "; fi
  echo "   $X_BRANCH x11: $TARGET_DISPLAY"
  echo "   $X_TRUNK ├─ active: $ACTIVE_SHOWN"
  echo "   $X_TRUNK └─ viewable windows: ${#WINDOW_IDS[@]}"
  for index in "${!WINDOW_IDS[@]}"; do
    id="${WINDOW_IDS[$index]}"
    glyph="├─"
    if [[ "$index" -eq $((${#WINDOW_IDS[@]} - 1)) ]]; then glyph="└─"; fi
    echo "   $X_TRUNK    $glyph $id $(as_name_shown "$(get_window_name "$id")")"
  done
fi

# no wayland: the X side is the whole read
if [[ -z "${WAYLAND_DISPLAY:-}" ]]; then
  exit 0
fi

# a wayland read needs python3 and jq
if ! has_command python3 || ! has_command jq; then
  echo "   └─ wayland: $WAYLAND_DISPLAY — no read"
  echo "" >&2
  echo "✋ ConstraintError: python3 or jq not found; the wayland screen cannot be read" >&2
  echo "   hint: sudo apt-get install python3 jq" >&2
  exit 2
fi

# read the wayland side over the compositor's own socket
# .note = the reader rides inline, so the skill ships as one file; it speaks the raw
#         wayland wire protocol (no library) and sends no request that can raise, focus, or draw
WAYLAND_EXIT=0
WAYLAND_READ=$(python3 -I - <<'PY'
import json, os, socket, struct, sys

EXT_LIST = "ext_foreign_toplevel_list_v1"
COSMIC_INFO = "zcosmic_toplevel_info_v1"
FLAG_NAMES = {0: "maximized", 1: "minimized", 2: "activated", 3: "fullscreen", 4: "sticky"}
EXT_LIST_TOPLEVEL, EXT_HANDLE_TITLE, EXT_HANDLE_APP_ID = 0, 2, 3
COSMIC_INFO_GET_TOPLEVEL, COSMIC_HANDLE_FLAGS = 1, 8


def as_wire_string(text):
    raw = text.encode() + b"\0"
    return struct.pack("<I", len(raw)) + raw + b"\0" * ((4 - len(raw) % 4) % 4)


def get_wire_string(body, offset):
    (length,) = struct.unpack_from("<I", body, offset)
    text = body[offset + 4 : offset + 4 + length - 1].decode(errors="replace")
    return text, offset + 4 + length + (4 - length % 4) % 4


class Wire:
    """the socket, its unread bytes, and the next free client object id"""

    def __init__(self):
        path = os.path.join(os.environ["XDG_RUNTIME_DIR"], os.environ["WAYLAND_DISPLAY"])
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(path)
        self.sock.settimeout(3)
        self.buffer = b""
        self.next_id = 2

    def gen_id(self):
        self.next_id += 1
        return self.next_id - 1

    def send(self, object_id, opcode, body):
        self.sock.sendall(struct.pack("<II", object_id, ((8 + len(body)) << 16) | opcode) + body)

    def send_sync(self):
        callback_id = self.gen_id()
        self.send(1, 0, struct.pack("<I", callback_id))
        return callback_id

    def get_until(self, callback_id, on_message):
        while True:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("compositor closed the socket")
            self.buffer += chunk
            while len(self.buffer) >= 8:
                object_id, size_opcode = struct.unpack_from("<II", self.buffer, 0)
                size = size_opcode >> 16
                if len(self.buffer) < size:
                    break
                opcode, body = size_opcode & 0xFFFF, self.buffer[8:size]
                self.buffer = self.buffer[size:]
                if object_id == 1 and opcode == 0:
                    failed_id, code = struct.unpack_from("<II", body, 0)
                    message, _ = get_wire_string(body, 8)
                    raise RuntimeError(f"wayland error on object {failed_id}, code {code}: {message}")
                if object_id == callback_id and opcode == 0:
                    return
                on_message(object_id, opcode, body)


def get_all_globals(wire):
    registry_id = wire.gen_id()
    wire.send(1, 1, struct.pack("<I", registry_id))
    seen = {}

    def on_global(object_id, opcode, body):
        if object_id != registry_id or opcode != 0:
            return
        (name,) = struct.unpack_from("<I", body, 0)
        interface, offset = get_wire_string(body, 4)
        (version,) = struct.unpack_from("<I", body, offset)
        seen[interface] = (name, version)

    wire.get_until(wire.send_sync(), on_global)
    return registry_id, seen


def gen_bound(wire, registry_id, seen, interface, version):
    object_id = wire.gen_id()
    wire.send(registry_id, 0, struct.pack("<I", seen[interface][0]) + as_wire_string(interface) + struct.pack("<II", version, object_id))
    return object_id


def as_flags(body):
    (length,) = struct.unpack_from("<I", body, 0)
    return [FLAG_NAMES.get(code, str(code)) for code in struct.unpack_from(f"<{length // 4}I", body, 4)]


def get_all_windows_via_cosmic_v1():
    """at v1 the compositor pushes each window to the info object, with its title, app id, and flags"""
    wire = Wire()
    registry_id, seen = get_all_globals(wire)
    info_id = gen_bound(wire, registry_id, seen, COSMIC_INFO, 1)
    windows = {}

    def on_message(object_id, opcode, body):
        if object_id == info_id and opcode == 0:
            windows[struct.unpack_from("<I", body, 0)[0]] = {"title": "", "app_id": "", "flags": []}
            return
        if object_id in windows and opcode == 2:
            windows[object_id]["title"], _ = get_wire_string(body, 0)
        if object_id in windows and opcode == 3:
            windows[object_id]["app_id"], _ = get_wire_string(body, 0)
        if object_id in windows and opcode == COSMIC_HANDLE_FLAGS:
            windows[object_id]["flags"] = as_flags(body)

    for _ in range(3):
        wire.get_until(wire.send_sync(), on_message)
    return windows


def main():
    wire = Wire()
    registry_id, seen = get_all_globals(wire)
    absent = [name for name in (EXT_LIST, COSMIC_INFO) if name not in seen]
    if absent or seen[COSMIC_INFO][1] < 2:
        print(json.dumps({"error": f"absent: {', '.join(absent) or COSMIC_INFO + ' v2'}", "globals": sorted(seen)}))
        sys.exit(2)

    list_id = gen_bound(wire, registry_id, seen, EXT_LIST, 1)
    info_id = gen_bound(wire, registry_id, seen, COSMIC_INFO, min(seen[COSMIC_INFO][1], 3))

    # each listed window, with its title and app id
    windows = {}

    def on_list(object_id, opcode, body):
        if object_id == list_id and opcode == EXT_LIST_TOPLEVEL:
            windows[struct.unpack_from("<I", body, 0)[0]] = {"title": "", "app_id": "", "flags": []}
            return
        if object_id in windows and opcode == EXT_HANDLE_TITLE:
            windows[object_id]["title"], _ = get_wire_string(body, 0)
        if object_id in windows and opcode == EXT_HANDLE_APP_ID:
            windows[object_id]["app_id"], _ = get_wire_string(body, 0)

    for _ in range(2):
        wire.get_until(wire.send_sync(), on_list)

    # each window's flags, from cosmic
    cosmic_to_ext = {}
    heard = []
    for ext_id in windows:
        cosmic_id = wire.gen_id()
        cosmic_to_ext[cosmic_id] = ext_id
        wire.send(info_id, COSMIC_INFO_GET_TOPLEVEL, struct.pack("<II", cosmic_id, ext_id))

    def on_flags(object_id, opcode, body):
        heard.append(object_id)
        if object_id in cosmic_to_ext and opcode == COSMIC_HANDLE_FLAGS:
            windows[cosmic_to_ext[object_id]]["flags"] = as_flags(body)

    for _ in range(3):
        wire.get_until(wire.send_sync(), on_flags)

    # some cosmic builds answer no flags on the v2 path; v1 pushes each window with its flags
    if windows and not any(object_id in cosmic_to_ext for object_id in heard):
        windows = get_all_windows_via_cosmic_v1()

    toplevels = sorted(windows.values(), key=lambda w: (w["app_id"], w["title"]))
    print(json.dumps({"toplevels": toplevels, "activated": [w for w in toplevels if "activated" in w["flags"]]}))


try:
    main()
except (OSError, RuntimeError, ConnectionError, KeyError) as error:
    print(json.dumps({"error": f"{type(error).__name__}: {error}", "globals": []}))
    sys.exit(1)
PY
) || WAYLAND_EXIT=$?

# the compositor offers no protocol this read speaks, or the read failed
if [[ "$WAYLAND_EXIT" -ne 0 ]]; then
  echo "   └─ wayland: $WAYLAND_DISPLAY — no read"
  echo "" >&2
  if [[ "$WAYLAND_EXIT" -eq 2 ]]; then
    echo "✋ ConstraintError: the compositor offers no window-list protocol this read speaks" >&2
    echo "   cause: $(echo "$WAYLAND_READ" | jq -r '.error')" >&2
    echo "   hint: this read speaks ext_foreign_toplevel_list_v1 + zcosmic_toplevel_info_v1 (cosmic); on X, pass --display" >&2
    exit 2
  fi
  echo "💥 MalfunctionError: the wayland read failed" >&2
  echo "   cause: $(echo "$WAYLAND_READ" | jq -r '.error // "no output"' 2>/dev/null || echo "$WAYLAND_READ")" >&2
  echo "   hint: rerun; if it fails again, check that \$XDG_RUNTIME_DIR/\$WAYLAND_DISPLAY is the compositor's socket" >&2
  exit 1
fi

# named transformer: a wayland window as one shown name
as_wayland_window_shown() {
  local app_id="$1" title="$2"
  as_name_shown "$app_id — $title"
}

mapfile -t ACTIVATED < <(echo "$WAYLAND_READ" | jq -r '.activated[] | "\(.app_id)\t\(.title)"')
ACTIVATED_SHOWN="none"
if [[ ${#ACTIVATED[@]} -gt 0 ]]; then
  ACTIVATED_SHOWN=$(for line in "${ACTIVATED[@]}"; do as_wayland_window_shown "${line%%$'\t'*}" "${line#*$'\t'}"; done | paste -sd ',' | sed 's/,/, /g')
fi
TOPLEVEL_COUNT=$(echo "$WAYLAND_READ" | jq -r '.toplevels | length')
echo "   └─ wayland: $WAYLAND_DISPLAY"
echo "      ├─ activated: $ACTIVATED_SHOWN"
echo "      └─ toplevel windows: $TOPLEVEL_COUNT"
mapfile -t TOPLEVELS < <(echo "$WAYLAND_READ" | jq -r '.toplevels[] | "\(.app_id)\t\(.title)\t\(.flags | join(","))"')
for index in "${!TOPLEVELS[@]}"; do
  line="${TOPLEVELS[$index]}"
  app_id="${line%%$'\t'*}"
  rest="${line#*$'\t'}"
  title="${rest%%$'\t'*}"
  flags="${rest#*$'\t'}"
  glyph="├─"
  if [[ "$index" -eq $((${#TOPLEVELS[@]} - 1)) ]]; then glyph="└─"; fi
  echo "         $glyph $(as_wayland_window_shown "$app_id" "$title") [$flags]"
done
