# 发布检查清单

每发布一个版本，按顺序确认：

## 版本与守则

- [ ] `android/app/AndroidManifest.xml` 的 `versionCode` / `versionName` 已递增
- [ ] `android/build.ps1` 默认 `VersionCode` / `VersionName` 已同步
- [ ] `README.md`、`CHANGELOG.md` 版本号已更新
- [ ] 如果修改了使用守则正文，`index.html` 的 `TERMS_VERSION` 已递增
- [ ] 守则版本与 `docs/TERMS.md`、`docs/PRIVACY.md` 一致
- [ ] 运行 `scripts/verify-release.ps1` 通过

## 更新日志与设置入口

- [ ] `CHANGELOG.md` 包含当前 versionName 条目
- [ ] `index.html` 的 `APP_CHANGELOG` 包含当前 versionName
- [ ] 守则弹窗展示当前版本更新摘要
- [ ] 设置 → 关于存在「用户守则」入口
- [ ] 设置 → 关于存在「完整更新日志」入口
- [ ] 设置 → 关于「属性测试」运行通过

## 首次安装语言

- [ ] 全新安装弹出语言选择，守则先不显示
- [ ] 系统语言命中时标记「推荐」
- [ ] 选择语言即时预览
- [ ] 确认后重启不重复弹语言框
- [ ] 已有数据升级用户不弹首次语言框
- [ ] 设置 → 通用「跟随系统」可用
- [ ] 清除应用数据后再次弹出

## 构建

- [ ] 使用目标 keystore 构建，确认签名证书指纹符合预期
- [ ] `aapt2 dump badging` 检查包名、versionCode、versionName
- [ ] `apksigner verify --print-certs` 通过
- [ ] `Get-FileHash -Algorithm SHA256` 记录哈希

## 功能回归

- [ ] 首次安装：使用守则弹出，未同意不能进入
- [ ] 版本更新：使用守则再次弹出
- [ ] 拒绝守则：应用退出
- [ ] 添加菜品、编辑、删除
- [ ] 随机菜单：总餐品数 + 分类权重
- [ ] 随机三餐：今日总数 + 早/午/晚数量 + 权重
- [ ] 随机周计划：单日总数 + 三餐数量 + 权重
- [ ] 总数与三餐数量不一致时拒绝生成
- [ ] 图片上传保存到磁盘，可改名/改目录
- [ ] 图片旧 base64 迁移
- [ ] 备忘录新建/编辑/删除
- [ ] 备忘录自定义文件名与保存目录
- [ ] 备忘录文件写入默认目录/SAF 目录
- [ ] 备忘录 Markdown 工具栏、字号、颜色、预览
- [ ] 删除备忘两次确认并删除磁盘文件
- [ ] 磁盘删除失败时保留备忘
- [ ] 工具页内存/缓存信息刷新
- [ ] 清理缓存不删除菜品/图片/视频/备忘
- [ ] 自定义下载 URL/文件名/保存目录`n- [ ] 多线程分段 1/2/4/6/8 与 Range 回退`n- [ ] 下载进度/速度/取消`n- [ ] 损坏 localStorage 能从 `.bak` 恢复`n- [ ] JS 异常/Promise 异常显示恢复面板`n- [ ] 原生崩溃日志下次启动提示
- [ ] 语言切换 English 并重载
- [ ] 加入早餐/午餐/晚餐去重
- [ ] 多计时器添加、暂停、继续、删除
- [ ] 到点循环响铃，「停止铃声」可打断
- [ ] 系统铃声/自定义音频/试听/恢复默认
- [ ] 备份/导出文件夹选择与写入
- [ ] 视频导入、播放、拖动进度、删除
- [ ] 旧视频 base64 迁移
- [ ] 退出/重开数据仍存在

## 仓库

- [ ] 没有提交 `*.jks`、`*.keystore`、密码、个人路径
- [ ] `android/build/`、`android/menu.apk` 未提交
- [ ] `release/` 中 APK 与 `SHA256SUMS.txt` 一致
- [ ] README 截图与实际 UI 一致
- [ ] `git status` 无意外文件

## GitHub Release

- [ ] Tag 形如 `v3.61`
- [ ] 上传 `menu-v3.61.apk`
- [ ] Release Notes 来自 `CHANGELOG.md`
- [ ] 附 SHA-256
- [ ] 说明签名与升级限制













- [ ] 无效磁力被拒绝，不触发 Intent
- [ ] 有效磁力调用系统下载器
- [ ] .torrent 选择器可打开




- [ ] 图钉固定、返回顶部、导航收起/拖动/排序持久化
- [ ] 指南针开启/关闭，无传感器时提示
- [ ] 高度仪定位权限允许/拒绝分支
- [ ] 计算器四则运算/括号/除零/长度限制


- [ ] 图片教程多图/封面/详情展示
- [ ] 忌口过敏原设置、菜品警告、购物汇总
- [ ] 背景音乐 10 首内置、自定义添加、目录选择

## v3.145 发布资产与门禁

- [ ] Release 资产齐全：arm64/armv7/universal 三份 APK、Windows 便携 EXE、source zip、SHA256SUMS.txt、release-notes.md，缺任何一项不发布
- [ ] Release 正文逐项写明每个资产用途与 SHA-256，并明确标注 Windows EXE 未签名、SmartScreen 提示与 PowerShell 指纹校验命令
- [ ] 阻塞 CI 门禁通过：`python3 scripts/ci_check.py`、`python3 scripts/code_audit.py --check`、`python3 scripts/check_static_gates.py`、`python3 scripts/sync_version.py --check`、APK 条目无反斜杠 + 16KB 对齐 + 模拟器 smoke
- [ ] CHANGELOG.md、APP_CHANGELOG 首条、README 版本区、AndroidManifest、desktop/package.json 版本一致
- [ ] 真机项按 docs/REAL-DEVICE-CHECKLIST.md 执行；未执行的真机项不得在 Release 中声称通过
