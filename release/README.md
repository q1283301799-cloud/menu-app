# Release v3.43

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.43-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,168,137 | `baa3d14fb1af40bde79796c9556f3baa0cc802d4f902221ffa3305cbee160909` |
| `menu-v3.43-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,381,707 | `a9018a584ddc9b86fbd6ffd19b79b1a3689e9eb49bd74817c96010593353b26f` |
| `menu-v3.43-universal.apk` | 不确定架构 / 兼容备用 | 15,591,318 | `056f05f9c7e6055dc195f86cb308370c38ea398e9e5cdb90267e0108ddc2951a` |

- 包名：`com.dsh.menu`
- 版本：3.43（versionCode 64）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.43 书籍删除同步 / 备忘录优化

### 移除书籍同步删除文本
- 新增原生 `deleteBookFile(name)`
- 读取 `folder_books` SAF 目录，按文件名删除书籍 `.txt`
- 未选择目录时：
  - Android 10+ 从下载目录 MediaStore 删除已记录文件
  - Android 9- 从 App 下载目录删除
- 新增/导入时记录 `saveName` 和 `book_files` 清单
- PDF 继续删除页面图片目录
- 删除确认文案改为“同时删除文件夹里的书籍文本”

### 备忘录更方便
- 新增标题/正文实时搜索（150ms 防抖）
- 新增置顶 📌 / 取消置顶，置顶排最前
- 列表只渲染前 800 字预览，长列表更流畅
- 保留原有 Markdown、字号、颜色、保存文件、两次确认删除

### 精简
- 没有新增第三方依赖
- APK arm64 10.16MB，主要增量来自原生删除桥接与备忘录交互

## 测试

- 备忘录搜索：命中 1 条，清除后恢复 3 条
- 置顶：置顶项排到第一位
- 书籍移除：原生 `deleteBookFile` 收到正确文件名，书库删除成功
- PDF 删除页目录保留
- 控制台零错误；编译/签名通过

未真机验证：Android SAF 文件删除、MediaStore 下载目录删除。

> APK 使用维护者固定签名。
