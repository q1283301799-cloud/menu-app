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

Outputs:

- `artifacts/report.json`
- `artifacts/01-dashboard.png`
- `artifacts/02-feature-removed.png`
- `artifacts/03-game-menu.png`
- `artifacts/04-restaurant.png`

Requirements: Node.js, Python, Microsoft Edge (Chromium), and the repository
`android-build/app/assets` directory. Paths can be overridden with environment
variables `NODE_EXE`, `PYTHON_EXE`, `EDGE_EXE`, `APP_ASSETS`.

## Bugfix regression (BUG-001..009 + v3.104–v3.108)

The runner also executes `bugfix-regression.mjs` covering the 2026-12-18 bug report and
subsequent releases: scheduler step validation, upload mutex, full-backup photo/video/PDF
packing, media URL normalization, recipe/tag/cook-wall/diary removals (v3.107/v3.108),
appearance image wall (dish + background) and native bridge cleanup.
Report: `artifacts/bugfix-report.json`.
