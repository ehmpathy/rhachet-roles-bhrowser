# F3 — which tool draws a shown window

## .the fork

| tool | on his host | fidelity | on this tree's host |
|---|---|---|---|
| x11vnc (on the Xvfb) + a vnc viewer | x11vnc + a viewer (e.g. `tigervnc-viewer`) | one framed window of the whole virtual screen; no clipboard by default | x11vnc present, no viewer |
| `xpra shadow :N` | xpra | a framed mirror, clipboard yes | absent |
| xpra seamless (F2 option E) | xpra; chrome born under xpra | native windows | absent |

## .unknowns that decide it

- his desktop: X11 or Wayland? (a viewer works under either; xpra seamless on Wayland rides XWayland)
- which of these he will install
- what ci can install, since the switch test needs a viewer binary on the runner

## .taken path

x11vnc on the session's Xvfb, bound to the owner (a unix socket with owner-only permissions, or `-rfbauth` with a per-session password file), plus a vnc viewer on his screen. never a passwordless TCP port.

**invariant:** a mirror is never reachable by any user but the session's owner. the probe's `-localhost -nopw` form is rejected; it opens a logged-in browser to every local user.

## .rework

dirty: it fixes a runtime dependency on his machine and in ci. a swap to xpra later replaces the mirror code, the install hints, and the ci install.

## .risk — low

the taken path touches no credential and no prod write. the credential hazard of a mirror (a logged-in browser exposed to other local users) sits in the rejected passwordless form only, and the invariant above forbids it. the low grade holds on that invariant: a mirror built without the owner bound would be high.

## .confidence — 50%

lean x11vnc + viewer: x11vnc already lives on the grove-class host, and a viewer is a common package. no evidence on his host; owner-bound x11vnc is unverified here (the probe was denied).

## .verdict

best-guessed (director, 2026-10-26: risk regraded to low on the one scale; the guess stands as the taken path)
