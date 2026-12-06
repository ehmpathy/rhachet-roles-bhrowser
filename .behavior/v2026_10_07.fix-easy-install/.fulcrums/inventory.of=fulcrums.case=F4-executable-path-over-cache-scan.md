# F4 · chromium path from `chromium.executablePath()`

## the fork

- **A** — keep the version probe + `find ~/.cache/ms-playwright`; make the probe non-fatal (#12's fix)
- **B** — ask the role's playwright for `chromium.executablePath()`; check the file exists

## taken: B, and why

B needs no subprocess, honors `PLAYWRIGHT_BROWSERS_PATH`, picks the exact revision the role's
playwright will drive, and works on hosts whose cache path or binary name differ from linux's
`~/.cache/ms-playwright/**/chrome`. A keeps an unfiltered fallback scan that can pick a chromium
from another playwright version. verified: `executablePath(): string` on `BrowserType` in
`playwright-core@1.60.0/types/types.d.ts:15396`.

## rework

clean — a single transformer swap inside `browser.start`.

## confidence: 88%, why not higher

not yet run against a consumer; relies on F1's lookup helper.

## where

case=1 · case=2 · case=9

## verdict

(awaited — fulcrum council)
