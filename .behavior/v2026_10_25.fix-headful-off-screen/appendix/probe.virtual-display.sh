#!/usr/bin/env bash
######################################################################
# .what = probe: can a headful chromium run on a per-session Xvfb, and
#         can x11vnc expose that same live display to a viewer?
#
# .why  = groundwork for the vision: the --display design and the
#         ghost/shown switch both rest on these two facts
#
# .note = run only on a host with no display (no window can reach a
#         human screen); it starts Xvfb, chromium, x11vnc, then kills all
######################################################################
set -euo pipefail

PROBE_DIR="$(mktemp -d)"
CHROMIUM_BIN="$(find ~/.cache/ms-playwright -path '*chromium-1248*' -name chrome -type f | head -1)"
CDP_PORT=9799

# start Xvfb; let it pick a free display via -displayfd
exec 3> "$PROBE_DIR/displayfd"
Xvfb -displayfd 3 -screen 0 1280x800x24 -nolisten tcp > "$PROBE_DIR/xvfb.log" 2>&1 &
XVFB_PID=$!
exec 3>&-
for _ in $(seq 1 50); do [[ -s "$PROBE_DIR/displayfd" ]] && break; sleep 0.1; done
DISPLAY_NUM="$(tr -d '[:space:]' < "$PROBE_DIR/displayfd")"
echo "xvfb: pid=$XVFB_PID display=:$DISPLAY_NUM"

# start headful chromium on that display
env -u WAYLAND_DISPLAY DISPLAY=":$DISPLAY_NUM" "$CHROMIUM_BIN" \
  --ozone-platform=x11 --remote-debugging-port=$CDP_PORT \
  --user-data-dir="$PROBE_DIR/profile" --no-first-run --no-default-browser-check \
  about:blank > "$PROBE_DIR/chromium.log" 2>&1 &
CHROME_PID=$!
for _ in $(seq 1 50); do curl -s "http://localhost:$CDP_PORT/json/version" > /dev/null && break; sleep 0.1; done
echo "cdp: $(curl -s "http://localhost:$CDP_PORT/json/version" | grep -o '"Browser": *"[^"]*"' || echo 'NO ANSWER')"
echo "headless? $(curl -s "http://localhost:$CDP_PORT/json/version" | grep -o 'HeadlessChrome' || echo 'no (headful)')"

# expose the same live display via x11vnc; a viewer would attach here
x11vnc -display ":$DISPLAY_NUM" -localhost -nopw -forever -shared -rfbport 5999 -bg -o "$PROBE_DIR/x11vnc.log" > /dev/null 2>&1 || true
sleep 1
echo "x11vnc listens? $( (exec 3<>/dev/tcp/127.0.0.1/5999 && head -c 12 <&3) 2>/dev/null || echo 'no')"

# the cdp endpoint is unchanged by the vnc attach
echo "cdp after vnc: $(curl -s "http://localhost:$CDP_PORT/json/version" | grep -o '"webSocketDebuggerUrl": *"[^"]*"')"

# clean up
pkill -f "x11vnc -display :$DISPLAY_NUM" || true
kill "$CHROME_PID" "$XVFB_PID" 2> /dev/null || true
sleep 0.5
rm -rf "$PROBE_DIR"
echo "cleaned"
