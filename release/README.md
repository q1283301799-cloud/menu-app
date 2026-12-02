# Release v3.49

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.49-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 10,192,713 | `f5f91568f4c8570e0652847bb6ca443a0983339ea56b19b6bf8d01139e3ffeca` |
| `menu-v3.49-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 9,406,283 | `f16063cb1d1ae91e524ce4f97858aa8d1843b2d221ab94cef950974d5782f7a2` |
| `menu-v3.49-universal.apk` | 不确定架构 / 兼容备用 | 15,615,894 | `95b26069d93626dd0496c0e28523bc8d4e78723c096beae5ec3d1d276b486125` |

- 包名：`com.dsh.menu`
- 版本：3.49（versionCode 70）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## v3.49 体重 BMI / 单位换算 / 稳定性修复

### 体重与 BMI
- 身高、体重按成员记录，日期唯一
- BMI 按中国成人标准分类
- 7 天 / 30 天 / 全部趋势图，叠加 7 日滑动平均
- 当前、累计变化、周均、最高/最低统计
- 历史编辑、删除，删除确认
- 独立 JSON 导出/导入、可自定义保存文件夹、自动备份
- 数据随完整备份一起保存

### 厨房计量换算
- 水、面粉、糖、食用油、盐、大米、牛奶
- 克/千克/毫升/升/杯/大匙/茶匙/盎司
- 按食材密度换算

### API34 / 稳定性
- LocalServer 改为 6 线程池，Range 拖动/并发不再串行
- P2PService API34 传 `FOREGROUND_SERVICE_TYPE_DATA_SYNC`
- P2P 通知 `setOnlyAlertOnce(true)`
- 视频 base64 改为流式解码，上限 80MB，避免一次性 OOM
- 视频缓存按 24h/256MB 清理，不再每次全删
- 新增可选 Gradle 工程，自动从 libtorrent4j jar 提取 jniLibs

### 属性测试
- 472 项通过，1.9ms，新增 BMI/体重/单位换算不变量

## 测试

- 身高 175cm、体重 70.5kg → BMI 23.0「正常」
- 水 1 cup → 240g
- 同日期体重去重、越界拒绝
- 属性测试 472 项全通过
- 控制台零错误
- APK 编译/签名通过

未真机验证：Android 14 前台服务、视频流式解码、Gradle 构建。

> APK 使用维护者固定签名。
