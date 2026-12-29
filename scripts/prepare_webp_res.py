#!/usr/bin/env python3
"""v3.178 构建期图标资源预处理：把源 PNG 图标无损转成 WebP 后写入临时 res 目录。

仓库继续保存原始 PNG 以便直接查看/校验与 Android Gradle 构建；
build-linux.sh 与 ci-build.sh 在 aapt2 compile 前调用本脚本，将
mipmap-xxxhdpi/ic_launcher.png、ic_launcher_foreground.png 以无损 WebP
（RGBA 像素完全一致，exact=True）写入临时资源目录，减少 APK 体积。
"""
import argparse
import shutil
import sys
from pathlib import Path

TARGETS = (
    'mipmap-xxxhdpi/ic_launcher.png',
    'mipmap-xxxhdpi/ic_launcher_foreground.png',
)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', required=True, help='source res directory')
    ap.add_argument('--dst', required=True, help='temporary res directory to write')
    args = ap.parse_args()
    try:
        from PIL import Image
    except Exception as exc:  # pragma: no cover - build env guard
        print('prepare_webp_res: Pillow is required (pip install Pillow==10.4.0): %s' % exc, file=sys.stderr)
        return 2
    src = Path(args.src)
    dst = Path(args.dst)
    if not src.is_dir():
        print('prepare_webp_res: source res directory not found: %s' % src, file=sys.stderr)
        return 1
    if dst.exists():
        shutil.rmtree(dst)
    targets = set(TARGETS)
    seen = set()
    png_bytes = 0
    webp_bytes = 0
    for path in sorted(src.rglob('*')):
        if path.is_dir():
            continue
        rel = path.relative_to(src).as_posix()
        out = dst / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        if rel in targets:
            im = Image.open(path)
            im.load()
            if im.mode != 'RGBA':
                im = im.convert('RGBA')
            out_webp = out.with_suffix('.webp')
            im.save(out_webp, format='WEBP', lossless=True, quality=100, method=6, exact=True)
            png_bytes += path.stat().st_size
            webp_bytes += out_webp.stat().st_size
            seen.add(rel)
        else:
            shutil.copy2(path, out)
    missing = targets - seen
    if missing:
        print('prepare_webp_res: missing source icon(s): %s' % ', '.join(sorted(missing)), file=sys.stderr)
        return 1
    print('prepare_webp_res: webp_icons=%d png_bytes=%d webp_bytes=%d saved=%d' % (
        len(seen), png_bytes, webp_bytes, png_bytes - webp_bytes))
    return 0


if __name__ == '__main__':
    sys.exit(main())