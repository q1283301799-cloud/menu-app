# 贡献指南

感谢你愿意改进「菜单」。

## 提交 Issue

请尽量包含：

- 手机型号、Android 版本
- App 版本（数据页或使用守则页可见）
- 复现步骤、预期结果、实际结果
- 截图或日志（数据页可导出日志）
- 是否使用了自定义视频/铃声/备份目录

## 提交 Pull Request

1. Fork 仓库并从 `main` 创建分支
2. 保持改动聚焦，不要混入格式化整个文件的提交
3. 前端改动请说明在浏览器中的验证方式
4. 原生改动请至少通过编译，并说明是否在真机验证
5. 不要提交：
   - `android/keystore/`、`*.jks`、`*.keystore`
   - 个人签名密码、token、私人路径
   - `android/build/`、`android/menu.apk`
   - 大体积视频、私人照片或备份 JSON
6. 提交前可运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 -VersionCode 12 -VersionName "2.1"
```

## 代码风格

- 前端保持单文件 `index.html`，原生 JS，不引入构建工具
- 新增字符串优先使用中文，保持现有 UI 风格
- 原生代码保持无第三方依赖
- 修改用户可见功能时同步更新 `CHANGELOG.md`
- 修改《使用守则》正文时递增 `TERMS_VERSION`

## 许可

提交代码即表示同意以仓库的 MIT License 发布。

