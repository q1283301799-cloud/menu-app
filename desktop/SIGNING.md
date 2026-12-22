# Windows 桌面版签名、校验与更新说明（v3.146）

## 当前发布状态

- 默认构建 `npm run dist` 产出便携 EXE。**未配置代码签名证书时产物为未签名版本**；项目不会自动生成、伪造或替换发布证书，Release 正文与文件名旁会明确标注“未签名”。
- 未签名便携 EXE 首次运行会触发 Windows SmartScreen 拦截（“Windows 已保护你的电脑”）。这是未签名程序的系统提示，不代表应用一定有问题，但用户应通过下方指纹校验确认文件未被篡改后再运行。

## 用户可见的 SHA-256 指纹校验方式

每个 Release 同时发布 `SHA256SUMS.txt`，Release 正文也会列出每个安装包的用途与 SHA-256。Windows PowerShell 校验命令：

```powershell
Get-FileHash .\MenuApp-3.146.0-portable-x64.exe -Algorithm SHA256
# 将输出的 Hash 与 Release 正文 / SHA256SUMS.txt 中对应值逐字比对（不区分大小写）
```

- 应用内“检查更新”下载桌面新版时，会显示“正在下载…（完成后校验 SHA-256）”，下载完成后强制核对 GitHub Release 发布的 SHA-256；校验失败会删除临时文件并报错，不会提示安装。
- 校验通过后进度文案会先显示“SHA-256 校验通过，正在准备校验结果…”，随后才弹出“新版已下载，退出应用后替换旧 EXE 即可”；便携 EXE 不会在运行中自我覆盖，用户数据在用户目录中不受影响。

## 正式代码签名（推荐）

1. 购买受信任的代码签名证书（OV/EV 代码签名证书均可；EV 可更快建立 SmartScreen 信誉）。
2. 在构建机设置 electron-builder 支持的 `CSC_LINK`（PFX/证书路径）与 `CSC_KEY_PASSWORD`，再运行 `npm run dist`。
3. 构建后检查：

```powershell
Get-AuthenticodeSignature .\dist-desktop\MenuApp-3.146.0-portable-x64.exe | Format-List Status,SignerCertificate
```

`Status` 应为 `Valid`，并在 Release 正文写明签名主体与证书指纹（SHA-1 或 SHA-256）。

## 临时自签名（仅内测，不消除 SmartScreen 警告）

若暂时没有付费证书，可在**本地内测构建**使用自签名证书，但必须在 Release / README 说明“自签名，不受系统信任，需手动校验指纹”：

```powershell
# 示例：仅用于内测，私钥与密码不要提交到仓库
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject "CN=MenuApp Local Test" -CertStoreLocation Cert:\CurrentUser\My
Export-PfxCertificate -Cert $cert -FilePath .\menuapp-local-test.pfx -Password (Read-Host -AsSecureString "PFX 密码")
$env:CSC_LINK = (Resolve-Path .\menuapp-local-test.pfx).Path
$env:CSC_KEY_PASSWORD = '<PFX 密码>'
cd desktop; npm run dist
```

自签名不会让 SmartScreen 变绿；用户仍需按 Release 公布的 SHA-256 指纹核对 EXE 后再运行。正式公开分发建议尽快换成受信任证书。
## v3.146 发布自动化与签名检测

- 推荐使用 `powershell
pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146
` 一条命令完成：源码/安全/i18n 门禁 → Android 与桌面构建 → 资产 staging → source zip 重生成 → SHA256SUMS → 生成 Release 正文（含每个资产 SHA-256、SHA256SUMS 自身哈希、签名状态、真机未测声明）→ API 推送/tag/Release 上传。
- 若仅需本地 staging 与生成正文：`pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146 -SkipBuild -SkipPublish`。
- 脚本用 `Get-AuthenticodeSignature` 读取实际 EXE 签名：仅当 `Status = Valid` 才写“已签名（Valid）”；未设置 `CSC_LINK` / `CSC_KEY_PASSWORD` 时写入“未签名 + SmartScreen 提示 + SHA-256 指纹校验方式”，不会伪造受信任签名。
- 设置 `CSC_LINK`（PFX 路径）与 `CSC_KEY_PASSWORD` 后重新运行发布脚本即可产出受信任签名 EXE；证书主体与指纹会自动写入 Release 正文。自签名证书状态通常为 `UnknownError` / 不受信任，仍需明确标注“自签名，仅内测”。