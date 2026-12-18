# Android 签名说明（必读）

发布版靠一张固定的签名证书确认「这是同一个 App 的升级」。证书一换，同包名的新版本会被系统拒绝覆盖安装，用户只能卸载重装（数据全丢）。所以这张证书等同账号资产，不做任何「缺了就重新生成」的自动化。

## 资产清单

| 项目 | 值 |
| --- | --- |
| 密钥文件 | `android/tools/keystore/menu.jks`（**不入库**，被 `.gitignore` 的 `android/tools/`、`*.jks` 排除） |
| 别名 | `androiddebugkey`（名字是历史遗留，不要改） |
| 密码 | 默认 `android`，可用 `MENU_KEYSTORE_PASS` / `MENU_KEY_PASS` 覆盖 |
| 证书 SHA-256 | `12:84:46:87:C2:5F:99:A1:82:2D:46:DA:C2:28:2B:60:E2:48:BE:69:34:90:98:5A:4F:DD:A5:0F:61:26:C3:84` |
| 证书序列号 | `A42C5ECF09023CB` |
| 有效期 | 2026-11-30 ~ 2054-04-17 |
| 使用范围 | v3.46 ~ v3.105 全部已发布 APK |

配置声明在 `android/keystore.properties`（只放路径、别名、指纹，不放密钥本体）。`build-linux.sh`、`build.ps1`、Gradle 三处都读这份配置。

## 规则

1. 构建脚本发现密钥缺失时**直接报错退出**，不再自动生成新密钥。缺了就去找备份。
2. 签名前会用 `keytool` 读出证书指纹，与 `certSha256` 不一致立即中止。
3. 签名后会逐个 APK 用 `apksigner verify --print-certs` 自检证书。
4. `versionCode` 只能升不能降，低于 `release/` 已发布包时构建中止（降级包同样装不上）。
5. 密钥不进仓库，但**必须有仓库外的备份**：密码管理器附件、加密 U 盘、离线介质各存一份，并记下密码与指纹。

## 手动校验

```bash
# 校验任意 APK 的证书是否与锁定指纹一致
scripts/verify-apk-signature.sh release/menu-v3.116-universal.apk

# 看证书本身
keytool -list -v -keystore android/tools/keystore/menu.jks -storepass android -alias androiddebugkey
```

## 换机器 / 换环境

把 `menu.jks` 拷到新机器的 `android/tools/keystore/`（或设 `MENU_KEYSTORE=/abs/path/menu.jks`）。**不要**因为找不到就用 `keytool -genkeypair` 新建一张——同 DN 同密码的新密钥指纹不同，产出的包一样装不上。

## 万一私钥真的丢了

没有私钥就无法让老用户覆盖升级，APK Signature Scheme v3 的密钥轮换同样需要旧私钥签名才能生效。可选的只有：

- 换 `applicationId` 发新包（如 `com.dsh.menu.next`），老用户走一次「导出备份 → 装新包 → 导入备份」；
- 或在应用内做数据迁移引导，让用户先导出 ZIP 再卸载旧版。

这两种都要求用户手动操作一次，所以别走到这一步。