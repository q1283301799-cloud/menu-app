# 可复现构建环境与依赖清单（v3.154）

每次 CI `source-check` 会运行 `python3 scripts/build_env_manifest.py --out build-env-manifest.json`，记录：

- OS、Node / npm、Python、JDK / javac 版本
- `android/build.ps1` 中固定的 Android build-tools 版本
- `package-lock.json`、`desktop/package-lock.json`、`requirements-dev.txt`、`android/*.gradle` 等锁文件 SHA-256

**依赖版本策略**

- Node 版本由 `.nvmrc` 固定（`>=22 <23`），Python 依赖固定在 `requirements-dev.txt`，npm 依赖使用精确版本 + `package-lock.json`。
- `dependency-audit` 工作流在每次 push / PR / 定时任务运行，解析 `npm audit` 与 `pip-audit` JSON，**high / critical 直接阻塞**（`scripts/dependency_gate.py`）。
- 发布前需要确认 `build-env-manifest.json` 与上一次发布一致，或明确记录变动的工具链/依赖锁哈希。

**从干净 clone 校验**

```bash
git clone <repo> menu-app && cd menu-app
npm ci
npm run qa
python3 scripts/ci_check.py
python3 scripts/code_audit.py --check
python3 scripts/check_static_gates.py
python3 scripts/build_i18n_auto.py --from-cache --check
python3 scripts/i18n_quality.py
python3 scripts/a11y_audit.py --check
node tests/run-headless-tests.mjs
```

Windows 打包：运行 `scripts/publish_release.ps1 -Version <x.y.z>`，会对签名指纹、字体大小、i18n 一致性、MainActivity/app-core 行数预算与产物 SHA-256 做强制校验。Step 3b 默认执行 `clean_clone_verify.ps1 -RebuildArtifacts`：在干净 clone 中重新构建三个 APK 与 portable EXE，并将产物 SHA-256 与暂存发布资产逐一比对；仅在明确知情时使用 `-SkipCleanRebuild` 跳过。

环境清单还记录固定工具链：Node（`.nvmrc`）、Python（`requirements-dev.txt` 精确版本）、JDK（`jdk-17.0.2`）、Android build-tools（`android-14`）与 platform jar（`android-35`）。
