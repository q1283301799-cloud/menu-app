# Release v3.35

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.35-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 13,404,197 | `d0fab76e55e83a7646de8eca12621854fa44524e78a1924631be2fa052f3b27c` |
| `menu-v3.35-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 12,617,767 | `86314e2da17bc35cd447a663b80f2866d1be6b16a9e2e6b1556917ddfb0bfc38` |
| `menu-v3.35-universal.apk` | 不确定架构 / 兼容备用 | 18,827,378 | `f2bcce65d6567b6c84b7871204d2886627460cba994e5638ef903c6f7a865d28` |

- 包名：`com.dsh.menu`
- 版本：3.35（versionCode 56）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.35 书籍仅阅读

- 书库按钮改为「添加书籍（仅阅读）」
- 书籍只写入书库正文和书籍元数据
- **不会导入菜品目录、不会生成菜品**
- 书籍条目显示「仅阅读」徽章
- 导入完成提示明确说明未导入菜品
- 书籍元数据记录 `readOnly: true`、`recipeCount: 0`
- 菜谱数据包按钮改名「导入菜谱数据包（会加菜品）」，与阅读导入区分

## 测试

- 导入前菜品数 3
- 导入书籍后菜品数仍为 3
- 书库 +1，正文可读取
- `readOnly: true`、`recipeCount: 0`
- 书籍列表显示「仅阅读」
- 快捷卡片数量更新
- 控制台零错误；APK 编译/签名通过

未真机验证：Android SAF 书籍文件导入。

> APK 使用维护者固定签名。
