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
            # pip-audit 无 severity 字段时，按存在可修复漏洞视为阻断（阈值保守）
            out.append(('high', name + ' ' + str(v.get('id', '')), path))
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
