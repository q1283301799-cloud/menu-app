# 依赖与安全扫描报告

> 由 `python scripts/security_scan.py` 在发布前自动生成；不替代专业 CVE 扫描器，仅做本地版本基线与 WebView 配置检查。

| 项目 | 当前值 | 基线/说明 | 结果 |
| --- | --- | --- | --- |
| Electron | 45.8.1 | >= 28.x | 通过 |
| electron-builder | 26.18.0 | 定期发布前检查 | 通过 |
| Android compileSdk | 35 | >= 34 | 通过 |
| Android targetSdk | 34 | >= 34 | 通过 |
| Android minSdk | 24 | >= 24 | 通过 |
| libtorrent4j | 2.1.0 | >= 2.0.0 且随版本定期复核 | 通过 |
| WebView: WebView JavaScript 接口仅原生桥 | 通过 | 发布前复核 | 通过 |
| WebView: 禁止 file URL 跨源访问 | 通过 | 发布前复核 | 通过 |
| WebView: 禁止 universal access from file URLs | 通过 | 发布前复核 | 通过 |
| WebView: mixed content 默认禁止 | 通过 | 发布前复核 | 通过 |
| WebView: 安全 Browsing 已启用 | 未检测到 | 发布前复核 | 需复核 |
| desktop package-lock 包条目 | 285 | 信息项 | 通过 |

## 阻塞项

- 无

## 人工复核提醒

- WebView 配置：安全 Browsing 已启用 未检测到，请人工复核

## 发布前建议命令

```powershell
python scripts/security_scan.py --check
python scripts/check_static_gates.py
python scripts/code_audit.py --check
python scripts/i18n_audit.py --check
```
