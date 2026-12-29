#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
tools="$root/tools"
jdk="$tools/jdk_tmp/jdk-17.0.2"
bt="$tools/bt_tmp/android-14"
jar="$tools/pf_tmp/android-35/android.jar"
app="$root/app"
out="$root/build"
libs="$root/libs"
export JAVA_HOME="$jdk"
export PATH="$jdk/bin:$bt:$PATH"
ver="$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' "$app/AndroidManifest.xml" | head -1)"
code="$(sed -n 's/.*android:versionCode="\([^"]*\)".*/\1/p' "$app/AndroidManifest.xml" | head -1)"

# ---------------------------------------------------------------------------
# 签名密钥：固定复用同一个 keystore，缺失即报错，绝不自动生成新密钥。
# 一旦在构建机上新生成密钥，产物的证书就和历史版本不同，用户无法覆盖安装。
# ---------------------------------------------------------------------------
props="$root/keystore.properties"
[ -f "$props" ] || { echo "缺少 $props，无法确定签名配置" >&2; exit 1; }
ks_rel="$(sed -n 's/^storeFile=//p' "$props" | tr -d '\r' | head -1)"
ks_alias="$(sed -n 's/^keyAlias=//p' "$props" | tr -d '\r' | head -1)"
expected_sha="$(sed -n 's/^certSha256=//p' "$props" | tr -d '\r' | head -1)"
store_pass="${MENU_KEYSTORE_PASS:-android}"
key_pass="${MENU_KEY_PASS:-$store_pass}"
ks="${MENU_KEYSTORE:-$root/$ks_rel}"
norm() { tr 'a-f' 'A-F' | tr -d ' :\r\n'; }

if [ ! -f "$ks" ]; then
  cat >&2 <<EOF
错误：找不到签名密钥 $ks
这个密钥是发布版的唯一签名身份，缺失时不能自动生成新密钥，否则新包无法覆盖安装旧版本。
请从备份恢复（备份建议放在仓库外，例如密码管理器或离线介质），或用 MENU_KEYSTORE=/path/to/menu.jks 指定路径。
期望证书 SHA-256：$expected_sha
EOF
  exit 1
fi

actual_sha="$("$jdk/bin/keytool" -list -v -keystore "$ks" -storepass "$store_pass" -alias "$ks_alias" 2>/dev/null \
  | sed -n 's/.*SHA256: //p' | head -1 | norm)"
if [ -z "$actual_sha" ]; then
  echo "错误：读取 $ks 的证书失败，请检查密钥别名（$ks_alias）和密码（MENU_KEYSTORE_PASS）" >&2
  exit 1
fi
if [ "$actual_sha" != "$(printf '%s' "$expected_sha" | norm)" ]; then
  cat >&2 <<EOF
错误：签名密钥的证书指纹与锁定值不一致，已中止构建。
  密钥文件：$ks
  实际指纹：$actual_sha
  期望指纹：$expected_sha
用这个密钥签名出来的 APK 无法覆盖安装历史版本，请换回原来的密钥再构建。
EOF
  exit 1
fi
echo "== 0/7 签名密钥校验通过：$actual_sha"

# 版本号只能升不能降，降级包同样装不上。
prev_apk="$(ls -1 "$root"/../release/menu-v*-universal.apk 2>/dev/null | sort -V | tail -1 || true)"
if [ -n "$prev_apk" ]; then
  prev_code="$("$bt/aapt2" dump badging "$prev_apk" 2>/dev/null | sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" | head -1)"
  if [ -n "$prev_code" ] && [ "$code" -lt "$prev_code" ]; then
    echo "错误：versionCode $code 低于已发布版本 $prev_code（$prev_apk），用户无法覆盖升级" >&2
    exit 1
  fi
fi

rm -rf "$out"
mkdir -p "$out/classes" "$out/gen" "$out/dex" "$out/native/arm64-v8a" "$out/native/armeabi-v7a"
echo "== 1/7 aapt2 compile ($ver / $code)"
# v3.178 构建期资源预处理：源 PNG 保留在仓库，写入临时 res 时无损转 WebP（像素一致）
python3 "$root/../scripts/prepare_webp_res.py" --src "$app/res" --dst "$out/res"
"$bt/aapt2" compile --dir "$out/res" -o "$out/res.zip"
echo "== 2/7 aapt2 link"
"$bt/aapt2" link -o "$out/unsigned.apk" -I "$jar" --manifest "$app/AndroidManifest.xml" -A "$app/assets" --java "$out/gen" --min-sdk-version 24 --target-sdk-version 35 --version-code "$code" --version-name "$ver" "$out/res.zip"
echo "== 3/7 javac"
mapfile -t java_files < <(find "$app/src" "$out/gen" -name '*.java')
"$jdk/bin/javac" -encoding UTF-8 --release 11 -nowarn -cp "$jar:$libs/libtorrent4j-2.1.0-39.jar:$libs/zxing-core-3.5.3.jar" -d "$out/classes" "${java_files[@]}"
echo "== 4/7 d8/r8"
find "$out/classes" -name '*.class' | sort > "$out/d8args.txt"
echo "$libs/libtorrent4j-2.1.0-39.jar" >> "$out/d8args.txt"
echo "$libs/zxing-core-3.5.3.jar" >> "$out/d8args.txt"
# v3.175：优先使用 build-tools 自带的 R8 收缩未使用类（保留应用/原生桥接/行号，体积更小）；
# 若当前 build-tools 的 d8.jar 不含 R8 则自动退回 d8，保证旧环境仍可构建。
if "$jdk/bin/java" -cp "$bt/lib/d8.jar" com.android.tools.r8.R8 --version >/dev/null 2>&1; then
  "$jdk/bin/java" -Xmx2g -cp "$bt/lib/d8.jar" com.android.tools.r8.R8 \
    --lib "$jar" --min-api 24 --release --no-data-resources \
    --pg-conf "$root/r8.pro" --output "$out/dex" "@$out/d8args.txt"
else
  "$bt/d8" --lib "$jar" --min-api 24 --output "$out/dex" "@$out/d8args.txt"
fi
test -f "$out/dex/classes.dex"
echo "== 5/7 package dex + native libs"
for abi in arm64-v8a armeabi-v7a; do
  case "$abi" in
    arm64-v8a) nj="$libs/libtorrent4j-android-arm64-2.1.0-39.jar" ;;
    armeabi-v7a) nj="$libs/libtorrent4j-android-arm-2.1.0-39.jar" ;;
  esac
  unzip -p "$nj" "lib/$abi/libtorrent4j.so" > "$out/native/$abi/libtorrent4j.so"
