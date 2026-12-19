# Simulated Android device test environment

This is a lightweight replacement for a hardware-accelerated Android emulator.
The current Windows host has no hypervisor available, so an x86 Android emulator
would not be usable. Instead this harness simulates the app's actual runtime:

- Chromium headless `390 x 844 @2x`, mobile + touch emulation
- Mocked `window.AndroidBridge` (ABI, vibration, cloud backup, media restore)
- The real app assets served over HTTP like `LocalServer`
- Real canvas/touch events, IndexedDB/localStorage, and app JS modules
- Console exception capture and PNG screenshots

It is not a substitute for testing Android native services, SAF, file pickers,
or OEM WebView differences. Those are called out separately in test reports.

## Run

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\run-sim-tests.ps1
```

or directly (works on Windows / Linux / macOS):

```powershell
node tests\run-headless-tests.mjs
```

`run-sim-tests.ps1` delegates to `tests/run-headless-tests.mjs`. The Node runner
auto-detects Edge (Windows), Chrome/Chromium (Linux/macOS) or a browser from
`BROWSER_EXE`, auto-detects Python, picks free ports, starts the local server and
browser, then runs the suites below in order and cleans up. Overridable
environment variables: `NODE_EXE`, `PYTHON_EXE`, `BROWSER_EXE` (or `EDGE_EXE`),
`APP_ASSETS`, `ARTIFACTS_DIR`.

Suites:
- `sim-test.mjs` — simulated device full feature flow (property tests, game, core UI)
- `bugfix-regression.mjs` — BUG-001..009 and v3.104–v3.109 regressions
- `stress-test.mjs` — **160 checks**: desktop/mobile layout, 16000 memos (pagination 60/page + load more,
  search title/content/wide/tag, XSS escape, far memo edit, heap), 6000 save+stringify cycles (60 flushed writes,
  reload persistence), 6000-round confirm-dialog backdrop/Esc/cancel/OK storm, 60GB video + 20GB document
  virtual library (80GiB, budget helpers, migration caps 2GiB/3.8GiB/6000 files, 60000 entries scan), quota
  exhaustion + slim emergency save retry, rapid navigation and runtime exception monitoring
- `migration-test.mjs` — data-migration UI, ZIP roundtrip, checksum, cancel/tamper/backdrop dismiss
- `ui-audit.mjs` — viewport sweep 320→1280, balanced 5×2 mobile nav, touch heights, accessible button
  names, modal/Esc dismissal and random-plan field grids
- `perf-3124.mjs` — v3.124 performance baseline: 500 dishes / 300 pantry batches / 2000 memos / 10000 raw
  cook-history fixture; loadState, cold start to interactive, first render, search, tab switch, single-save time,
  retained JS heap (10 checks, budgets from ROADMAP v3.123)
- `storage-sparse-test.mjs` (repo `tests/`, appended by the runner) — real sparse files: 60GiB video +
  20GiB document (`fsutil sparse` on Windows, `ftruncate` on POSIX), head/tail zero read, physical usage
  <1GiB, scan visibility and cleanup (10 checks)

Reports land in `artifacts/`:
- `report.json`, `bugfix-report.json`, `stress-report.json`, `migration-report.json`, `ui-audit-report.json`, `storage-sparse-report.json`
- screenshots: `01-dashboard.png`, `02-feature-removed.png`, `03-game-menu.png`, `04-restaurant.png`,
  `ui-mobile-390-*.png`, `ui-desktop-1280-lib.png`, `stress-*.png`

## Native desktop migration test

```powershell
node tests\desktop-migration-native-test.mjs
```

Extracts the production ZIP logic from `desktop/main.js` and runs it in Node with Electron/path stubs,
then cross-validates archives with Python `zipfile` and Java `ZipOutputStream`/`ZipInputStream`.
Report: `artifacts/desktop-migration-report.json`.

## Packaged desktop EXE smoke (v3.113)

With the portable EXE (or `win-unpacked\菜单.exe`) running with `--remote-debugging-port=9333`, run:

```powershell
node tests\desktop-smoke.mjs 9333 tests\sim-device\artifacts
```

The smoke script now completes first-run language selection + terms consent automatically before taking
screenshots, and checks the 3.113 (134) desktop bridge, migration bridge/UI card, single-row 10-tab navigation,
wide-screen tools/settings two-column layouts, removal of trash/version history, rapid view switching
and memo bridge.
Report: `artifacts/desktop-smoke-report.json` and `desktop-exe-*.png` screenshots.