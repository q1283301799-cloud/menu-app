#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.154 可复现构建环境清单：记录 JDK / Node / Python / Android build-tools 与依赖锁文件 SHA-256。
用法: python scripts/build_env_manifest.py [--out build-env-manifest.json]"""
import argparse
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCK_FILES = ['package-lock.json', 'desktop/package-lock.json', 'requirements-dev.txt', 'requirements.txt', 'android/build.gradle', 'android/app/build.gradle', 'desktop/package.json', '.nvmrc']


def sha256(path):
    if not os.path.exists(path):
        return None
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def cmd_version(args):
    exe = shutil.which(args[0])
    if not exe:
        return ''
    try:
        r = subprocess.run([exe] + args[1:], capture_output=True, text=True, timeout=12)
        return ((r.stdout or '') + (r.stderr or '')).strip().splitlines()[0] if (r.stdout or r.stderr) else ''
    except Exception:
        return ''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='')
    args = ap.parse_args()
    build_ps1 = ''
    p = os.path.join(ROOT, 'android', 'build.ps1')
    if os.path.exists(p):
        build_ps1 = open(p, encoding='utf-8-sig').read()
    gradle_path = os.path.join(ROOT, 'android', 'app', 'build.gradle')
    gradle = open(gradle_path, encoding='utf-8').read() if os.path.exists(gradle_path) else ''
    sdk = re.search(r'compileSdk\s+(\d+)', gradle)
    jdk_pin = re.search(r'jdk_tmp\\jdk-([\d.]+)', build_ps1) if build_ps1 else None
    bt_pin = re.search(r'bt_tmp\\android-(\d+)', build_ps1) if build_ps1 else None
    pf_pin = re.search(r'pf_tmp\\android-(\d+)', build_ps1) if build_ps1 else None
    data = {
        'generatedAt': datetime.now(timezone.utc).isoformat(),
        'os': platform.platform(),
        'node': cmd_version(['node', '-v']),
        'npm': cmd_version(['npm', '-v']),
        'python': sys.version.split()[0],
        'java': cmd_version(['java', '-version']) or os.environ.get('JAVA_HOME', ''),
        'javac': cmd_version(['javac', '-version']),
        'androidCompileSdk': sdk.group(1) if sdk else 'unknown',
        'androidBuildTools': ('android-' + bt_pin.group(1)) if bt_pin else ('AGP managed' + ((' (compileSdk %s)' % sdk.group(1)) if sdk else '')),
        'androidPlatformJar': ('android-' + pf_pin.group(1)) if pf_pin else 'unknown',
        'androidJdkPin': ('jdk-' + jdk_pin.group(1)) if jdk_pin else 'unknown',
        'pinnedVersions': {
            'node': open(os.path.join(ROOT, '.nvmrc'), encoding='utf-8').read().strip() if os.path.exists(os.path.join(ROOT, '.nvmrc')) else '',
            'python': open(os.path.join(ROOT, 'requirements-dev.txt'), encoding='utf-8').read().strip() if os.path.exists(os.path.join(ROOT, 'requirements-dev.txt')) else '',
            'androidBuildTools': ('android-' + bt_pin.group(1)) if bt_pin else '',
            'androidJdk': ('jdk-' + jdk_pin.group(1)) if jdk_pin else '',
        },
        'lockHashesSha256': {rel: sha256(os.path.join(ROOT, rel)) for rel in LOCK_FILES if os.path.exists(os.path.join(ROOT, rel))},
    }
    text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    if args.out:
        out = args.out if os.path.isabs(args.out) else os.path.join(ROOT, args.out)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, 'w', encoding='utf-8', newline='\n').write(text)
        print('wrote ' + out)
    else:
        print(text)


if __name__ == '__main__':
    main()
