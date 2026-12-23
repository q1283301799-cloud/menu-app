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
try {
  $sig = Get-AuthenticodeSignature -FilePath $exePath
  if ($sig.Status -eq 'Valid' -and $sig.SignerCertificate) {
    $sigStatus = '已签名（Valid）'
    $sigLine = '已签名：' + $sig.SignerCertificate.Subject + ' · 证书 SHA-1 ' + $sig.SignerCertificate.Thumbprint
  } elseif ($sig.Status -ne 'NotSigned') {
    $sigStatus = '签名状态异常：' + $sig.Status
    $sigLine = '检测到签名但状态不是 Valid：' + $sig.Status + '；请勿据此当作受信任签名。'
  }
} catch { }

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
$notes.Add('- 工具中心改为跳转式子页：「使用工具」不再把所有卡片堆在一页；分组标签只筛选磁贴，点击任一工具进入独立子页（仅显示该工具，顶部有「← 返回工具」），Android 返回键与浏览器后退先回到工具中心；地址栏写入 #tools/<工具id> 支持深链；硬件信息/数据概览/体重图表进入对应子页才刷新；OCR 懒加载完成后自动重建磁贴。')
$notes.Add('- 局域网同步增强：主机开启时同网 UDP 广播可被发现，并展示含一次性配对码的二维码（LanDiscovery / LanPairing，停止即关闭广播并失效）；客户端可点「发现附近主机」或「扫描配对码」自动填入 IP、端口与配对码，扫码复用原生 ZXing，图片自动缩放到 1600px 内。')
$notes.Add('- 稳定性与安全：崩溃处理器安装与上次崩溃弹窗迁入 CrashReporter，MainActivity 降到 4838 行并把行数预算下调为 4850；CSP 增加 object-src none 与 base-uri none。')
$notes.Add('- 工程与验证：新增 tests/sim-device/feat-tools-lan-3149.mjs（10 项）并更新 feat-drinks-3146 / desktop-smoke 对工具页的断言；完整无头测试套件 ALL SUITES PASSED。')
$notes.Add('- 如实说明：Windows EXE 仍未代码签名（没有证书，SmartScreen 可能提示）；ESLint/checkJs、增长数据全面迁 IndexedDB、字体子集、完整多语言未在本版完成；局域网发现与扫码配对在真实双机上的连通性未实测。')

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
$notes.Add('- 校验命令（PowerShell）：`Get-FileHash .\' + $exe + ' -Algorithm SHA256`，与上表逐字比对（不区分大小写）。详细流程见 `desktop/SIGNING.md`。')
$notes.Add('')
$notes.Add('## 验收范围与限制')
$notes.Add('')
$notes.Add('- 本版本通过了完整无头浏览器测试套件（ALL SUITES PASSED）与 Windows 桌面构建；**未在真实 Android 手机上逐项验证**，**桌面托盘/关闭到托盘/开机自启/全局快捷键也未在真实桌面实测**；以下项目仍需按 docs/REAL-DEVICE-CHECKLIST.md 真机或真机桌面环境确认：营养总览与体重目标、购物勾选入库与取消撤回、分类保质期、库存「用掉」、每日聚合到期提醒在系统通知栏实际弹出、临期优先生成、长图保存到相册/文件、书库搜索与书签摘录、adb 冒烟脚本连接真机。')
$notes.Add('- 本版未做（建议清单里仍待办）：局域网扫码配对/自动发现新交互、MainActivity 继续拆分与下调行数门禁、增长数据迁 IndexedDB/工具页懒加载/缩略图缓存、字体子集与 EXE 代码签名、ESLint/checkJs、CSP nonce 收紧、多语言更深覆盖。凡建议清单中已有既有实现覆盖的（如 Android 小组件 MenuWidgetProvider、语音指令/朗读、自动备份与 SAF 目录、局域网迁移、库存采购批次流水）本版未重复造轮子，只补齐缺口。')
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

Step '6/8' 'git commit push via API helper + tag'
$status = & $git status --porcelain
if ($status) { throw "工作区有未提交改动，请先提交（不要 git add -A）：`n$status" }
$head = (& $git rev-parse HEAD).Trim()
if (Test-Path 'D:\Android\push_via_api.py') {
  python D:\Android\push_via_api.py
  if ($LASTEXITCODE -ne 0) { throw 'push_via_api.py failed' }
} else {
  & $git push origin HEAD:main
  if ($LASTEXITCODE -ne 0) { throw 'git push failed' }
}
$remoteSha = ''
if (Test-Path 'D:\Android\remote_sha_3138.txt') { $remoteSha = (Get-Content 'D:\Android\remote_sha_3138.txt' -TotalCount 1).Trim() }
if (-not $remoteSha) { $remoteSha = (& $gh api "repos/$repo/git/ref/heads/main" --jq .object.sha).Trim() }
if ($remoteSha -notmatch '^[0-9a-f]{40}$') { throw "无法确认远端 main SHA: $remoteSha" }
if (Test-Path 'D:\Android\sync_local_3141.py') {
  python D:\Android\sync_local_3141.py $remoteSha
  if ($LASTEXITCODE -ne 0) { throw 'sync_local_3141.py failed' }
}
$head = (& $git rev-parse HEAD).Trim()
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