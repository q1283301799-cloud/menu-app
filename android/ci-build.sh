#!/usr/bin/env bash
# v3.138 CI-only Android build: unsigned release-style APK signed with an ephemeral CI debug key.
# This key is NOT a release key and must never be used for GitHub Releases.
set -euo pipefail
root="$(cd "$(dirname "$0")" && (pwd -W 2>/dev/null || pwd))"
app="$root/app"
out="$root/build-ci"
libs="$root/libs"
export JAVA_HOME="${JAVA_HOME:-}"
[ -n "$ANDROID_HOME" ] || { echo "ANDROID_HOME is required" >&2; exit 1; }
bt="${ANDROID_BUILD_TOOLS:-$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -1)}"
jar="${ANDROID_PLATFORM_JAR:-$(ls "$ANDROID_HOME"/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -1)}"
exe=""; d8bin="$bt/d8"; signbin="$bt/apksigner"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) exe=".exe"; d8bin="$bt/d8.bat"; signbin="$bt/apksigner.bat";; esac
[ -f "$bt/aapt2$exe" ] || { echo "aapt2 not found under $bt" >&2; exit 1; }
[ -f "$jar" ] || { echo "android.jar not found" >&2; exit 1; }
PYBIN="${PYTHON:-}"
if [ -z "$PYBIN" ]; then command -v python3 >/dev/null 2>&1 && PYBIN=python3 || PYBIN=python; fi
echo "build-tools: $bt"; echo "platform jar: $jar"
ver="$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' "$app/AndroidManifest.xml" | head -1)"
code="$(sed -n 's/.*android:versionCode="\([^"]*\)".*/\1/p' "$app/AndroidManifest.xml" | head -1)"
rm -rf "$out"; mkdir -p "$out/classes" "$out/gen" "$out/dex"
echo "== aapt2 compile ($ver / $code)"
# v3.178 构建期资源预处理：源 PNG 保留在仓库，写入临时 res 时无损转 WebP（像素一致）
"$PYBIN" "$root/../scripts/prepare_webp_res.py" --src "$app/res" --dst "$out/res"
"$bt/aapt2$exe" compile --dir "$out/res" -o "$out/res.zip"
echo "== aapt2 link"
"$bt/aapt2$exe" link -o "$out/raw.apk" -I "$jar" --manifest "$app/AndroidManifest.xml" -A "$app/assets" --java "$out/gen" \
  --min-sdk-version 24 --target-sdk-version 35 --version-code "$code" --version-name "$ver" "$out/res.zip"
echo "== javac"
mapfile -t java_files < <(find "$app/src" "$out/gen" -name '*.java')
cp_sep=":"; cp_jar="$jar"; cp_lib="$libs/libtorrent4j-2.1.0-39.jar"; cp_zxing="$libs/zxing-core-3.5.3.jar"
if [ -n "$exe" ]; then cp_sep=";"; cp_jar="$(cygpath -w "$cp_jar")"; cp_lib="$(cygpath -w "$cp_lib")"; cp_zxing="$(cygpath -w "$cp_zxing")"; fi
"$JAVA_HOME/bin/javac$exe" -encoding UTF-8 -J-Duser.language=en --release 11 -nowarn -cp "$cp_jar$cp_sep$cp_lib$cp_sep$cp_zxing" -d "$out/classes" "${java_files[@]}"
echo "== r8/d8"
find "$out/classes" -name '*.class' | sort > "$out/d8args.txt"
echo "$libs/libtorrent4j-2.1.0-39.jar" >> "$out/d8args.txt"
echo "$libs/zxing-core-3.5.3.jar" >> "$out/d8args.txt"
if [ -f "$bt/lib/d8.jar" ] && "$JAVA_HOME/bin/java$exe" -cp "$bt/lib/d8.jar" com.android.tools.r8.R8 --version >/dev/null 2>&1; then
  "$JAVA_HOME/bin/java$exe" -Xmx2g -cp "$bt/lib/d8.jar" com.android.tools.r8.R8 \
    --lib "$jar" --min-api 24 --release --no-data-resources \
    --pg-conf "$root/r8.pro" --output "$out/dex" "@$out/d8args.txt"
else
  "$d8bin" --lib "$jar" --min-api 24 --output "$out/dex" "@$out/d8args.txt"
fi
# CI smoke APK intentionally ships no native P2P .so: libtorrent4j only provides arm64/arm libs,
# while GitHub's KVM emulator is x86_64. P2P is covered by release/device checks, not this gate.
echo "== normalize asset entries + package"
"$PYBIN" - "$out/raw.apk" "$out/dex/classes.dex" "$out/unsigned.apk" <<'PY'
import sys, zipfile
raw, dex, dst = sys.argv[1:4]
with zipfile.ZipFile(raw) as zin, zipfile.ZipFile(dst, 'w') as zout:
    for info in zin.infolist():
        name = info.filename.replace('\\', '/')
        if not name or name.endswith('/') or name.startswith('lib/'):
            continue
        data = zin.read(info.filename)
        keep_stored = info.compress_type == zipfile.ZIP_STORED
        zi = zipfile.ZipInfo(name)
        zi.compress_type = zipfile.ZIP_STORED if keep_stored else zipfile.ZIP_DEFLATED
        zout.writestr(zi, data)
    zi = zipfile.ZipInfo('classes.dex'); zi.compress_type = zipfile.ZIP_DEFLATED
    zout.writestr(zi, open(dex, 'rb').read())
PY
echo "== zipalign (-P 16 for 16KB pages)"
"$bt/zipalign$exe" -f -P 16 4 "$out/unsigned.apk" "$out/aligned.apk"
"$bt/zipalign$exe" -c -P 16 4 "$out/aligned.apk"
echo "== sign with ephemeral CI debug key (never for release)"
rm -f "$out/ci-debug.jks"
"$JAVA_HOME/bin/keytool$exe" -genkeypair -keystore "$out/ci-debug.jks" -storepass android -keypass android \
  -alias cidebug -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=MenuApp CI Debug,O=MenuApp,C=CN" >/dev/null 2>&1
"$signbin" sign --ks "$out/ci-debug.jks" --ks-pass pass:android --key-pass pass:android \
  --ks-key-alias cidebug --out "$root/ci-debug.apk" "$out/aligned.apk"
"$signbin" verify --verbose "$root/ci-debug.apk" | head -5
ls -lh "$root/ci-debug.apk"