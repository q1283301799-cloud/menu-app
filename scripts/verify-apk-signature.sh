#!/usr/bin/env bash
# 校验 APK 的签名证书是否与 android/keystore.properties 锁定的指纹一致。
# 用法：scripts/verify-apk-signature.sh release/menu-v3.116-universal.apk [...]
# 退出码：0 全部一致；1 有不一致或读取失败。
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
props="$root/android/keystore.properties"
[ -f "$props" ] || { echo "缺少 $props" >&2; exit 1; }

expected="$(sed -n 's/^certSha256=//p' "$props" | tr -d '\r' | head -1)"
[ -n "$expected" ] || { echo "$props 里没有 certSha256" >&2; exit 1; }

normalize() { tr 'a-f' 'A-F' | tr -d ' :\r\n'; }
want="$(printf '%s' "$expected" | normalize)"

apksigner="$root/android/tools/bt_tmp/android-14/apksigner"
[ -x "$apksigner" ] || apksigner="$(command -v apksigner || true)"

fail=0
for apk in "$@"; do
  [ -f "$apk" ] || { echo "FAIL  $apk 不存在"; fail=1; continue; }
  got=""
  if [ -n "$apksigner" ] && [ -x "$apksigner" ]; then
    got="$("$apksigner" verify --print-certs "$apk" 2>/dev/null \
      | sed -n 's/^Signer #1 certificate SHA-256 digest: //p' | head -1 | normalize || true)"
  fi
  if [ -z "$got" ]; then
    # 回退：从 v1 签名块 META-INF/*.RSA 里取证书
    rsa="$(unzip -Z1 "$apk" 2>/dev/null | grep -E '^META-INF/.*\.(RSA|DSA|EC)$' | head -1 || true)"
    if [ -n "$rsa" ]; then
      got="$(unzip -p "$apk" "$rsa" 2>/dev/null \
        | openssl pkcs7 -inform DER -print_certs 2>/dev/null \
        | openssl x509 -noout -fingerprint -sha256 2>/dev/null \
        | sed 's/^.*=//' | normalize || true)"
    fi
  fi
  if [ "$got" = "$want" ]; then
    echo "OK    $apk  $got"
  else
    echo "FAIL  $apk  实际 ${got:-<读不到>}  期望 $want"
    fail=1
  fi
done

if [ "$fail" -ne 0 ]; then
  echo "" >&2
  echo "签名证书与锁定指纹不一致：这样的 APK 无法覆盖安装历史版本，请勿发布。" >&2
  exit 1
fi