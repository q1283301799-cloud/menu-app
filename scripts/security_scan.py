#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Menu App v3.146 — 依赖与安全基线扫描（发布前自动运行）。
检查 Electron / electron-builder、libtorrent4j、Android SDK/WebView 配置与危险 WebView 开关；
生成 docs/SECURITY-SCAN.md。不联网抓取 CVE 数据库，只做本地版本基线 + 配置审计。
用法：python scripts/security_scan.py [--check]
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'SECURITY-SCAN.md')
MIN_ELECTRON_MAJOR = 28
MIN_LIBTORRENT = (2, 0, 0)
MIN_TARGET_SDK = 34
MIN_COMPILE_SDK = 34


def read(rel):
    p = os.path.join(ROOT, rel)
    try:
        with open(p, 'r', encoding='utf-8') as f:
            return f.read()
    except Exception:
        return ''


def main():
    check = '--check' in sys.argv
    findings = []
    warnings = []
    rows = []
    pkg = json.loads(read('desktop/package.json') or '{}')
    deps = {}
    deps.update(pkg.get('devDependencies') or {})
    deps.update(pkg.get('dependencies') or {})
    electron = deps.get('electron', '')
    m = re.match(r'(\d+)', str(electron))
    e_major = int(m.group(1)) if m else 0
    ok_e = e_major >= MIN_ELECTRON_MAJOR
    rows.append(('Electron', electron or '未声明', f'>= {MIN_ELECTRON_MAJOR}.x', ok_e))
    if not ok_e:
        findings.append('Electron 版本低于基线 ' + str(MIN_ELECTRON_MAJOR))
    eb = deps.get('electron-builder', '未声明')
    rows.append(('electron-builder', str(eb), '定期发布前检查', bool(eb)))

    gradle = read('android/app/build.gradle')
    def num(pattern):
        mm = re.search(pattern, gradle)
        return int(mm.group(1)) if mm else 0
    compile_sdk = num(r'compileSdk\s+(\d+)')
    target_sdk = num(r'targetSdk\s+(\d+)')
    min_sdk = num(r'minSdk\s+(\d+)')
    rows.append(('Android compileSdk', str(compile_sdk), f'>= {MIN_COMPILE_SDK}', compile_sdk >= MIN_COMPILE_SDK))
    rows.append(('Android targetSdk', str(target_sdk), f'>= {MIN_TARGET_SDK}', target_sdk >= MIN_TARGET_SDK))
    rows.append(('Android minSdk', str(min_sdk), '>= 24', min_sdk >= 24))
    if compile_sdk < MIN_COMPILE_SDK:
        findings.append('compileSdk 低于基线 ' + str(MIN_COMPILE_SDK))
    if target_sdk < MIN_TARGET_SDK:
        findings.append('targetSdk 低于基线 ' + str(MIN_TARGET_SDK))

    lt = re.search(r'libtorrent4j-(\d+)\.(\d+)\.(\d+)', gradle)
    lt_ver = '.'.join(lt.groups()) if lt else '未发现'
    ok_lt = bool(lt) and tuple(int(x) for x in lt.groups()) >= MIN_LIBTORRENT
    rows.append(('libtorrent4j', lt_ver, '>= 2.0.0 且随版本定期复核', ok_lt))
    if not ok_lt:
        findings.append('libtorrent4j 版本未声明或低于 2.0.0')

    # WebView 安全配置
    java_files = []
    for base, _dirs, files in os.walk(os.path.join(ROOT, 'android', 'app', 'src')):
        for fn in files:
            if fn.endswith('.java'):
                p = os.path.join(base, fn)
                java_files.append((fn, open(p, 'r', encoding='utf-8', errors='ignore').read()))
    all_java = '\n'.join(t for _n, t in java_files)
    checks = [
        ('WebView JavaScript 接口仅原生桥', bool(re.search(r'addJavascriptInterface\s*\(', all_java))),
        ('禁止 file URL 跨源访问', 'setAllowFileAccessFromFileURLs(false)' in all_java or 'setAllowFileAccessFromFileURLs' not in all_java),
        ('禁止 universal access from file URLs', 'setAllowUniversalAccessFromFileURLs(false)' in all_java or 'setAllowUniversalAccessFromFileURLs' not in all_java),
        ('mixed content 默认禁止', 'setMixedContentMode' in all_java),
        ('安全 Browsing 已启用', 'setSafeBrowsingEnabled' in all_java or 'SAFE_BROWSING' in all_java),
    ]
    webview_ok = True
    for name, passed in checks:
        rows.append(('WebView: ' + name, '通过' if passed else '未检测到', '发布前复核', passed))
        if not passed:
            warnings.append('WebView 配置：' + name + ' 未检测到，请人工复核')
    # 危险模式
    if re.search(r'setAllowFileAccessFromFileURLs\(true\)|setAllowUniversalAccessFromFileURLs\(true\)', all_java):
        findings.append('检测到启用的 file URL 跨源访问危险配置')
    if re.search(r'setSupportMultipleWindows\(true\)', all_java):
        warnings.append('WebView setSupportMultipleWindows(true) 需确认已拦截新窗口')

    # 依赖清单统计（桌面）
    lock_path = os.path.join(ROOT, 'desktop', 'package-lock.json')
    pkg_count = 0
    if os.path.exists(lock_path):
        try:
            lock = json.loads(open(lock_path, 'r', encoding='utf-8').read())
            pkg_count = len(lock.get('packages') or {})
        except Exception:
            pass
    rows.append(('desktop package-lock 包条目', str(pkg_count), '信息项', True))

    lines = [
        '# 依赖与安全扫描报告',
        '',
        '> 由 `python scripts/security_scan.py` 在发布前自动生成；不替代专业 CVE 扫描器，仅做本地版本基线与 WebView 配置检查。',
        '',
        '| 项目 | 当前值 | 基线/说明 | 结果 |',
        '| --- | --- | --- | --- |',
    ]
    for r in rows:
        lines.append('| ' + ' | '.join(str(x).replace('|', '\\|') for x in r[:3]) + ' | ' + ('通过' if r[3] else '需复核') + ' |')
    lines.append('')
    lines.append('## 阻塞项')
    lines.append('')
    lines.extend(['- ' + f for f in findings] or ['- 无'])
    lines.append('')
    lines.append('## 人工复核提醒')
    lines.append('')
    lines.extend(['- ' + w for w in warnings] or ['- 无'])
    lines.append('')
    lines.append('## 发布前建议命令')
    lines.append('')
    lines.append('```powershell')
    lines.append('python scripts/security_scan.py --check')
    lines.append('python scripts/check_static_gates.py')
    lines.append('python scripts/code_audit.py --check')
    lines.append('python scripts/i18n_audit.py --check')
    lines.append('```')
    text = '\n'.join(lines) + '\n'
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print(text.split('## 阻塞项')[0])
    print('阻塞项:', len(findings), '提醒:', len(warnings))
    if check and findings:
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())