# Windows EXE 代码签名说明（v3.153）

## 现状（如实说明）

- 本项目 **没有购买商业代码签名证书**（DigiCert / Sectigo / Azure Trusted Signing 等）。商业证书需要付费并通过组织/个人身份审核，无法在本地凭空获得。
- v3.150 起，Windows 便携版 EXE 使用**本地自签名代码签名证书**签名，目的是让用户可以校验「文件由本项目构建、证书指纹一致、EXE 构建后未被篡改」。
- 自签名证书**不会消除 SmartScreen 警告**：Windows 不认识该本地根证书，`Get-AuthenticodeSignature` 的状态会是 `UnknownError`（证书链终止于不受信任的根），其他电脑首次运行仍可能看到「Windows 已保护你的电脑」。这不是签名失败，而是没有商业证书时的客观限制。
- 请不要把自签名描述为「已受信任」或「已消除拦截」。如果将来购买/申请到商业代码签名证书，可用同一脚本替换证书后重新签名，无需改代码。

## 证书信息（本地自签名，v3.153 复签）

| 项目 | 值 |
| --- | --- |
| Subject | `CN=MenuApp Local Build (q1283301799-cloud), O=MenuApp` |
| 类型 | Code Signing（EKU `1.3.6.1.5.5.7.3.3`），RSA 2048 / SHA-256 |
| 有效期 | 2026-12-22 至 2029-12-23 |
| 证书 SHA-1 指纹 | `BA3893E5EFA4E44FB651B71EAB4503E75104D92D` |
| 公钥证书文件 | `docs/menuapp-codesign-public.cer` |
| 公钥证书文件 SHA-256 | `5BCF61C3C0FF9C4F34BDEADE9F4AFFB7F9217C9FB50F20045D0090E0552CC813` |
| v3.153 便携版 EXE SHA-256（签名后） | `F1ECD56B30D4B8B2C3C0D340E148EBEE7AAB9DC8C98909CF1E4AAEAB73608A0F` |
| v3.153 便携版 EXE 大小 | 111,970,080 字节（已含 Authenticode 签名） |
| v3.153 EXE 签名验证结果 | `Status=UnknownError`（自签名根不受系统信任，符合预期），`SignerCertificate` 指纹 `BA3893E5EFA4E44FB651B71EAB4503E75104D92D` |

> 私钥 PFX 只保存在构建机/本地 scratch，**不会提交到 Git 仓库**。`.gitignore` 已忽略 `*.pfx` / `*.p12`。如果需要在另一台机器重新签名，请把商业 PFX 安全地放到本机后再运行脚本。

## 如何验证下载的 EXE

1. 校验 Release 提供的 `SHA256SUMS.txt`：

   ```powershell
   Get-FileHash .\MenuApp-3.153.0-portable-x64.exe -Algorithm SHA256
   ```

2. 校验签名者指纹（需要先下载本仓库的 `docs/menuapp-codesign-public.cer`，然后可直接读取签名中的证书）：

   ```powershell
   $sig = Get-AuthenticodeSignature .\MenuApp-3.153.0-portable-x64.exe
   $sig.Status
   $sig.SignerCertificate.Subject
   $sig.SignerCertificate.Thumbprint
   # 期望：BA3893E5EFA4E44FB651B71EAB4503E75104D92D
   ```

   `Status` 为 `UnknownError` 且 `StatusMessage` 提示根证书不受信任，是自签名的正常结果；`SignerCertificate` 存在且指纹匹配才说明文件来自本项目。

3. 可选：如果愿意在本机信任该自签名证书，可将 `docs/menuapp-codesign-public.cer` 导入「受信任的根证书颁发机构」或「受信任的发布者」，之后本机状态会变为 `Valid`。这**不会**在其他电脑或 SmartScreen 云端信誉中生效。

4. 需要严格校验来源时，可直接用公钥证书验证签名文件（不依赖系统根信任）：

   ```powershell
   $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2(".\menuapp-codesign-public.cer")
   $sig  = Get-AuthenticodeSignature ".\MenuApp-3.153.0-portable-x64.exe"
   $sig.SignerCertificate.Thumbprint -eq $cert.Thumbprint   # 应为 True
   ```

## 重新签名（构建后）

```powershell
# 使用已有的本地 PFX（PFX 不进仓库）
pwsh -NoProfile -File scripts\sign_windows_exe.ps1 `
  -ExePath dist-desktop\MenuApp-3.153.0-portable-x64.exe `
  -PfxPath "$env:USERPROFILE\.menuapp-codesign\menuapp-codesign.pfx" `
  -PfxPassword "<你的本地密码>"

# 没有证书时创建新的本地自签名证书并签名
pwsh -NoProfile -File scripts\sign_windows_exe.ps1 `
  -ExePath dist-desktop\MenuApp-3.153.0-portable-x64.exe -CreateSelfSigned
```

## 申请商业证书后的替换步骤

1. 购买/申请 OV 或 EV Code Signing 证书（或使用 Azure Trusted Signing / 云端签名服务）。
2. 将 PFX 导入本机证书存储，或通过 `-PfxPath` / `-PfxPassword` 传给脚本。
3. 运行 `scripts/sign_windows_exe.ps1`（不带 `-CreateSelfSigned`）。
4. 更新本文件的证书指纹与公钥文件，重新构建 Release，并在 Release 正文更新签名说明与 SHA-256。
## v3.154 状态说明

- 仍然**没有商业代码签名证书**（购买/申请证书属于账号与费用操作，无法在当前环境完成）。
- 发布脚本继续强制校验 EXE 已签名且证书指纹在白名单内；自签名只能证明“同一构建者”，**不会消除 Windows SmartScreen 提示**。
- 取得商业证书后：修改 `scripts/sign_windows_exe.ps1` 使用新证书，更新 `scripts/publish_release.ps1` 指纹白名单与本文件，重新构建并验证 `Get-AuthenticodeSignature` 为 `Valid`。
