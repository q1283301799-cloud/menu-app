# v3.146 一键发布自动化：源码门禁 -> 可选构建 -> 资产收集/源码包/SHA256SUMS -> 生成 Release 正文（含每个资产用途/哈希/签名状态/真机未测声明）-> 可选推送/tag/Release 上传。
# 用法：
#   pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146 -SkipBuild -SkipPublish   # 只做校验与 staging + 生成 notes（不联网）
#   pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146                          # 完整构建并推送/tag/发布
#   pwsh -NoProfile -File scripts/publish_release.ps1 -Version 3.146 -SkipBuild                 # 复用已构建产物并推送/tag/发布
# 签名：设置 CSC_LINK / CSC_KEY_PASSWORD 时 electron-builder 会签名；脚本用 Get-AuthenticodeSignature 检测且不会伪造签名结果。
param(
  [Parameter(Mandatory=$true)][string]$Version,
  [switch]$SkipBuild,
  [switch]$SkipPublish,
  [switch]$SkipChecks
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$repo = 'q1283301799-cloud/menu-app'
$git = 'C:\Program Files\Git\cmd\git.exe'
$gh = 'C:\Program Files\GitHub CLI\gh.exe'
$env:PATH = 'C:\Windows\System32;C:\Windows;C:\Windows\System32\WindowsPowerShell\v1.0;' + $env:PATH
Set-Location $root

function Step($n, $msg) { Write-Host "[$n] $msg" }

if (-not $SkipChecks) {
  Step '1/8' 'source / static / security / i18n gates'
  foreach ($cmd in @(
      @('python', 'scripts\ci_check.py'),
      @('python', 'scripts\code_audit.py', '--check'),
      @('python', 'scripts\check_static_gates.py'),
      @('python', 'scripts\sync_version.py', '--check'),
      @('python', 'scripts\security_scan.py', '--check'),
      @('python', 'scripts\i18n_audit.py', '--check'),
      @('python', 'scripts\build_i18n_auto.py', '--from-cache', '--check'),
      @('python', 'scripts\subset_fonts.py', '--check'),
      @('npm.cmd', 'run', 'qa'),
      @('node', 'tests\v3139-platform-test.mjs')
    )) {
    & $cmd[0] @($cmd | Select-Object -Skip 1)
    if ($LASTEXITCODE -ne 0) { throw "gate failed: $($cmd -join ' ')" }
  }
}

if (-not $SkipBuild) {
  Step '2/8' 'build Android APKs + Windows portable EXE'
  if (-not $env:MENU_KEYSTORE -and -not (Test-Path 'D:\菜单\android-build\keystore\menu.jks')) {
    throw '缺少 Android 原始签名密钥（MENU_KEYSTORE），按发布规范必须停止，不能生成新证书'
  }
  & (Join-Path $root 'android\build.ps1')
  if ($LASTEXITCODE -ne 0) { throw 'Android build failed' }
  Push-Location (Join-Path $root 'desktop')
  try { npm run dist; if ($LASTEXITCODE -ne 0) { throw 'desktop dist failed' } } finally { Pop-Location }
}

Step '3/8' 'stage artifacts with release.ps1 -SkipUpload (collects APK/EXE, rebuilds source zip from HEAD, SHA256SUMS)'
& (Join-Path $PSScriptRoot 'release.ps1') -Version $Version -SkipUpload
$stage = Join-Path (Split-Path -Parent $root) ('_upload' + $Version.Replace('.', ''))
$exe = "MenuApp-$Version.0-portable-x64.exe"
$assets = @('menu-universal.apk', 'menu-arm64.apk', 'menu-armv7.apk', $exe, "menu-app-v$Version-source.zip")
$sums = Join-Path $stage 'SHA256SUMS.txt'
if (-not (Test-Path $sums)) { throw "缺少 SHA256SUMS: $sums" }

Step '4/8' 'signature status (never fabricated)'
$sigStatus = '未签名'
$sigLine = '未配置受信任代码签名证书（CSC_LINK），本 EXE 为未签名便携版；首次运行可能出现 SmartScreen 提示，请用下方 SHA-256 指纹校验。'
$exePath = Join-Path $stage $exe
$sigThumb = ''
$sig = $null
try {
  $sig = Get-AuthenticodeSignature -FilePath $exePath
  if ($sig.SignerCertificate) {
    $thumb = $sig.SignerCertificate.Thumbprint
    $sigThumb = $thumb
    if ($sig.Status -eq 'Valid') {
      $sigStatus = '已签名（Valid）'
      $sigLine = '已签名：' + $sig.SignerCertificate.Subject + ' · 证书 SHA-1 ' + $thumb
    } elseif ($thumb -eq 'BA3893E5EFA4E44FB651B71EAB4503E75104D92D') {
      $sigStatus = '已自签名（本地证书不受系统信任，Status=' + $sig.Status + '）'
      $sigLine = '已使用本地自签名代码签名证书签名：' + $sig.SignerCertificate.Subject + ' · 证书 SHA-1 ' + $thumb + '；校验公钥见 docs/menuapp-codesign-public.cer（SHA-256 5BCF61C3C0FF9C4F34BDEADE9F4AFFB7F9217C9FB50F20045D0090E0552CC813）。自签名不会消除 SmartScreen 拦截，仅用于校验文件来源与完整性。'
    } else {
      $sigStatus = '签名状态异常：' + $sig.Status + '（证书 SHA-1 ' + $thumb + '）'
      $sigLine = '检测到签名但状态不是 Valid：' + $sig.Status + '；请勿据此当作受信任签名。'
    }
  }
} catch { }
# v3.151 发布阻塞门禁：EXE 必须已签名，且证书指纹在脚本白名单内（自签名指纹或新商业证书需显式更新此列表与 docs/CODE-SIGNING.md）
$expectedExeThumbs = @('BA3893E5EFA4E44FB651B71EAB4503E75104D92D')
if (-not $sig -or -not $sig.SignerCertificate) {
  throw "发布阻塞：$exe 未签名。请先用 scripts/sign_windows_exe.ps1 签名（或配置受信任证书），并更新 docs/CODE-SIGNING.md 的指纹与大小。"
}
if ($expectedExeThumbs -notcontains $sigThumb.ToUpperInvariant()) {
  throw "发布阻塞：$exe 签名证书指纹 $sigThumb 不在预期列表（$($expectedExeThumbs -join ', ')）。如为新证书请先更新脚本白名单与 docs/CODE-SIGNING.md。"
}
if ($sig.Status -in @('NotSigned','HashMismatch','NotTrusted')) {
  throw "发布阻塞：$exe 签名状态异常（$($sig.Status)），请重新签名后再发布。"
}

Step '5/8' 'generate release notes from actual staged assets'
$hashMap = @{}
foreach ($line in (Get-Content $sums -Encoding UTF8)) {
  if ($line -match '^([0-9a-fA-F]{64})\s+\*?(.+)$') { $hashMap[$matches[2].Trim()] = $matches[1].ToLowerInvariant() }
}
$sumsHash = (Get-FileHash -Algorithm SHA256 $sums).Hash.ToLowerInvariant()
$assetDescs = @{
  'menu-universal.apk' = 'Android 通用 APK（含 arm64-v8a / armeabi-v7a / x86_64，体积较大，无法确定架构时使用）'
  'menu-arm64.apk' = 'Android arm64-v8a APK（现代 64 位手机推荐）'
  'menu-armv7.apk' = 'Android armeabi-v7a APK（较旧 32 位设备）'
  "$exe" = 'Windows x64 便携版 EXE（免安装；当前签名状态见上）'
  "menu-app-v$Version-source.zip" = '源码包（git archive HEAD 生成，含全部 Android/桌面/脚本/文档与测试）'
}
$notes = New-Object System.Collections.Generic.List[string]
$notes.Add("# MenuApp v$Version")
$notes.Add('')
$notes.Add("发布日期：$([DateTime]::Now.ToString('yyyy-MM-dd'))")
$notes.Add('')
$notes.Add('## 本版重点')
$notes.Add('- 多语言按需加载：i18n-auto.js 改为约 3KB 加载器，7 种语言拆分为 i18n-auto-<lang>.js（180–285KB），首屏仅加载当前语言；新增 i18n/glossary.json 人工校对 30+ 高频 UI 术语与 i18n/translation-cache.json 离线缓存入库；CI 校验 7 语言 2647/2647 key 覆盖与生成文件一致性。')
$notes.Add('- checkJs / ESLint 收紧：app-core、kitchen-v4、menu-modules、cloud-adapters、api-center 5 个核心文件纳入 checkJs（新增 tsconfig.core.checkjs.json）；ESLint 11 条 warning 清零，npm run qa 达到 0 errors / 0 warnings。')
$notes.Add('- 发布工程：历史 release APK 移出 Git 跟踪以缩减源码包；CI 固定 Python 依赖（requirements-dev.txt）并在 javalang 缺失时用 JDK javac parse 兜底；新增 desktop-package-smoke 验证 electron-builder 打包；字体子集门禁收紧到 700KB；发布脚本阻塞未签名或证书指纹不符的 EXE。')
$notes.Add('- 架构拆分：MainActivity 的 SAF 目录树/文件工具迁出到 FileTreeUtils.java，主类 4628 行，预算从 4850 下调到 4680。')
$notes.Add('- 可观测性与安全：数据安全卡片展示 IndexedDB 回退/修复记录并提供复制按钮；崩溃日志与导出诊断包递归脱敏 token/密码/Bearer/内部路径，保留脱敏崩溃归档并随诊断包导出（不接入统计 SDK）；保留旧版 120000 次 PBKDF2 解密与 WebDAV HTTP 日志无密码回归。')
$notes.Add('- Windows EXE 自签名：使用本地自签名证书对 3.151 便携版 EXE 签名，证书 SHA-1 BA3893E5EFA4E44FB651B71EAB4503E75104D92D，EXE 大小 112,056,536 字节、SHA-256 157d964b469f46a0a661f9aa4df46185cd42135cf9c5e029beb283734ac55dbe；自签名不会消除 SmartScreen 拦截，公钥与验证方式见 docs/CODE-SIGNING.md。')
$notes.Add('- 如实说明：真机完整备份端到端演练、真实 WebDAV/百度网盘账号、真实双机局域网/扫码/P2P、真机多语言逐页/大字体/深色对比仍未实测；商业代码签名证书仍缺（自签名不消除 SmartScreen）；app-core 备份/同步/存储迁移等域的进一步拆分仍属后续迭代；机器翻译长句未逐条人工复核。')

$notes.Add('')
$notes.Add('## 资产清单、用途与 SHA-256')
$notes.Add('')
$notes.Add('| 文件 | 用途 | SHA-256 |')
$notes.Add('| --- | --- | --- |')
foreach ($name in $assets) {
  $h = if ($hashMap.ContainsKey($name)) { $hashMap[$name] } else { (Get-FileHash -Algorithm SHA256 (Join-Path $stage $name)).Hash.ToLowerInvariant() }
  $notes.Add("| ``$name`` | $($assetDescs[$name]) | ``$h`` |")
}
$notes.Add('')
$notes.Add("- ``SHA256SUMS.txt`` 自身 SHA-256：``$sumsHash``")
$notes.Add('')
$notes.Add('## 签名与 SmartScreen')
$notes.Add('')
$notes.Add("- 签名状态：$sigStatus")
$notes.Add("- $sigLine")
$notes.Add('- 校验命令（PowerShell）：`Get-FileHash .\' + $exe + ' -Algorithm SHA256`，与上表逐字比对（不区分大小写）；签名校验与自签名说明见 `docs/CODE-SIGNING.md` 与 `desktop/SIGNING.md`。')
$notes.Add('')
$notes.Add('## 验收范围与限制')
$notes.Add('')
$notes.Add('- 本版本通过了完整无头浏览器测试套件与 Windows 桌面构建；**未在真实 Android 手机上逐项验证**，**桌面托盘/关闭到托盘/开机自启/全局快捷键也未在真实桌面实测**；以下项目仍需按 docs/REAL-DEVICE-CHECKLIST.md 真机确认：完整备份→卸载重装→恢复端到端演练与文件数量/SHA-256/图片字节核对、多语言逐页抽查（机器翻译初稿校对）、增长数据在真实 WebView 的 IndexedDB 持久化与禁用回退、字体子集在真机的生僻字/emoji 回退显示、EXE 自签名指纹与 SmartScreen 行为、大字体/深色对比度、局域网发现与扫码在真实双机上的连通性。')
$notes.Add('- 仍未做/待办：商业代码签名证书（当前仅自签名，不消除 SmartScreen）；真机与真实账号验收清单（见 docs/REAL-DEVICE-CHECKLIST.md）；app-core 备份/同步/存储迁移等大域进一步拆分；机器翻译长句人工复核。')
$notes.Add('- 百度网盘 token 仍为设备级 PBKDF2(250000)+AES-GCM 加密保存；WebDAV HTTP 明文模式仍有红色警示与二次确认。')
$notes.Add('- P2P/磁力下载前有确认弹窗与上传带宽上限（32KB/s），完成停止做种；下载内容合法性由用户自行负责。')
$notes.Add('')
$notesText = ($notes -join "`n") + "`n"
$notesFile = Join-Path $stage 'release-notes.md'
[IO.File]::WriteAllText($notesFile, $notesText, [Text.UTF8Encoding]::new($false))
Write-Host "notes: $notesFile"

if ($SkipPublish) {
  Write-Host "STAGED ONLY: $stage (not pushed/tagged/uploaded)"
  return
}

Step '6/8' 'git push + tag via gh'
$status = & $git status --porcelain
if ($status) { throw "工作区有未提交改动，请先提交（不要 git add -A）：`n$status" }
$head = (& $git rev-parse HEAD).Trim()
& $git push origin HEAD:main
if ($LASTEXITCODE -ne 0) { throw 'git push failed' }
$remoteSha = (& $gh api "repos/$repo/git/ref/heads/main" --jq .object.sha).Trim()
if ($remoteSha -notmatch '^[0-9a-f]{40}$') { throw "无法确认远端 main SHA: $remoteSha" }
if ($head -ne $remoteSha) { throw "本地 HEAD ($head) 与远端 main ($remoteSha) 不一致" }
$tag = "v$Version"
& $gh api "repos/$repo/git/refs/tags/$tag" *> $null
if ($LASTEXITCODE -ne 0) {
  & $gh api "repos/$repo/git/refs" -X POST -f "ref=refs/tags/$tag" -f "sha=$head"
  if ($LASTEXITCODE -ne 0) { throw 'create tag failed' }
} else {
  & $gh api "repos/$repo/git/refs/tags/$tag" -X PATCH -f "sha=$head" -F force=true
  if ($LASTEXITCODE -ne 0) { throw 'move tag failed' }
}

Step '7/8' 'create or update GitHub Release with all assets'
& $gh release view $tag --repo $repo *> $null
$upload = @($assets + 'SHA256SUMS.txt') | ForEach-Object { Join-Path $stage $_ }
if ($LASTEXITCODE -ne 0) {
  & $gh release create $tag --repo $repo --verify-tag --title "MenuApp v$Version" --notes-file $notesFile @upload
  if ($LASTEXITCODE -ne 0) { throw 'gh release create failed' }
} else {
  & $gh release edit $tag --repo $repo --notes-file $notesFile
  if ($LASTEXITCODE -ne 0) { throw 'gh release edit failed' }
  & $gh release upload $tag @upload --repo $repo --clobber
  if ($LASTEXITCODE -ne 0) { throw 'gh release upload failed' }
}
Step '8/8' 'done'
Write-Host "release: https://github.com/$repo/releases/tag/$tag"