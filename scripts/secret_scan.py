#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""仓库密钥扫描门槛：阻止真实 APIKEY / token / 私钥进入源码或后续提交。

用法: python3 scripts/secret_scan.py [--all]
默认扫描 git 跟踪文件；--all 额外扫描工作区未忽略文件。
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_BYTES = 2 * 1024 * 1024
BINARY_EXT = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff2', '.ttf', '.apk', '.exe', '.zip', '.jar', '.so', '.dll', '.bin', '.mp3', '.mp4', '.wav', '.pdf', '.jks'}
# 仅允许仓库内既有、已确认无真实能力的测试占位数据
ALLOW_EXACT = {
    'sk-secret-ocr-key-123',
    'Bearer abc.def',
    'token=secret123',
}
PLACEHOLDER_RE = re.compile(r'(your[_-]?|example|placeholder|dummy|fake|test[_-]?key|redacted|changeme|xxx+|\*\*\*|<[^>]+>|\$\{|%\(|\{\{)', re.I)

RULES = [
    ('openai/anthropic-like key', re.compile(r'\bsk-[A-Za-z0-9_-]{20,}\b')),
    ('github token', re.compile(r'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b')),
    ('github fine-grained token', re.compile(r'\bgithub_pat_[A-Za-z0-9_]{20,}\b')),
    ('google api key', re.compile(r'\bAIza[0-9A-Za-z_-]{20,}\b')),
    ('aws access key', re.compile(r'\bAKIA[0-9A-Z]{16}\b')),
    ('private key block', re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----')),
    ('generic api key assignment', re.compile(r'(?:api[_-]?key|apikey|access[_-]?key|secret[_-]?key|x-api-key)\s*[:=]\s*["\']?([A-Za-z0-9._\-]{16,})', re.I)),
]


def tracked_files():
    try:
        out = subprocess.check_output(['git', '-C', ROOT, 'ls-files', '-z'])
        return [p.decode('utf-8', 'ignore') for p in out.split(b'\0') if p]
    except Exception:
        files = []
        for d, dirs, names in os.walk(ROOT):
            dirs[:] = [x for x in dirs if x not in {'.git', 'node_modules', 'build', 'dist', '__pycache__'}]
            for n in names:
                files.append(os.path.relpath(os.path.join(d, n), ROOT).replace('\\', '/'))
        return files


def scan_file(rel):
    p = os.path.join(ROOT, rel)
    if not os.path.isfile(p) or os.path.getsize(p) > MAX_BYTES:
        return []
    if os.path.splitext(rel)[1].lower() in BINARY_EXT:
        return []
    try:
        text = open(p, encoding='utf-8', errors='ignore').read()
    except Exception:
        return []
    hits = []
    for i, line in enumerate(text.splitlines(), 1):
        for name, rx in RULES:
            m = rx.search(line)
            if not m:
                continue
            val = m.group(1) if m.groups() else m.group(0)
            if val in ALLOW_EXACT or PLACEHOLDER_RE.search(val) or re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)+', val):
                continue
            if rel.startswith('tests/') and ('secret' in line.lower() or 'example' in line.lower()):
                continue
            masked = (val[:4] + '****' + val[-4:]) if len(val) > 12 else '****'
            hits.append((rel, i, name, masked))
            break
    return hits


def main():
    all_files = '--all' in sys.argv
    files = sorted(set(tracked_files()))
    if all_files:
        try:
            out = subprocess.check_output(['git', '-C', ROOT, 'ls-files', '-o', '--exclude-standard', '-z'])
            files += [p.decode('utf-8', 'ignore') for p in out.split(b'\0') if p]
        except Exception:
            pass
    hits = []
    for rel in files:
        hits.extend(scan_file(rel))
    if hits:
        for rel, line, rule, masked in hits[:80]:
            print('SECRET? %s:%d [%s] %s' % (rel, line, rule, masked))
        print('FAIL secret scan: %d potential secret(s)' % len(hits))
        return 1
    print('PASS secret scan: %d files, 0 potential secrets' % len(files))
    return 0


if __name__ == '__main__':
    sys.exit(main())
