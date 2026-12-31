#!/usr/bin/env python3
"""跨平台源码自检（GitHub Actions 与本地 Linux/macOS 均可运行）。

覆盖：JS 语法（含 index.html 内联脚本）、Java 语法解析、版本号一致性、资源体积红线。
不依赖 PowerShell，也不依赖 Android SDK。
"""
import glob
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'android', 'app', 'assets')
errors = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ((' | ' + str(detail)) if detail else ''))
    if not ok:
        errors.append(name)


def node_check(source, suffix='.js'):
    node = shutil.which('node')
    if not node:
        return None
    with tempfile.NamedTemporaryFile('w', suffix=suffix, delete=False, encoding='utf-8') as f:
        f.write(source)
        path = f.name
    try:
        r = subprocess.run([node, '--check', path], capture_output=True, text=True)
        return r.returncode == 0, r.stderr.strip()
    finally:
        os.unlink(path)


def check_js():
    index = open(os.path.join(ASSETS, 'index.html'), encoding='utf-8').read()
    scripts = re.findall(r'<script>(.*?)</script>', index, re.S)
    if shutil.which('node') is None:
        check('JS syntax (node)', True, 'node not found, skipped')
        return
    bad = []
    for i, s in enumerate(scripts):
        res = node_check(s)
        if res and not res[0]:
            bad.append(f'inline#{i}: {res[1].splitlines()[-1] if res[1] else "error"}')
    module_files = sorted(glob.glob(os.path.join(ASSETS, 'js', '*.js')))
    for p in module_files:
        name = os.path.basename(p)
        res = node_check(open(p, encoding='utf-8').read())
        if res and not res[0]:
            bad.append(f'{name}: {res[1].splitlines()[-1] if res[1] else "error"}')
    for rel in ('desktop/main.js', 'desktop/preload.js'):
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p):
            bad.append(rel + ' missing')
            continue
        res = node_check(open(p, encoding='utf-8').read())
        if res and not res[0]:
            bad.append(f'{rel}: {res[1].splitlines()[-1] if res[1] else "error"}')
    check('JS syntax', not bad, f'{len(scripts)} inline + {len(module_files)} modules + 2 desktop' + (' | ' + '; '.join(bad) if bad else ''))


def _find_jdk_tool(name):
    """v3.151：优先 PATH / JAVA_HOME，其次本地构建 JDK（Windows 开发机）。返回 exe 路径。"""
    exe = name + ('.exe' if os.name == 'nt' else '')
    found = shutil.which(name)
    if found:
        return found
    jh = os.environ.get('JAVA_HOME')
    if jh:
        p = os.path.join(jh, 'bin', exe)
        if os.path.exists(p):
            return p
    for cand in (r'D:\菜单\android-build\tools\jdk_tmp\jdk-17.0.2\bin',):
        p = os.path.join(cand, exe)
        if os.path.exists(p):
            return p
    return ''


