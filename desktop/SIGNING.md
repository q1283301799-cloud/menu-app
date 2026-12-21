# Windows 桌面版签名与更新说明（v3.138）

- 默认构建 `npm run dist` 产出便携 EXE。未配置证书时 electron-builder 会跳过签名，产物为未签名版本；项目和 CI 都不会自动生成、伪造或替换发布证书。
- 代码签名是可配置流程：在构建机环境中设置 electron-builder 支持的 `CSC_LINK`（PFX/证书路径）与 `CSC_KEY_PASSWORD`，再运行 `npm run dist`；构建后用 `Get-AuthenticodeSignature <exe>` 检查 `Status = Valid`。
- 自动更新：应用内“检查更新”检测到新版后，可通过桌面端下载（写入 `下载/MenuApp-Updates`），下载完成强制校验 GitHub Release 的 SHA-256，校验失败会删除文件；便携 EXE 不会在运行中自我覆盖，退出后手动替换旧 EXE 即可，用户数据在用户目录中不受影响。
- 若证书缺失仍要发布，Release 说明中必须明确标注“未签名”，不得声称已签名。
