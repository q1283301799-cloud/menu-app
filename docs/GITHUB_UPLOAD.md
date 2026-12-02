# 上传到 GitHub

这份目录已经是可直接初始化为 Git 仓库的结构。

## 1. 创建仓库

在 GitHub 新建一个空仓库，例如 `menu-app`。不要勾选自动生成 README / .gitignore / LICENSE，避免冲突。

## 2. 解压并初始化

```bash
unzip MenuApp-GitHub.zip
cd MenuApp
git init
git add .
git commit -m "feat: initial Menu app v3.60"
git branch -M main
git remote add origin https://github.com/<your-name>/menu-app.git
git push -u origin main
```

如果没有本地 Git，也可以直接在 GitHub 网页端上传解压后的文件和目录。

## 3. 确认没有敏感文件

提交前检查：

```bash
git status
```

必须确认没有：

- `android/keystore/`、`*.jks`、`*.keystore`
- `android/build/`、`android/menu.apk`
- 个人签名密码、token
- 私人照片、视频、备份 JSON

仓库的 `.gitignore` 已经排除了这些路径。

## 4. 创建 Release

1. GitHub → Releases → Draft a new release
2. Tag：`v3.60`
3. 上传 `release/menu-v3.60.apk`
4. Release notes 可从 `CHANGELOG.md` 复制
5. 附上 SHA-256：

```
f6690a2e5865a0b21991b9cf337d0d798ff2ba6449c4aa060c457a1d73540ed7
```

## 5. 可选设置

- 开启 Issues，方便收集真机反馈
- 仓库 Description：`本地优先的 Android 菜单 / 备餐 / 多计时器应用`
- Topics：`android`, `webview`, `menu`, `recipe`, `timer`, `offline`, `java`
- 如果需要 CI，可自行添加 Android SDK + JDK 的构建 workflow；当前仓库不附带，避免签名密钥进入 CI

## 6. 许可证

仓库默认使用 MIT。如果希望改为其他许可证，请替换 `LICENSE`，并同步修改 README 和 App 内《使用守则》的相关表述。











































































