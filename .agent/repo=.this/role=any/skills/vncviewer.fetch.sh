#!/usr/bin/env bash
######################################################################
# .what = fetch a tigervnc viewer into .temp/vncviewer, with no sudo
#
# .why  = the shown-display tests draw a mirror window, so they need a
#         vnc viewer; a shared grove forbids sudo, and the tests must
#         fail loud rather than skip when the viewer is absent
#
# usage:
#   rhx vncviewer.fetch
#
# output:
#   .temp/vncviewer/bin/xtigervncviewer — a wrapper the tests put on PATH
#
# guarantee:
#   - no sudo: apt-get download + dpkg -x into the repo's .temp dir
#   - fetches only the dependencies this host lacks
#   - idempotent: a viewer already fetched is reused
#   - fails loud (exit 1) if the fetched viewer still lacks a shared library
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

# handle --help flag
if has_help_flag "$@"; then
  echo "🐢 vncviewer.fetch — fetch a tigervnc viewer into .temp/vncviewer, with no sudo"
  echo ""
  echo "🐚 vncviewer.fetch"
  echo "   ├─ usage: rhx vncviewer.fetch"
  echo "   ├─ inputs: none"
  echo "   ├─ output: .temp/vncviewer/bin/xtigervncviewer (the shown-display tests put it first on PATH)"
  echo "   └─ example: rhx vncviewer.fetch && rhx git.repo.test --what integration --scope 'path://skills/browser.display' --mode apply"
  exit 0
fi

DEST="$(pwd)/.temp/vncviewer"
WRAPPER="$DEST/bin/xtigervncviewer"

LIB_DIR="$DEST/root/usr/lib/x86_64-linux-gnu"
VIEWER_BIN="$DEST/root/usr/bin/xtigervncviewer"

# named transformer: check if a fetched viewer is whole (wrapper, binary, every shared library)
# .note = not `viewer -h`: tigervnc exits non-zero on -h, so that probe read a whole viewer as absent
is_viewer_whole() {
  [[ -x "$WRAPPER" && -x "$VIEWER_BIN" ]] || return 1
  ! LD_LIBRARY_PATH="$LIB_DIR" ldd "$VIEWER_BIN" | grep -q 'not found'
}

# reuse a viewer already fetched
if is_viewer_whole; then
  echo "🐢 already here"
  echo ""
  echo "🐚 vncviewer.fetch"
  echo "   └─ viewer: $WRAPPER"
  exit 0
fi

# named transformer: get the viewer package and every package it depends on, one name per line
# .note = apt-cache indents its edge labels (Depends:, PreDepends:); only the unindented lines are package names
get_all_viewer_packages() {
  apt-cache depends --recurse --no-recommends --no-suggests \
    --no-conflicts --no-breaks --no-replaces --no-enhances tigervnc-viewer \
    | grep -E '^[a-zA-Z0-9]' | sort -u
}

# named transformer: get the packages, from those given, that this host lacks
get_absent_packages() {
  local pkg
  for pkg in "$@"; do
    dpkg -s "$pkg" > /dev/null 2>&1 || echo "$pkg"
  done
}

# named communicator: download each given package into the debs dir
# .note = a virtual package has no .deb, so its miss alone is fine; a real miss
#         is caught after unpack, by the absent viewer binary or by ldd
download_packages() {
  local pkg
  (
    cd "$DEST/debs"
    for pkg in "$@"; do
      apt-get download "$pkg" > /dev/null 2>&1 || true
    done
  )
}

# named communicator: unpack each downloaded .deb into the local root
unpack_debs() {
  local deb
  shopt -s nullglob
  for deb in "$DEST"/debs/*.deb; do
    dpkg -x "$deb" "$DEST/root"
  done
  shopt -u nullglob
}

# named transformer: get the shared libraries the fetched viewer still lacks ("" if none)
get_absent_libs() {
  LD_LIBRARY_PATH="$LIB_DIR" ldd "$VIEWER_BIN" | grep 'not found' || true
}

rm -rf "$DEST"
mkdir -p "$DEST/debs" "$DEST/root" "$DEST/bin"

# fetch the viewer and each dependency this host lacks
mapfile -t PACKAGES_ABSENT < <(get_absent_packages $(get_all_viewer_packages))
download_packages "${PACKAGES_ABSENT[@]}"
unpack_debs

# fail loud if the viewer itself did not arrive
if [[ ! -x "$VIEWER_BIN" ]]; then
  echo "🐢 bummer dude" >&2
  echo "" >&2
  echo "💥 MalfunctionError: the tigervnc-viewer package did not download" >&2
  echo "   context: {\"debs\":\"$DEST/debs\",\"absent\":\"$DEST/root/usr/bin/xtigervncviewer\"}" >&2
  echo "   hint: check apt access via: apt-get download tigervnc-viewer; or install it system-wide via: sudo apt-get install tigervnc-viewer" >&2
  exit 1
fi

# write the wrapper: the local libs come first, then the host's
cat > "$WRAPPER" << WRAPPER_EOF
#!/usr/bin/env bash
export LD_LIBRARY_PATH="$LIB_DIR:$LIB_DIR/pulseaudio:\${LD_LIBRARY_PATH:-}"
exec "$DEST/root/usr/bin/xtigervncviewer" "\$@"
WRAPPER_EOF
chmod +x "$WRAPPER"

# fail loud if a shared library is still absent
LIBS_ABSENT=$(get_absent_libs)
if [[ -n "$LIBS_ABSENT" ]]; then
  echo "🐢 bummer dude" >&2
  echo "" >&2
  echo "💥 MalfunctionError: the fetched viewer lacks shared libraries" >&2
  echo "$LIBS_ABSENT" | sed 's/^/   /' >&2
  echo "   hint: install the viewer system-wide via: sudo apt-get install tigervnc-viewer" >&2
  exit 1
fi

echo "🐢 shell yeah"
echo ""
echo "🐚 vncviewer.fetch"
echo "   ├─ packages: ${#PACKAGES_ABSENT[@]} fetched"
echo "   └─ viewer: $WRAPPER"