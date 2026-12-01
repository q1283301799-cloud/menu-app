# 第三方组件

## libtorrent4j 2.1.0-39

- 项目：https://github.com/aldenml/libtorrent4j
- 许可证：MIT License
- 用途：Java/SWIG 接口，Android 端 P2P 下载引擎
- 打包内容：核心 jar、`arm64-v8a` / `armeabi-v7a` 的 `libtorrent4j.so`

## libtorrent

- 项目：https://github.com/arvidn/libtorrent
- 许可证：BSD 3-Clause
- 用途：libtorrent4j 的底层 BitTorrent 实现

## 说明

`libtorrent4j` 原版核心 jar 的 `MethodParameters` 属性包含无名参数，当前 d8 版本会崩溃；构建时使用 ASM 仅移除该调试属性，未修改业务字节码。