def _javac_parse_check(files):
    javac = _find_jdk_tool('javac')
    java = _find_jdk_tool('java')
    if not javac or not java:
        return None, 'javalang 未安装且找不到 JDK javac/java；请 pip install -r requirements-dev.txt 或设置 JAVA_HOME'
    helper = os.path.join(ROOT, 'scripts', 'JavaSyntaxCheck.java')
    out = tempfile.mkdtemp(prefix='menu-java-check-')
    r = subprocess.run([javac, '-encoding', 'UTF-8', '-d', out, helper], capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0:
        return False, 'JavaSyntaxCheck compile failed: ' + (r.stderr or r.stdout).strip()[-300:]
    r = subprocess.run([java, '-cp', out, 'JavaSyntaxCheck'] + files, capture_output=True, text=True, encoding='utf-8', errors='replace')
    shutil.rmtree(out, ignore_errors=True)
    if r.returncode != 0:
        return False, (r.stderr or r.stdout).strip().replace('\n', ' | ')[-500:]
    return True, f'{len(files)} files (javac parse fallback)'


def check_java():
    files = sorted(glob.glob(os.path.join(ROOT, 'android', 'app', 'src', '**', '*.java'), recursive=True))
    try:
        import javalang
    except Exception:
        res, detail = _javac_parse_check(files)
        check('Java syntax', res is True, detail)
        return
    bad = []
    for p in files:
        try:
            javalang.parse.parse(open(p, encoding='utf-8').read())
        except Exception as e:
            bad.append(f'{os.path.basename(p)}: {e}')
    check('Java syntax', not bad, f'{len(files)} files' + (' | ' + '; '.join(bad) if bad else ''))


def check_versions():
    man = open(os.path.join(ROOT, 'android', 'app', 'AndroidManifest.xml'), encoding='utf-8').read()
    idx = open(os.path.join(ASSETS, 'index.html'), encoding='utf-8').read()
    src_all = idx
    for js_path in sorted(glob.glob(os.path.join(ASSETS, 'js', '*.js'))):
        src_all += '\n' + open(js_path, encoding='utf-8').read()
    bld = open(os.path.join(ROOT, 'android', 'build.ps1'), encoding='utf-8-sig').read()
    chg = open(os.path.join(ROOT, 'CHANGELOG.md'), encoding='utf-8-sig').read()
    m_ver = re.search(r'android:versionName="([^"]+)"', man)
    m_code = re.search(r'android:versionCode="([^"]+)"', man)
    ver = m_ver.group(1) if m_ver else ''
    code = m_code.group(1) if m_code else ''
    problems = []
    if not ver or not code:
        problems.append('manifest version unreadable')
    if f'--version-name {ver}' not in bld and '--version-name $ver' not in bld:
        problems.append('build.ps1 version-name != ' + ver)
    if f'--version-code {code}' not in bld and '--version-code $verCode' not in bld:
        problems.append('build.ps1 version-code != ' + code)
    if f"const APP_VERSION_FALLBACK = '{ver}'" not in src_all:
        problems.append('APP_VERSION_FALLBACK != ' + ver)
    if f"version:'{ver}'" not in src_all:
        problems.append('APP_CHANGELOG missing ' + ver)
    for script_name in ('platform-bridge.js', 'native-task.js', 'cloud-adapters.js', 'media-service.js', 'diary-module.js', 'wall-module.js', 'menu-modules.js', 'menu-v3114.js', 'api-center.js', 'kitchen-v4.js', 'focus-v4.js'):
        if f'{script_name}?v={ver}' not in idx:
            problems.append(f'{script_name} cache-buster != {ver}')
    for lazy_name in ('ocr-import.js', 'potato-game.js'):
        if f'{lazy_name}?v=' in idx:
            problems.append(f'{lazy_name} 应保持懒加载，不应静态加载')
        if lazy_name not in src_all:
            problems.append(f'app-core 缺少懒加载模块路径 {lazy_name}')
    p_pos = idx.find('platform-bridge.js?v=')
    m_pos = idx.find('media-service.js?v=')
    d_pos = idx.find('diary-module.js?v=')
    w_pos = idx.find('wall-module.js?v=')
    mm_pos = idx.find('menu-modules.js?v=')
    if not (0 <= p_pos < m_pos < d_pos < w_pos < mm_pos):
        problems.append('script order must be platform-bridge -> media-service -> diary-module -> wall-module -> menu-modules')
    if not re.search(r'(?m)^##\s*v' + re.escape(ver) + r'\b', chg):
        problems.append('CHANGELOG.md missing v' + ver)
    main_js_path = os.path.join(ROOT, 'desktop', 'main.js')
    if os.path.exists(main_js_path):
        main_js = open(main_js_path, encoding='utf-8').read()
        if f"const APP_VERSION = '{ver}'" not in main_js:
            problems.append('desktop main.js APP_VERSION != ' + ver)
        if f"const VERSION_CODE = '{code}'" not in main_js:
            problems.append('desktop main.js VERSION_CODE != ' + code)
    check('version consistency', not problems, f'{ver} ({code})' + (' | ' + '; '.join(problems) if problems else ''))


def check_assets():
    fonts = [p for p in glob.glob(os.path.join(ASSETS, 'fonts', '*'))
             if os.path.splitext(p)[1].lower() in ('.woff2', '.ttf', '.otf')]
    heavy = [p for p in glob.glob(os.path.join(ASSETS, '**', '*'), recursive=True)
             if os.path.isfile(p) and os.path.getsize(p) > 2 * 1024 * 1024]
    check('bundled font count <= 2', len(fonts) <= 2, f'{len(fonts)} font files')
    check('no asset > 2MB', not heavy, ', '.join(os.path.basename(p) for p in heavy))


def check_desktop():
    import json
    base = os.path.join(ROOT, 'desktop')
    problems = []
    pkg_path = os.path.join(base, 'package.json')
    if not os.path.exists(pkg_path):
        problems.append('package.json missing')
    else:
        try:
            pkg = json.load(open(pkg_path, encoding='utf-8'))
            man = open(os.path.join(ROOT, 'android/app/AndroidManifest.xml'), encoding='utf-8').read()
            mver = re.search(r'android:versionName="([0-9.]+)"', man)
            expected = (mver.group(1) if mver else '3.182') + '.0'
            if pkg.get('version') != expected:
                problems.append(f'desktop version != {expected}')
            bld = pkg.get('build') or {}
            if bld.get('appId') != 'com.dsh.menu.desktop':
                problems.append('appId mismatch')
            files = bld.get('files') or []
            for need in ('main.js', 'shell.js', 'errors.js', 'preload.js', 'package.json'):
                if need not in files:
                    problems.append('missing build file ' + need)
            er = bld.get('extraResources') or []
            if not any(str(x.get('from', '')).replace('\\', '/').endswith('android/app/assets') for x in er):
                problems.append('extraResources missing android assets')
            win = bld.get('win') or {}
            targets = win.get('target') or []
            tgt = targets[0] if targets else {}
            if isinstance(tgt, dict) and tgt.get('target') != 'portable':
                problems.append('win target != portable')
        except Exception as e:
            problems.append('package.json: ' + str(e))
    for rel in ('main.js', 'preload.js', 'build/icon.ico'):
        if not os.path.exists(os.path.join(base, rel)):
            problems.append('missing ' + rel)
    preload = os.path.join(base, 'preload.js')
    if os.path.exists(preload) and 'isDesktop: true' not in open(preload, encoding='utf-8').read():
        problems.append('preload missing isDesktop')
    desktop_parts = []
    for dname in ('main.js', 'shell.js', 'errors.js', 'deep-link.js', 'smoke.js', 'storage-files.js', 'custom-media.js', 'ipc.js', 'backup.js', 'media.js', 'migration.js', 'download.js', 'update.js'):
        dpath = os.path.join(base, dname)
        if os.path.exists(dpath):
            desktop_parts.append(open(dpath, encoding='utf-8').read())
    main_js = '\n'.join(desktop_parts)
    preload_src = open(preload, encoding='utf-8').read() if os.path.exists(preload) else ''
    for need in ('export-migration-archive', 'pick-migration-archive', 'commit-migration-archive', 'cancel-migration-archive', 'MENU_MIGRATION_ARCHIVE'):
        if need not in main_js:
            problems.append('desktop migration missing ' + need)
    for need in ('exportMigrationArchive', 'pickMigrationArchive', 'commitMigrationArchive', 'cancelMigrationArchive'):
        if need not in preload_src:
            problems.append('preload migration missing ' + need)
    index_path = os.path.join(ASSETS, 'index.html')
    index_src = open(index_path, encoding='utf-8').read() if os.path.exists(index_path) else ''
    for js_path in sorted(glob.glob(os.path.join(ASSETS, 'js', '*.js'))):
        index_src += '\n' + open(js_path, encoding='utf-8').read()
    if 'id="migrationCard"' not in index_src or 'MENU_MIGRATION_ARCHIVE' not in index_src:
        problems.append('frontend migration UI/format missing')
    check('desktop wrapper', not problems, ', '.join(problems) if problems else f'Electron portable x64, v{expected}')


def check_test_pipeline():
    problems = []
    for rel in ('tests/run-headless-tests.mjs', 'tests/sim-device/ui-audit.mjs',
                'tests/sim-device/migration-test.mjs', 'tests/sim-device/stress-test.mjs',
                'tests/desktop-migration-native-test.mjs'):
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p):
            problems.append('missing ' + rel)
            continue
        res = node_check(open(p, encoding='utf-8').read())
        if res and not res[0]:
            problems.append(f'{rel}: {res[1].splitlines()[-1] if res[1] else "error"}')
    wf = os.path.join(ROOT, '.github', 'workflows', 'ci.yml')
    wf_src = open(wf, encoding='utf-8').read() if os.path.exists(wf) else ''
    for need in ('node tests/desktop-migration-native-test.mjs', 'node tests/run-headless-tests.mjs'):
        if need not in wf_src:
            problems.append('workflow missing: ' + need)
    check('test pipeline', not problems, 'headless runner + ui audit + CI workflow' + (' | ' + '; '.join(problems) if problems else ''))


