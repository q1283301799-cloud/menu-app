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

## Bugfix regression (BUG-001..009 + v3.104–v3.109)

The runner also executes `bugfix-regression.mjs` covering the 2026-12-18 bug report and
subsequent releases: scheduler step validation, upload mutex, full-backup photo/video/PDF
packing, media URL normalization, recipe/tag/cook-wall/diary/trash/version-history removals (v3.107–v3.109),
appearance image wall (dish + background), permanent delete and native bridge cleanup.
Report: `artifacts/bugfix-report.json`.

## Migration test (v3.110)

`migration-test.mjs` (run automatically last by `run-sim-tests.ps1`) uses an in-page fflate-backed
`AndroidBridge` mock to test the data-migration UI, `buildFullBackupData({migration:true})`,
ZIP contents/manifest, checksum verification, cancel/invalid/tampered archive handling, and full
state restoration after the automatic reload. Report: `artifacts/migration-report.json`.

Native desktop ZIP logic is tested separately in Node with the production block extracted from
`desktop/main.js`, plus Java `ZipOutputStream`/`ZipInputStream` and Python `zipfile` cross-checks:

```powershell
node tests\desktop-migration-native-test.mjs
```

Report: `artifacts/desktop-migration-report.json`.

## Stress test (v3.109/v3.110)

The runner also executes `stress-test.mjs` covering desktop layout, large datasets,
rapid navigation/settings switching, responsive overflow checks and restart-level migration.
Report: `artifacts/stress-report.json`.

## Packaged desktop EXE smoke (v3.110)

With the portable EXE running with `--remote-debugging-port=9333`, run:

```powershell
node tests\desktop-smoke.mjs 9333 tests\sim-device\artifacts
```

Checks the 3.110 (131) desktop bridge, data-migration bridge/UI card, single-row navigation,
wide-screen tools/settings two-column layouts, removal of trash/version history, rapid view
switching and memo bridge.
Report: `artifacts/desktop-smoke-report.json` and `desktop-exe-*.png` screenshots.
