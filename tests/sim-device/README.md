# Simulated Android device test environment

This is a lightweight replacement for a hardware-accelerated Android emulator.
The current Windows host has no hypervisor available, so an x86 Android emulator
would not be usable. Instead this harness simulates the app's actual runtime:

- Chromium headless `390 x 844 @2x`, mobile + touch emulation
- Mocked `window.AndroidBridge` (ABI, vibration, photo saving, cloud backup)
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
- `artifacts/02-diary.png`
- `artifacts/03-game-menu.png`
- `artifacts/04-restaurant.png`

Requirements: Node.js, Python, Microsoft Edge (Chromium), and the repository
`android-build/app/assets` directory. Paths can be overridden with environment
variables `NODE_EXE`, `PYTHON_EXE`, `EDGE_EXE`, `APP_ASSETS`.

## Bugfix regression (BUG-001..009)

The runner also executes `bugfix-regression.mjs` covering the 2026-12-18 bug report:
diary draft restore, local dates, unified diary schema, scheduler step validation,
upload mutex, photo timeout and full-backup photo packing.
Report: `artifacts/bugfix-report.json`.
