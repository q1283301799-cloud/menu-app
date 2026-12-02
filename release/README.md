# Release v3.58

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.58-arm64.apk` | 现代 Android（arm64-v8a） | 8,808,328 | `08b314d50f143f512cc9833a0d908254de471f82711ad2acf8513b5e03f82fd2` |
| `menu-v3.58-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,017,802 | `55cedd4e08f308d1174639854776838440e00a017151f09a345cff293c1a1d2f` |
| `menu-v3.58-universal.apk` | 不确定架构备用 | 14,231,509 | `e23d16407c892d16550b81ec5dc57737886d3e1330138af45eaee96d4043c35` |

- 包名：`com.dsh.menu`
- 版本：3.58（versionCode 79）
- 最低 Android 7.0，目标 Android 14
- arm64 / armv7 均低于 10MB

## 本版重点

### 日记照片移出 localStorage
- 新增原生 `saveDiaryPhoto`
- 新照片保存为本地图片文件，只把 URL 写进日记
- 旧 data URL 照片自动迁移，每批最多 20 张
- localStorage、保存、完整备份不再被大图撑爆
- 照片继续显示在日记、照片墙和预览

### 增量推送 + 冲突提示
- 拉取仍按 `since` 增量
- 推送改为按本机 `lanPushSince` 增量
- 主机端保存 `/sync` 待处理包
- 合并时同 ID 双端修改计为冲突
- 同步完成显示：新增、删除、冲突条数

### 列表流畅度
- `.dish` 使用 `content-visibility:auto`
- 屏外菜品跳过布局/绘制
- 配合 `contain-intrinsic-size` 减少滚动抖动
- 教程图、封面继续懒加载

### 前几版保留
- 烧土豆完整小游戏
- 表单行内错误 + 7 天草稿
- 做饭计时绝对时间
- 原生常亮
- LAN 主机/配对
- 菜品两级标签
- Memo 标签/待办

## 自检结果

- 模块加载：通过
- 日记/照片墙/标签/游戏：存在
- 同步包 9 个实体 + settings：通过
- 烧土豆：主菜单打开
- 属性测试：472 项通过
- 控制台零错误
- APK 编译、签名通过

未真机验证：原生照片保存、两台真机增量推送冲突、SAF。

> APK 使用维护者固定签名。
