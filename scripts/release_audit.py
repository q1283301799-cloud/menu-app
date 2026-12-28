#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.152 发布前安全/隐私/依赖自动核对门禁。

检查：依赖版本固定、Manifest 权限逐项写入隐私文档、隐私文档覆盖联网行为与不接统计 SDK、
崩溃日志/诊断导出脱敏与 WebDAV HTTP 密码不进日志的代码标记、关键回归测试与质量脚本存在。
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f:
        return f.read()


def main():
    errors = []

    # 1) 依赖锁定
    for rel in ('requirements-dev.txt',):
        for line in read(rel).splitlines():
            line = line.strip()
            if line and not line.startswith('#') and '==' not in line:
                errors.append('%s 存在未固定版本依赖: %s' % (rel, line))
    for rel in ('package.json', 'desktop/package.json'):
        p = json.loads(read(rel))
        for sec in ('dependencies', 'devDependencies'):
            for name, ver in (p.get(sec) or {}).items():
                if not re.match(r'^\d+\.\d+\.\d+', str(ver)):
                    errors.append('%s %s.%s 未精确固定: %s' % (rel, sec, name, ver))
    if not os.path.exists(os.path.join(ROOT, 'package-lock.json')):
        errors.append('缺少根 package-lock.json')

    # 2) 权限与隐私文档逐项一致
    manifest = read('android/app/AndroidManifest.xml')
    perms = sorted(set(re.findall(r'android\.permission\.([A-Z0-9_]+)', manifest)))
    privacy = read('docs/PRIVACY.md')
    for perm in perms:
        if perm not in privacy:
            errors.append('权限未写入 docs/PRIVACY.md: %s' % perm)
    for kw in ('百度网盘', 'WebDAV', '局域网', '定位', 'P2P', '不接入', '统计 SDK', 'token', '明文 HTTP'):
        if kw not in privacy:
            errors.append('PRIVACY.md 缺少关键说明: %s' % kw)
    if 'openfoodfacts.org' not in privacy.lower():
        errors.append('PRIVACY.md 缺少 Open Food Facts 联网说明')
    if '更新日期' not in privacy:
        errors.append('PRIVACY.md 缺少更新日期')

    # 3) 诊断脱敏 / 崩溃归档 / WebDAV 明文警示标记
    diag = read('android/app/assets/js/diagnostics.js')
    crash = read('android/app/src/com/dsh/menu/CrashReporter.java')
    main_java = read('android/app/src/com/dsh/menu/MainActivity.java')
    backup_src = read('android/app/assets/js/backup-domain.js') + '\n' + read('android/app/assets/js/backup-webdav.js')
    if 'function redactDiagDeep' not in diag or 'crashLog' not in diag:
        errors.append('诊断导出缺少脱敏或崩溃日志字段')
    for marker in ('sanitize(', 'readArchive', 'last-crash-archive'):
        if marker not in crash:
            errors.append('CrashReporter 缺少脱敏归档标记: %s' % marker)
    if 'getDiagnosticCrashLog' not in main_java:
        errors.append('MainActivity 缺少诊断崩溃日志桥')
    if 'webdavHttpDanger' not in backup_src or '明文 HTTP' not in backup_src:
        errors.append('WebDAV HTTP 明文警示缺失')

    # 4) 不接统计 SDK
    js_dir = os.path.join(ROOT, 'android/app/assets/js')
    bad_sdk = re.compile(r'google-analytics|googletagmanager|umeng|sentry\.io|firebase-analytics|bugsnag', re.I)
    for name in sorted(os.listdir(js_dir)):
        if name.endswith('.js') and bad_sdk.search(read('android/app/assets/js/' + name)):
            errors.append('发现统计/上报 SDK 引用: ' + name)

    # 5) 关键质量脚本与回归存在
    for rel in ('scripts/i18n_quality.py', 'scripts/repo_size_audit.py', 'scripts/clean_clone_verify.ps1',
                'tests/sim-device/feat-v3152-3152.mjs', 'docs/PRIVACY.md', 'docs/REAL-DEVICE-CHECKLIST.md'):
        if not os.path.exists(os.path.join(ROOT, rel)):
            errors.append('缺少发布治理文件: ' + rel)

    print('release audit: permissions=%d privacy=%d bytes diagnostics=%d bytes' % (len(perms), len(privacy), len(diag)))
    if errors:
        for e in errors:
            print('FAIL ' + e)
        return 1
    print('PASS release audit (deps pinned / permissions in privacy / redaction / no analytics SDK / governance files)')
    return 0


if __name__ == '__main__':
    sys.exit(main())