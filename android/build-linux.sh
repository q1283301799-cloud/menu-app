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
rm -rf "$out"
mkdir -p "$out/classes" "$out/dex" "$out/native/arm64-v8a" "$out/native/armeabi-v7a"
echo "== 1/7 aapt2 compile ($ver / $code)"
"$bt/aapt2" compile --dir "$app/res" -o "$out/res.zip"
echo "== 2/7 aapt2 link"
"$bt/aapt2" link -o "$out/unsigned.apk" -I "$jar" --manifest "$app/AndroidManifest.xml" -A "$app/assets" --min-sdk-version 24 --target-sdk-version 34 --version-code "$code" --version-name "$ver" "$out/res.zip"
echo "== 3/7 javac"
mapfile -t java_files < <(find "$app/src" -name '*.java')
"$jdk/bin/javac" -encoding UTF-8 --release 11 -nowarn -cp "$jar:$libs/libtorrent4j-2.1.0-39.jar" -d "$out/classes" "${java_files[@]}"
echo "== 4/7 d8"
find "$out/classes" -name '*.class' > "$out/d8args.txt"
echo "$libs/libtorrent4j-2.1.0-39.jar" >> "$out/d8args.txt"
"$bt/d8" --lib "$jar" --min-api 24 --output "$out/dex" "@$out/d8args.txt"
test -f "$out/dex/classes.dex"
echo "== 5/7 package dex + native libs"
for abi in arm64-v8a armeabi-v7a; do
  case "$abi" in
    arm64-v8a) nj="$libs/libtorrent4j-android-arm64-2.1.0-39.jar" ;;
    armeabi-v7a) nj="$libs/libtorrent4j-android-arm-2.1.0-39.jar" ;;
  esac
  unzip -p "$nj" "lib/$abi/libtorrent4j.so" > "$out/native/$abi/libtorrent4j.so"
done
python3 - "$out/unsigned.apk" "$out/dex/classes.dex" "$out/native" <<'PY'
import sys, zipfile
apk, dex, native = sys.argv[1:4]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
    for abi in ('arm64-v8a', 'armeabi-v7a'):
        z.write(f'{native}/{abi}/libtorrent4j.so', f'lib/{abi}/libtorrent4j.so')
PY
echo "== 6/7 zipalign"
"$bt/zipalign" -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"
echo "== 7/7 sign"
ks="$tools/keystore/menu.jks"
mkdir -p "$(dirname "$ks")"
if [ ! -f "$ks" ]; then
  "$jdk/bin/keytool" -genkeypair -keystore "$ks" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Menu, OU=DSH, O=DSH, L=CN, ST=CN, C=CN" >/dev/null 2>&1
fi
rm -f "$root/menu.apk" "$root/menu-arm64.apk" "$root/menu-armv7.apk" "$root"/menu*.apk.idsig
"$bt/apksigner" sign --ks "$ks" --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out "$root/menu.apk" "$out/aligned.apk"
for pair in "arm64-v8a:armeabi-v7a:menu-arm64.apk" "armeabi-v7a:arm64-v8a:menu-armv7.apk"; do
  IFS=: read -r abi other file <<< "$pair"
  cp "$out/unsigned.apk" "$out/abi-$abi.apk"
  (cd "$out" && zip -q -d "abi-$abi.apk" "lib/$other/libtorrent4j.so" >/dev/null 2>&1 || true)
  "$bt/zipalign" -f -p 4 "$out/abi-$abi.apk" "$out/abi-$abi-aligned.apk"
  "$bt/apksigner" sign --ks "$ks" --ks-pass pass:android --key-pass pass:android --ks-key-alias androiddebugkey --out "$root/$file" "$out/abi-$abi-aligned.apk"
  rm -f "$root/$file.idsig"
done
rm -f "$root/menu.apk.idsig"
ls -lh "$root"/menu*.apk
