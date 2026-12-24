#!/usr/bin/env python3
"""v3.156 干净 clone 重建产物内容等价校验。

APK 的 ZIP 条目时间戳与 v2 签名块、EXE 的 NSIS 打包时间戳与代码签名时间戳
都会让两次构建的整文件 SHA-256 不同；本工具忽略这些非确定性字节，比较实际内容：
- APK：忽略 META-INF/ 与 ZIP 元数据，对所有条目按名称排序后做内容摘要；
- EXE：比较解包目录中的 resources/app.asar 与 resources/assets 文件树摘要。
"""
import hashlib, os, sys, zipfile

def apk_digest(path):
    h = hashlib.sha256()
    with zipfile.ZipFile(path) as z:
        names = sorted(n for n in z.namelist() if not n.endswith('/') and not n.startswith('META-INF/'))
        for n in names:
            data = z.read(n)
            h.update(n.encode('utf-8')); h.update(b'\0'); h.update(len(data).to_bytes(8, 'big')); h.update(data)
        return h.hexdigest(), len(names)

def tree_digest(root):
    h = hashlib.sha256(); count = 0
    for base, _dirs, files in os.walk(root):
        for fn in sorted(files):
            p = os.path.join(base, fn); rel = os.path.relpath(p, root).replace(os.sep, '/')
            h.update(rel.encode('utf-8')); h.update(b'\0')
            with open(p, 'rb') as f:
                for chunk in iter(lambda: f.read(1 << 20), b''): h.update(chunk)
            h.update(b'\0'); count += 1
    return h.hexdigest(), count

def exe_digest(unpacked):
    asar = os.path.join(unpacked, 'resources', 'app.asar')
    assets = os.path.join(unpacked, 'resources', 'assets')
    if not os.path.isfile(asar): raise SystemExit('missing ' + asar)
    with open(asar, 'rb') as f: ah = hashlib.sha256(f.read()).hexdigest()
    th, tc = tree_digest(assets) if os.path.isdir(assets) else ('missing', 0)
    return {'appAsarSha256': ah, 'assetsTreeSha256': th, 'assetsFiles': tc}

def main():
    if len(sys.argv) >= 3 and sys.argv[1] == '--apk':
        a, na = apk_digest(sys.argv[2]); b, nb = apk_digest(sys.argv[3])
        ok = a == b and na == nb
        print(('EQUIVALENT' if ok else 'DIFFERENT') + f' apk entries={na}/{nb} normalized={a}/{b}')
        return 0 if ok else 1
    if len(sys.argv) >= 4 and sys.argv[1] == '--exe':
        a = exe_digest(sys.argv[2]); b = exe_digest(sys.argv[3])
        ok = a == b
        print(('EQUIVALENT' if ok else 'DIFFERENT') + f' exe app.asar={a["appAsarSha256"]}/{b["appAsarSha256"]} assets={a["assetsTreeSha256"]}/{b["assetsTreeSha256"]} files={a["assetsFiles"]}/{b["assetsFiles"]}')
        return 0 if ok else 1
    print('usage: artifact_equiv.py --apk fresh staged | --exe unpacked-a unpacked-b')
    return 2

if __name__ == '__main__':
    sys.exit(main())
