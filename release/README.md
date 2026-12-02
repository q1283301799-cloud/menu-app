# Release v3.57

按 ABI 拆分，优先下载与手机架构匹配的 APK。

## APK

| 文件 | 适用设备 | 大小 | SHA-256 |
|---|---|---:|---|
| `menu-v3.57-arm64.apk` | 绝大多数现代 Android 手机（arm64-v8a） | 8,804,232 | `2c68f951dd92a8b2e241678f48a868ad4453118374dc1dbae2783f14ac84ecfe` |
| `menu-v3.57-armv7.apk` | 32 位 ARM 老设备（armeabi-v7a） | 8,017,802 | `7541147ded89f3ab41656d7fba3c1f1e55342e3c2d24af20d7089f8aef6f8589` |
| `menu-v3.57-universal.apk` | 不确定架构 / 兼容备用 | 14,227,413 | `e8bfdb44a535cbe108ae7041afa309a16613f94aaa424f9fe85937a66f617290` |

- 包名：`com.dsh.menu`
- 版本：3.57（versionCode 78）
- 最低 Android：7.0（API 24）
- 目标 Android：14（API 34）
- arm64 / armv7 单架构包继续低于 10MB

## 独立音乐包

| 文件 | 内容 | 大小 | SHA-256 |
|---|---|---:|---|
| `MenuApp-Music-10Tracks.zip` | 10 首原创 MP3 + `MUSIC.md` | 862,956 | `5ba3b60c75d1fa0c63353417c9e58912ced486221ca61cd32b9789070c8e1b9d` |

## 本版针对检查清单完成的优化

### 搜索/筛选/空状态
- 搜索已有 150ms 防抖，避免每输入一个字符立即重排
- 分类、收藏、耗时、难度、评分筛选继续保留
- 无结果已有「没有匹配的菜品」空状态
- 列表接近底部自动加载下一批，减少手动点「加载更多」

### 列表
- 封面图继续 `loading="lazy" decoding="async"`
- 教程图片补上懒加载
- 首屏只渲染 40 条，滚动窗口逐渐追加，避免一次构建大量 DOM
- 收藏状态视觉保留
- 加载更多改成 IntersectionObserver，滚动顺畅时自动触发

### 表单
- 菜名、教程链接改为**表单项旁行内错误**，同时保留 toast 和焦点定位
- 保存按钮已有防重复提交 disable
- 图片在浏览器路径继续本地压缩后写入
- 新增**菜品草稿**：
  - 新建菜品过程中自动保存到 localStorage
  - 关闭表单 / 刷新页面后重新打开自动恢复
  - 保存或取消后清除
  - 草稿 7 天过期
  - 不保存大图 base64，避免草稿撑爆存储

### 移动端
- 小屏按钮最小触控高度提升：
  - `.btn` 44px
  - `.mini` 38px
- 弹窗、下拉继续自适应
- 现有底部导航在手机上不占内容区

### 缓存/性能
- LocalServer 静态资源从 `no-store` 改为：
  - 入口 `index.html`：`no-cache`
  - JS/字体等：`public, max-age=3600`
- 减少每次打开重复读取资源
- 做饭/调度原生常亮、完成后释放继续保留

## 未适用本项目的内容

本项目是**本地优先单文件 WebView 应用**，没有 React/Vue、axios、后端接口、Redis、CDN、商户/登录体系，因此以下原清单项不适用，本轮没有强行引入：

- bundle-analyzer、code-splitting、路由懒加载
- axios 拦截器、401/登录、CDN 图片、后端分页
- 菜品价格区间、上架/下架、批量上架
- Redis、对象存储、权限控制
- PWA/Service Worker（Android WebView 本地包）
- 多商户 ID

## 测试

- 空菜名保存：`fNameError` 显示「请填写菜名」
- 草稿：填写菜名/标签后关闭，重新打开自动恢复
- 草稿 key 写入/清除正常
- 属性测试 472 项通过
- 控制台零错误
- APK 编译、签名通过

> APK 使用维护者固定签名。
