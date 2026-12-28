#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.147 版本升级脚本：一条命令把仓库里的版本号从当前值同步到新值。

用法：
  python scripts/bump_version.py 3.147 164            # 执行升级
  python scripts/bump_version.py 3.147 164 --dry-run  # 只预览将改动的文件，不写盘

处理范围（单一事实来源 = android/app/AndroidManifest.xml 与 desktop/package.json）：
  - android/app/AndroidManifest.xml：versionName / versionCode
  - desktop/package.json、desktop/package-lock.json："version": "X.Y.0"
  - desktop/main.js：const APP_VERSION
  - android/app/assets/js/*.js：const VERSION / const APP_VERSION_FALLBACK / window.APP_VERSION 兜底值
  - android/app/assets/index.html 与 js 中的 ?v= / &v= 缓存串
  - scripts/ci_check.py 里的兜底版本字面量
  - tests/ 中残留的旧版本字面量（新测试请改用 tests/_version.mjs 从 manifest/package.json 读取，不要再硬编码）
  - 最后调用 scripts/sync_version.py 同步 README 版本区

不处理（需要人工撰写）：CHANGELOG.md 的 vX.Y 发布段、app-core.js 中 APP_CHANGELOG 的新版本条目。
注意：sync_version.py 要求 APP_CHANGELOG 首条版本已等于新版本，所以先写好 APP_CHANGELOG 再跑本脚本。
"""
import io
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = 'android/app/AndroidManifest.xml'
INDEX = 'android/app/assets/index.html'
JS_DIR = 'android/app/assets/js'


def read(rel):
    with io.open(os.path.join(ROOT, rel), encoding='utf-8', newline='') as f:
        return f.read()


def write(rel, text):
    with io.open(os.path.join(ROOT, rel), 'w', encoding='utf-8', newline='') as f:
        f.write(text)


def sub_count(pattern, repl, text):
    return re.subn(pattern, repl, text)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry-run' in sys.argv
    if len(args) != 2:
        print(__doc__)
        return 2
    new_ver, new_code = args[0].strip(), args[1].strip()
    if not re.match(r'^\d+\.\d+$', new_ver):
        print('版本号格式应为 X.Y，例如 3.147'); return 2
    if not new_code.isdigit():
        print('versionCode 必须是正整数'); return 2

    man = read(MANIFEST)
    old_ver = re.search(r'android:versionName="([^"]+)"', man).group(1)
    old_code = re.search(r'android:versionCode="(\d+)"', man).group(1)
    if new_ver == old_ver and new_code == old_code:
        print('已是目标版本，无需修改'); return 0
    if int(new_code) <= int(old_code):
        print('versionCode 必须大于当前值 %s' % old_code); return 2
    if new_ver == old_ver:
        print('versionName 未变化，仅升级 versionCode'); return 2

    desktop_old, desktop_new = old_ver + '.0', new_ver + '.0'
    plan = []   # [(rel, new_text, note)]

    # 1) AndroidManifest
    m2, n1 = sub_count(r'android:versionName="[^"]+"', 'android:versionName="%s"' % new_ver, man)
    m2, n2 = sub_count(r'android:versionCode="\d+"', 'android:versionCode="%s"' % new_code, m2)
    plan.append((MANIFEST, m2, 'versionName %s -> %s, versionCode %s -> %s' % (old_ver, new_ver, old_code, new_code)))

    # 2) desktop/package.json + package-lock.json
    for rel in ('desktop/package.json', 'desktop/package-lock.json'):
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p):
            continue
        text = read(rel)
        t2, n = sub_count(r'"version":\s*"%s"' % re.escape(desktop_old), '"version": "%s"' % desktop_new, text)
        if n:
            plan.append((rel, t2, '"version" %s -> %s x%d' % (desktop_old, desktop_new, n)))

    # 3) desktop/main.js
    rel = 'desktop/main.js'
    if os.path.exists(os.path.join(ROOT, rel)):
        text = read(rel)
        t2, n = sub_count(r"(const APP_VERSION\s*=\s*')[^']+(')", lambda m: m.group(1) + new_ver + m.group(2), text)
        t2, n2 = sub_count(r"(const VERSION_CODE\s*=\s*')[^']+(')", lambda m: m.group(1) + new_code + m.group(2), t2)
        if n + n2:
            plan.append((rel, t2, 'APP_VERSION/VERSION_CODE -> %s/%s' % (new_ver, new_code)))

    # 3b) NativeStorageBrowser.java APP_VERSION（feat-v3165 版本一致性断言）
    rel = 'android/app/src/com/dsh/menu/NativeStorageBrowser.java'
    if os.path.exists(os.path.join(ROOT, rel)):
        text = read(rel)
        t2, n = sub_count(r'(static final String APP_VERSION\s*=\s*")[^"]+(")', lambda m: m.group(1) + new_ver + m.group(2), text)
        if n:
            plan.append((rel, t2, 'NativeStorageBrowser APP_VERSION -> %s' % new_ver))

    # 4) android/app/assets/js/*.js
    js_files = sorted(f for f in os.listdir(os.path.join(ROOT, JS_DIR)) if f.endswith('.js'))
    for f in js_files + ['../' + os.path.basename(INDEX)]:
        rel = os.path.normpath(os.path.join(JS_DIR, f)).replace('\\', '/')
        if not os.path.exists(os.path.join(ROOT, rel)):
            continue
        text = read(rel)
        t2, n = sub_count(r"(const VERSION\s*=\s*')[^']+(')", lambda m: m.group(1) + new_ver + m.group(2), text)
        t2, n3 = sub_count(r"(const APP_VERSION_FALLBACK\s*=\s*')[^']+(')", lambda m: m.group(1) + new_ver + m.group(2), t2)
        t2, n4 = sub_count(r"(window\.APP_VERSION\s*\|\|\s*')[^']+(')", lambda m: m.group(1) + new_ver + m.group(2), t2)
        t2, n5 = sub_count(r"([?&]v=)\d+\.\d+", lambda m: m.group(1) + new_ver, t2)
        total = n + n3 + n4 + n5
        if total:
            plan.append((rel, t2, 'VERSION/APP_VERSION_FALLBACK/?v= 更新 %d 处' % total))

    # 5) scripts/ci_check.py 兜底版本
    rel = 'scripts/ci_check.py'
    text = read(rel)
    t2, n = sub_count(r"(mver\.group\(1\) if mver else ')[^']+(')", lambda m: m.group(1) + new_ver + m.group(2), text)
    t2, n2 = sub_count(r"Electron portable x64, v\d+\.\d+\.\d+", 'Electron portable x64, v%s' % desktop_new, t2)
    if n + n2:
        plan.append((rel, t2, '兜底版本 -> %s' % new_ver))

    # 6) tests 里残留的旧版本字面量（新断言应读 tests/_version.mjs）
    for base in ('tests', os.path.join('tests', 'sim-device')):
        d = os.path.join(ROOT, base)
        if not os.path.isdir(d):
            continue
        for f in sorted(os.listdir(d)):
            if not f.endswith('.mjs'):
                continue
            rel = os.path.normpath(os.path.join(base, f)).replace('\\', '/')
            text = read(rel)
            t2, n = sub_count(r'(?<![\d.])%s(?!\d)' % re.escape(old_ver), new_ver, text)
            esc_old, esc_new = old_ver.replace('.', '\\.'), new_ver.replace('.', '\\.')
            n_esc = t2.count(esc_old)
            if n_esc:
                t2 = t2.replace(esc_old, esc_new)
            if n + n_esc:
                plan.append((rel, t2, '残留旧版本字面量 -> %s x%d' % (new_ver, n + n_esc)))

    # 7) 其他文档：docs/*.md 里出现旧版本的“当前版本”提示（保守处理：只提示不改）
    changed = [p for p in plan if p[1] is not None]
    print('版本升级：%s (%s) -> %s (%s)%s' % (old_ver, old_code, new_ver, new_code, ' [dry-run]' if dry else ''))
    for rel, _text, note in changed:
        print('  %-52s %s' % (rel, note))
    if dry:
        print('dry-run：未写入任何文件')
        return 0
    for rel, text, _note in changed:
        write(rel, text)
    # README 版本区同步（依赖 APP_CHANGELOG 首条已是新版本）
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'sync_version.py')], cwd=ROOT)
    if r.returncode != 0:
        print('同步 README 失败：请先把 app-core.js 的 APP_CHANGELOG 首条改为 version:%r，再重跑 python scripts/sync_version.py' % new_ver)
        return r.returncode
    print('完成。请检查：CHANGELOG.md 是否有 ## v%s 段、APP_CHANGELOG 摘要是否已写、docs 中的版本说明是否需更新。' % new_ver)
    print('建议随后运行：python scripts/ci_check.py；node tests/run-headless-tests.mjs')
    return 0


if __name__ == '__main__':
    sys.exit(main())