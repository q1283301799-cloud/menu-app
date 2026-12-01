# 字体

## 内置字体

APK 内置 3 款免费可商用中文字体，已做 GB2312 一级常用字（3755）+ App 文案子集化，三款合计约 3.4MB：

| 选项 | 字体 | 许可证 |
|---|---|---|
| 思源黑体 | Noto Sans SC | SIL Open Font License 1.1 |
| 思源宋体 | Noto Serif SC | SIL Open Font License 1.1 |
| 霞鹜文楷 | LXGW WenKai | SIL Open Font License 1.1 |

- 字体文件：`app/assets/fonts/*.woff2`
- 许可证：`OFL-Noto.txt`、`OFL-LXGW.txt`
- 子集范围：ASCII + GB2312 一级常用汉字（3755）+ App 界面文案，缺失的生僻字自动回退系统字体
- 字体只在本地加载，不上传

## 自定义字体

- 设置 → 外观 → 字体
- 选择字体文件夹（SAF）
- 支持 TTF / OTF / WOFF / WOFF2
- 单文件上限 40MB，最多 100 个
- App 会把字体复制到私有目录供 WebView 使用
- 打开外观页时每 6 秒检查一次文件夹，新增字体自动出现
- 也可以手动点「刷新」
- 选择字体后会写入本地配置，重启后保留

自定义字体归字体作者所有，请自行确认商用授权。