done
# v3.175 字节级可复现：aapt2 生成的条目固定为 1980-01-01（date_time=(1980, 1, 1, 0, 0, 0)），新增 dex/so 也必须使用固定时间戳与权限；
# 由 scripts/pack_apk.py 保留 aapt2 原始压缩流并对 dex/so 使用 Zopfli Deflate（无 zopfli 时退回 zlib 9）。
python3 "$root/../scripts/pack_apk.py" "$out/unsigned.apk" "$out/unsigned-packed.apk" \
  --dex "$out/dex/classes.dex" \
  --arm64 "$out/native/arm64-v8a/libtorrent4j.so" \
  --armv7 "$out/native/armeabi-v7a/libtorrent4j.so"
mv "$out/unsigned-packed.apk" "$out/unsigned.apk"
echo "== 6/7 zipalign"
# build-tools 35+ 才支持 -P 16（16KB 页对齐）；旧版自动退回 -p 避免直接构建失败
ZL_ALIGN="-f 4"
if "$bt/zipalign" 2>&1 | grep -q -- " -P "; then ZL_ALIGN="-f -P 16 4"; fi
"$bt/zipalign" $ZL_ALIGN "$out/unsigned.apk" "$out/aligned.apk"
echo "== 7/7 sign"
rm -f "$root/menu.apk" "$root/menu-arm64.apk" "$root/menu-armv7.apk" "$root"/menu*.apk.idsig
"$bt/apksigner" sign --v1-signing-enabled false --ks "$ks" --ks-pass "pass:$store_pass" --key-pass "pass:$key_pass" --ks-key-alias "$ks_alias" --out "$root/menu.apk" "$out/aligned.apk"
for pair in "arm64-v8a:armeabi-v7a:menu-arm64.apk" "armeabi-v7a:arm64-v8a:menu-armv7.apk"; do
  IFS=: read -r abi other file <<< "$pair"
  cp "$out/unsigned.apk" "$out/abi-$abi.apk"
  (cd "$out" && zip -q -d "abi-$abi.apk" "lib/$other/libtorrent4j.so" >/dev/null 2>&1 || true)
  "$bt/zipalign" $ZL_ALIGN "$out/abi-$abi.apk" "$out/abi-$abi-aligned.apk"
  "$bt/apksigner" sign --v1-signing-enabled false --ks "$ks" --ks-pass "pass:$store_pass" --key-pass "pass:$key_pass" --ks-key-alias "$ks_alias" --out "$root/$file" "$out/abi-$abi-aligned.apk"
  rm -f "$root/$file.idsig"
done
rm -f "$root/menu.apk.idsig"

# 产物自检：签名证书必须与锁定指纹一致
"$root/../scripts/verify-apk-signature.sh" "$root/menu.apk" "$root/menu-arm64.apk" "$root/menu-armv7.apk"
ls -lh "$root"/menu*.apk
