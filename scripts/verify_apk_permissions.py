#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.153 真实 APK 权限审计：用 aapt2 dump permissions 解析已构建 APK，核对每项权限都写入 docs/PRIVACY.md。"""
import glob
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def find_aapt2():
    env = os.environ.get('AAPT2')
    if env and os.path.exists(env):
        return env
    for home in (os.environ.get('ANDROID_HOME'), os.environ.get('ANDROID_SDK_ROOT'), '/usr/local/lib/android/sdk'):
        if not home:
            continue
        cands = glob.glob(os.path.join(home, 'build-tools', '*', 'aapt2'))
        if cands:
            return sorted(cands)[-1]
    return shutil.which('aapt2')


def main():
    if len(sys.argv) < 2:
        print('usage: python scripts/verify_apk_permissions.py <apk>')
        return 2
    apk = sys.argv[1]
    if not os.path.exists(apk):
        print('FAIL APK not found: ' + apk)
        return 1
    aapt2 = find_aapt2()
    if not aapt2:
        print('FAIL aapt2 not found (set ANDROID_HOME or AAPT2)')
        return 1
    out = subprocess.check_output([aapt2, 'dump', 'permissions', apk], stderr=subprocess.STDOUT).decode('utf-8', 'replace')
    perms = sorted(set(re.findall(r'uses-permission:\s*(?:name=)?[\'"]?([A-Za-z0-9_.]+)', out)))
    if not perms:
        perms = sorted(set(re.findall(r'android\.permission\.[A-Z0-9_]+', out)))
    privacy = open(os.path.join(ROOT, 'docs', 'PRIVACY.md'), encoding='utf-8').read()
    missing = [p for p in perms if p.split('.')[-1] not in privacy and p not in privacy]
    print('APK permissions: %d' % len(perms))
    for p in perms:
        print('  ' + p)
    if len(perms) < 10:
        print('FAIL 权限数量异常偏少')
        return 1
    if missing:
        print('FAIL 未写入 docs/PRIVACY.md: ' + ', '.join(missing))
        return 1
    print('PASS APK permission audit against docs/PRIVACY.md')
    return 0


if __name__ == '__main__':
    sys.exit(main())