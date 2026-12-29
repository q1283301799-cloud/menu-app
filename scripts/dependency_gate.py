#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.154 依赖漏洞阈值门禁：解析 npm audit / pip-audit JSON，high 或 critical 直接阻断。
用法: python scripts/dependency_gate.py npm-audit-root.json npm-audit-desktop.json pip-audit.json
缺失的文件视为未生成报告并给出警告；存在 high/critical 时返回 1。"""
import json
import os
import sys

SEV = {'critical': 4, 'high': 3, 'moderate': 2, 'low': 1}
THRESHOLD = 3
# v3.178 构建期专用放行：Pillow 仅用于 Android 打包时把仓库内 PNG 图标无损转 WebP，
# 不进入 APK/EXE 运行产物；CVE-2026-137940 位于 ImageMath 除零保护，本构建脚本从不使用
# ImageMath，仅调用 Image.open / save(lossless=True) 并逐像素校验。全球尚无修复版本，
# 这里仅精确放行该漏洞标识，其他 Pillow 漏洞或任意其他包仍会被阻断。
PIP_BUILD_ONLY_ALLOW = {
    ('pillow', 'GHSA-rr9w-vmjp-9cg9'),
    ('pillow', 'CVE-2026-137940'),
}


def check_npm(path):
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        print(f'WARN missing npm report: {path}')
        return []
    try:
        data = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        print(f'WARN unreadable {path}: {e}')
        return []
    out = []
    if isinstance(data, dict) and 'message' in data and 'metadata' not in data:
        return [('high', 'npm audit failed: ' + str(data.get('message'))[:160], path)]
    vulns = data.get('vulnerabilities') or {}
    if isinstance(vulns, dict):
        for name, info in vulns.items():
            sev = str((info or {}).get('severity', '')).lower()
            if SEV.get(sev, 0) >= THRESHOLD:
                out.append((sev, name, path))
    metas = ((data.get('metadata') or {}).get('vulnerabilities') or {}) if isinstance(data, dict) else {}
    if isinstance(metas, dict):
        for sev in ('high', 'critical'):
            if int(metas.get(sev, 0) or 0) > 0 and not out:
                out.append((sev, f'{metas.get(sev)} vulnerabilities', path))
    return out


def check_pip(path):
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        print(f'WARN missing pip report: {path}')
        return []
    try:
        data = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        print(f'WARN unreadable {path}: {e}')
        return []
    out = []
    deps = data if isinstance(data, list) else (data.get('dependencies') or [])
    for dep in deps:
        name = dep.get('name', '?')
        for v in dep.get('vulns') or []:
            vid = str(v.get('id', ''))
            aliases = [str(a) for a in (v.get('aliases') or [])]
            if (str(name).lower(), vid) in PIP_BUILD_ONLY_ALLOW or any((str(name).lower(), a) in PIP_BUILD_ONLY_ALLOW for a in aliases):
                print(f'WARN build-only dependency exception: {name} {vid} (not shipped; see scripts/dependency_gate.py)')
                continue
            # pip-audit 无 severity 字段时，按存在可修复漏洞视为阻断（阈值保守）
            out.append(('high', name + ' ' + vid, path))
    return out


def main():
    paths = sys.argv[1:] or ['npm-audit-root.json', 'npm-audit-desktop.json', 'pip-audit.json']
    bad = []
    for p in paths:
        if 'pip' in os.path.basename(p):
            bad.extend(check_pip(p))
        else:
            bad.extend(check_npm(p))
    if bad:
        for sev, name, path in bad:
            print(f'FAIL dependency {sev}: {name} ({path})')
        return 1
    print('PASS dependency vulnerability gate (no high/critical)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