def check_governance():
    problems = []
    audit_script = os.path.join(ROOT, 'scripts', 'code_audit.py')
    for rel in ('AI_DEVELOPMENT_RULES.md', 'docs/ARCHITECTURE.md', 'docs/API-CONTRACTS.md',
                'docs/DATABASE-SCHEMA.md', 'docs/REGRESSION-CHECKLIST.md',
                'docs/CODE_AUDIT-v3.133.md', 'scripts/code_audit.py'):
        if not os.path.exists(os.path.join(ROOT, rel)):
            problems.append('missing ' + rel)
    if os.path.exists(audit_script):
        r = subprocess.run([sys.executable, audit_script, '--check'], capture_output=True, text=True)
        if r.returncode != 0:
            tail = (r.stdout + '\n' + r.stderr).strip().splitlines()[-1] if (r.stdout or r.stderr) else 'audit failed'
            problems.append('code_audit --check: ' + tail)
    else:
        problems.append('missing scripts/code_audit.py')
    check('governance audit', not problems, ', '.join(problems) if problems else 'rules + docs + audit guard')


def check_ui_guards():
    index = open(os.path.join(ASSETS, 'index.html'), encoding='utf-8').read()
    for js_name in ('app-core.js', 'core-ui.js', 'core-runtime.js', 'core-state.js', 'appearance-apply.js'):
        core_path = os.path.join(ASSETS, 'js', js_name)
        if os.path.exists(core_path): index += '\n' + open(core_path, encoding='utf-8').read()
    css_path = os.path.join(ASSETS, 'css', 'app.css')
    if os.path.exists(css_path):
        index += '\n' + open(css_path, encoding='utf-8').read()
    problems = []
    if 'body.modal-open{overflow:hidden}' not in index:
        problems.append('modal scroll lock missing')
    if 'modalOnDismiss = ()=>resolve(false)' not in index:
        problems.append('confirmDanger backdrop resolver missing')
    if 'grid-template-columns:repeat(5,minmax(0,1fr))' not in index:
        problems.append('mobile 5-column nav grid missing')
    check('UI hardening guards', not problems, ', '.join(problems) if problems else 'modal lock/backdrop dismiss/balanced nav')


