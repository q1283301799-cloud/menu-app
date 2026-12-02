# Release v3.59

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.59-arm64.apk` | 现代 Android（arm64-v8a） | 8,808,328 | `55e171d2abe3ce8bbd689002eaaf1c74fd1dd790f981901ef99588002b4718ed` |
| `menu-v3.59-armv7.apk` | 32 位老设备（armeabi-v7a） | 8,021,898 | `939dac5411c74ef6dfc30ba11145af2313dbbffb7cdc16e7cac78358d53c6dc2` |
| `menu-v3.59-universal.apk` | 不确定架构备用 | 14,231,509 | `526a59a13ac80d435a7e2daf9230bf9eea16e51b530dd95d01a930bbf9356134` |

- 版本：3.59（versionCode 80）
- 最低 Android 7.0，目标 Android 14
- arm64 / armv7 低于 10MB

## 优化/精简/防崩溃

### 存储配额兜底
- localStorage 写入失败时自动精简：
  - 旧日记照片
  - 旧历史事件
- 精简后重试保存
- 成功时同步内存状态，避免重复失败
- 仍失败则提示清理空间

### 全局异常
- 网络取消/超时/AbortError 不再触发崩溃兜底面板
- 真正异常继续记录日志和显示恢复入口

### 局域网服务
- 并发连接上限 8
- 超限直接关闭连接
- 保持 token 鉴权与 24MB 请求上限

### 精简
- 仓库清理残留 `vendor/` 与旧字体文件
- 内置字体保持 2 款
- 无单项资源超过 2MB
- APK arm64 8.81MB

### 自检脚本
新增 `scripts/selfcheck.ps1`，检查：

- Manifest / build.ps1 / APP fallback / CHANGELOG 版本一致
- 内联脚本和两个 JS 模块语法
- `vendor/` 不存在
- 字体数量 ≤ 2
- 无资源 > 2MB
- APK 存在且 ≤ 10MB
- SHA256SUMS 含当前 APK
- apksigner 签名校验

本版执行结果：**全部 PASS**。

## 测试

- 自检脚本全部 PASS
- 属性测试 472 项通过
- 页面模块/烧土豆/日记/照片墙正常加载
- APK 编译、签名通过

未真机验证：配额耗尽实际触发、低内存回收、两台真机 LAN。

> APK 使用维护者固定签名。