def check_android_strings():
    problems = []
    for path in sorted(glob.glob(os.path.join(ROOT, 'android', 'app', 'res', 'values*', 'strings.xml'))):
        rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
        for lineno, line in enumerate(open(path, encoding='utf-8').read().splitlines(), 1):
            m = re.search(r'<string(?:\s[^>]*)?>(.*)</string>', line)
            if not m:
                continue
            val = m.group(1)
            i = 0
            while i < len(val):
                ch = val[i]
                if ch == '\\':
                    if i + 1 >= len(val):
                        problems.append('%s:%d dangling backslash' % (rel, lineno)); break
                    nxt = val[i + 1]
                    if nxt == 'u':
                        if not re.fullmatch(r'[0-9a-fA-F]{4}', val[i + 2:i + 6] or ''):
                            problems.append('%s:%d bad unicode escape' % (rel, lineno)); break
                        i += 6; continue
                    if nxt not in "nt'\"\\@?":
                        problems.append('%s:%d bad escape \\%s' % (rel, lineno, nxt)); break
                    i += 2; continue
                if ch == "'":
                    problems.append('%s:%d unescaped apostrophe' % (rel, lineno)); break
                i += 1
    check('Android strings escaping', not problems, '; '.join(problems[:5]) if problems else 'apostrophes/backslash escapes valid')


if __name__ == '__main__':
    check_js()
    check_java()
    check_versions()
    check_assets()
    check_desktop()
    check_test_pipeline()
    check_governance()
    check_ui_guards()
    check_android_strings()
    print('CI CHECK ' + ('PASS' if not errors else 'FAIL: ' + ', '.join(errors)))
    sys.exit(0 if not errors else 1)