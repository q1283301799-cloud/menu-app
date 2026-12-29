#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.176 确定性 APK 打包器：保留 aapt2 原始 ZIP 条目，追加 dex / native lib 并使用 Zopfli 最强 Deflate 压缩。

- 已有条目（aapt2 生成的 resources/assets）保留未压缩内容/存储方式/时间戳与属性，路径统一为正斜杠；
  Deflate 条目重新用 Zopfli 压缩以进一步缩小体积，Stored 条目（字体/PNG/resources.arsc）保持未压缩。
- v3.176：assets 下的文本资源（html/js/css/json/txt/svg）改用 Brotli quality=11 预压缩并直接 stored 存储，
  由 LocalServer 检测 assets/__brotli__ 标记后返回 Content-Encoding: br；缺失 brotli 模块时自动跳过。
- v3.178：压缩前把 JS/CSS/HTML 注释替换为等长空白（保留换行与列号，含版权/许可证字样的注释保留），
  JS 通过 scripts/strip_js_comments.mjs + acorn 解析器精确识别注释；Node/acorn 缺失时自动跳过、不影响构建。
- 追加条目使用固定 1980-01-01 00:00:00 时间戳，Zopfli（v3.178 默认 8 次迭代，可用 MENU_APK_ZOPFLI_ITER 覆盖）压缩；无 zopfli 时自动退回 zlib level 9。
- 输出字节级确定性：相同输入在相同依赖版本下生成完全相同的 APK。
"""
import argparse
import binascii
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import zlib
import zipfile

DOS_DATE_1980 = ((1980 - 1980) << 9) | (1 << 5) | 1
DOS_TIME_0000 = 0
BROTLI_MARKER = 'assets/__brotli__'
BROTLI_EXTS = ('.html', '.js', '.css', '.json', '.txt', '.svg')
COMMENT_KEEP_RE = re.compile(r'copyright|license|licence|spdx|@license|\(c\)|mit license|apache license', re.I)
ZIP_LOCAL = 0x04034B50
ZIP_CENTRAL = 0x02014B50
ZIP_EOCD = 0x06054B50


def raw_deflate(data):
    """返回原始 Deflate 流；优先 Zopfli，不可用时退回 zlib level 9。"""
    try:
        import zopfli.zlib  # type: ignore
        iterations = int(os.environ.get('MENU_APK_ZOPFLI_ITER', '8'))
        wrapped = zopfli.zlib.compress(data, numiterations=max(1, iterations))
        raw = wrapped[2:-4]
        if zlib.decompress(raw, -15) != data:
            raise ValueError('zopfli roundtrip mismatch')
        return raw
    except Exception:
        co = zlib.compressobj(9, zlib.DEFLATED, -15)
        return co.compress(data) + co.flush()


def read_existing_entries(path):
    """读取 ZIP 条目并逐项复制原始压缩流，避免改动 aapt2 产物。"""
    entries = []
    with open(path, 'rb') as f, zipfile.ZipFile(path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            f.seek(info.header_offset)
            hdr = f.read(30)
            if len(hdr) != 30:
                raise SystemExit('invalid local header: ' + info.filename)
            (sig, _ver, flag, method, mtime, mdate, crc, csize, usize,
             fnlen, extralen) = struct.unpack('<IHHHHHIIIHH', hdr)
            if sig != ZIP_LOCAL or flag & 0x08:
                raise SystemExit('unsupported data-descriptor zip entry: ' + info.filename)
            raw_name = f.read(fnlen)
            local_extra = f.read(extralen)
            if method == 0:
                data = f.read(csize)
                if len(data) != csize:
                    raise SystemExit('truncated zip entry: ' + info.filename)
                if len(data) != usize or (binascii.crc32(data) & 0xFFFFFFFF) != crc:
                    raise SystemExit('stored entry integrity mismatch: ' + info.filename)
            elif method == 8:
                data = z.read(info)
                raw = raw_deflate(data)
                if len(raw) < csize:
                    csize = len(raw)
                    crc = binascii.crc32(data) & 0xFFFFFFFF
                    usize = len(data)
                    data = raw
                    method = 8
                else:
                    # 保留原始 Deflate 流，避免压缩结果反而变大
                    f.seek(info.header_offset + 30 + fnlen + extralen)
                    data = f.read(csize)
            else:
                raise SystemExit('unsupported zip method %d: %s' % (method, info.filename))
            name = info.filename.replace('\\', '/')
            if flag & 0x800:
                name_bytes = name.encode('utf-8')
            else:
                try:
                    name_bytes = name.encode('ascii')
                except UnicodeEncodeError:
                    name_bytes = raw_name
                    name = raw_name.decode('cp437').replace('\\', '/')
            entries.append({
                'name': name,
                'name_bytes': name_bytes,
                'flag': flag,
                'method': method,
                'mtime': mtime,
                'mdate': mdate,
                'crc': crc,
                'csize': csize,
                'usize': usize,
                'local_extra': local_extra,
                'central_extra': info.extra or b'',
                'comment': info.comment or b'',
                'internal_attr': info.internal_attr,
                'external_attr': info.external_attr,
                'create_version': info.create_version,
                'create_system': info.create_system,
                'extract_version': info.extract_version or 20,
                'data': data,
            })
    return entries



def is_brotli_asset(name):
    low = name.replace('\\', '/').lower()
    return low.startswith('assets/') and low.endswith(BROTLI_EXTS) and not low.endswith('/__brotli__')


def brotli_compress(data):
    """返回 Brotli 压缩字节；环境缺少 brotli 或压缩失败时返回 None（保持原条目）。"""
    try:
        import brotli  # type: ignore
    except Exception:
        return None
    try:
        out = brotli.compress(data, mode=brotli.MODE_TEXT, quality=11, lgwin=22)
    except TypeError:
        try:
            out = brotli.compress(data, quality=11)
        except Exception:
            return None
    except Exception:
        return None
    return out if out and len(out) < len(data) else None


def strip_comments_keep_layout(text, kind):
    """v3.178：CSS/HTML 注释替换为等长空白，保留换行/列号与许可证注释。"""
    if kind == 'css':
        pat = re.compile(r'/\*[\s\S]*?\*/')
    elif kind == 'html':
        pat = re.compile(r'<!--[\s\S]*?-->')
    else:
        return text
    def repl(m):
        seg = m.group(0)
        if COMMENT_KEEP_RE.search(seg):
            return seg
        return re.sub(r'[^\r\n]', ' ', seg)
    return pat.sub(repl, text)


def strip_js_comments_from_entries(entries, raws):
    """v3.178：用 acorn 批量解析 JS 注释并替换为等长空白。

    raws: dict[index] -> 解压后的原始 bytes。仅在 Node + acorn 可用时生效；
    任何异常/缺依赖都会原样保留文件，保证构建可用。可用 MENU_APK_STRIP_COMMENTS=0 关闭。
    """
    if os.environ.get('MENU_APK_STRIP_COMMENTS', '1') == '0':
        return
    helper = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'strip_js_comments.mjs')
    node_bin = shutil.which('node')
    if not node_bin or not os.path.exists(helper):
        return
    items = []
    by_name = {}
    for idx, e in enumerate(entries):
        if idx not in raws or not is_brotli_asset(e['name']):
            continue
        low = e['name'].lower()
        if not low.endswith('.js'):
            continue
        try:
            text = raws[idx].decode('utf-8')
        except Exception:
            continue
        items.append({'name': e['name'], 'text': text})
        by_name[e['name']] = idx
    if not items:
        return
    try:
        proc = subprocess.run(
            [node_bin, helper],
            input=json.dumps(items, ensure_ascii=False).encode('utf-8'),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180, check=False)
        if proc.returncode != 0:
            return
        out = json.loads(proc.stdout.decode('utf-8'))
    except Exception:
        return
    if not isinstance(out, dict):
        return
    for name, idx in by_name.items():
        text = out.get(name)
        if isinstance(text, str):
            try:
                raws[idx] = text.encode('utf-8')
            except Exception:
                pass


def compress_text_assets(entries):
    """v3.176：将文本 assets 替换为 Brotli stored 条目（只有比原 ZIP 压缩更小时才替换），并追加标记。

    v3.178：在 Brotli 前先做等长空白注释剥离（JS 使用 acorn，CSS/HTML 使用正则），不改变运行时语义与行列号。
    """
    changed = 0
    raws = {}
    for idx, e in enumerate(entries):
        if not is_brotli_asset(e['name']):
            continue
        raw = e['data']
        if e['method'] == 8:
            try:
                raw = zlib.decompress(e['data'], -15)
            except Exception:
                continue
        raws[idx] = raw
    strip_js_comments_from_entries(entries, raws)
    for idx, raw in list(raws.items()):
        e = entries[idx]
        low = e['name'].lower()
        if low.endswith(('.css', '.html')):
            try:
                text = raw.decode('utf-8')
                kind = 'css' if low.endswith('.css') else 'html'
                raws[idx] = strip_comments_keep_layout(text, kind).encode('utf-8')
            except Exception:
                pass
    for idx, e in enumerate(entries):
        if idx not in raws:
            continue
        raw = raws[idx]
        br = brotli_compress(raw)
        if br is None or len(br) >= e['csize']:
            continue
        e['data'] = br
        e['method'] = 0
        e['csize'] = len(br)
        e['usize'] = len(br)
        e['crc'] = binascii.crc32(br) & 0xFFFFFFFF
        changed += 1
    if changed:
        entries = [e for e in entries if e['name'] != BROTLI_MARKER]
        data = b'1'
        entries.append({
            'name': BROTLI_MARKER,
            'name_bytes': BROTLI_MARKER.encode('ascii'),
            'flag': 0,
            'method': 0,
            'mtime': DOS_TIME_0000,
            'mdate': DOS_DATE_1980,
            'crc': binascii.crc32(data) & 0xFFFFFFFF,
            'csize': len(data),
            'usize': len(data),
            'local_extra': b'',
            'central_extra': b'',
            'comment': b'',
            'internal_attr': 0,
            'external_attr': 0o644 << 16,
            'create_version': 20,
            'create_system': 0,
            'extract_version': 20,
            'data': data,
        })
    return entries, changed

def strip_elf_symbols(data):
    """v3.177：去掉共享库非加载段中的 .symtab/.strtab/.comment，保留 PT_LOAD、动态符号表与全部节内容语义。

    Android 动态链接器只读取程序头（PT_LOAD/PT_DYNAMIC 等），不依赖 .symtab/.strtab；
    .comment 是编译器版本字符串。删除这三段可让 arm64/armv7 libtorrent4j.so 各缩小数十 KB。
    仅在 ELF 结构符合预期（待删段为非 ALLOC 且不在任何程序头文件范围内）时改写，否则原样返回。
    """
    try:
        if len(data) < 64 or data[:4] != b'\x7fELF' or data[4] not in (1, 2):
            return data
        d = bytearray(data)
        cls = d[4]
        if cls == 2:
            if len(d) < 64 or d[5] != 1:
                return data
            e_shoff, = struct.unpack_from('<Q', d, 0x28)
            e_shentsize, = struct.unpack_from('<H', d, 0x3a)
            e_shnum, = struct.unpack_from('<H', d, 0x3c)
            e_shstrndx, = struct.unpack_from('<H', d, 0x3e)
            shfmt, eh_off, eh_fmt = '<IIQQQQIIQQ', 0x28, '<Q'
            ph_off, = struct.unpack_from('<Q', d, 0x20)
            ph_entsize, ph_num = struct.unpack_from('<HH', d, 0x36)
            phfmt, ph_off_i, ph_filesz_i = '<IIQQQQQQ', 2, 5
        else:
            if len(d) < 52 or d[5] != 1:
                return data
            e_shoff, = struct.unpack_from('<I', d, 0x20)
            e_shentsize, = struct.unpack_from('<H', d, 0x2e)
            e_shnum, = struct.unpack_from('<H', d, 0x30)
            e_shstrndx, = struct.unpack_from('<H', d, 0x32)
            shfmt, eh_off, eh_fmt = '<IIIIIIIIII', 0x20, '<I'
            ph_off, = struct.unpack_from('<I', d, 0x1c)
            ph_entsize, ph_num = struct.unpack_from('<HH', d, 0x2a)
            phfmt, ph_off_i, ph_filesz_i = '<IIIIIIII', 1, 4
        if not e_shoff or e_shnum < 1 or e_shstrndx >= e_shnum or e_shoff + e_shnum * e_shentsize > len(d):
            return data
        shs = [list(struct.unpack_from(shfmt, d, e_shoff + i * e_shentsize)) for i in range(e_shnum)]
        st = shs[e_shstrndx]
        if st[4] + st[5] > len(d):
            return data
        sd = bytes(d[st[4]:st[4] + st[5]])
        def sec_name(off):
            end = sd.find(b'\x00', off)
            return sd[off:end].decode('latin1') if end >= 0 else ''
        names = [sec_name(x[0]) for x in shs]
        rem = {i for i, n in enumerate(names)
               if n in ('.symtab', '.strtab', '.comment') and (shs[i][2] & 2) == 0 and shs[i][5] > 0}
        if not rem:
            return data
        ranges = sorted((shs[i][4], shs[i][4] + shs[i][5], i) for i in rem)
        for a, b, _ in ranges:
            if a < 64 or b > e_shoff:
                return data
        for i in range(len(ranges) - 1):
            if ranges[i][1] > ranges[i + 1][0]:
                return data
        # 若被删段落在任意程序头覆盖的文件范围内（即使非 ALLOC），保守放弃改写。
        if ph_off and ph_num and ph_entsize:
            for j in range(ph_num):
                poff = ph_off + j * ph_entsize
                if poff + 8 > len(d):
                    return data
                try:
                    ph = struct.unpack_from(phfmt, d, poff)
                except Exception:
                    return data
                p_off, p_filesz = ph[ph_off_i], ph[ph_filesz_i]
                if p_filesz > 0 and any(not (b <= p_off or a >= p_off + p_filesz) for a, b, _ in ranges):
                    return data
        out = bytearray()
        pos = 0
        for a, b, _ in ranges:
            out += d[pos:a]
            pos = b
        out += d[pos:e_shoff]
        def new_off(off):
            delta = 0
            for a, b, _ in ranges:
                if off >= b:
                    delta += b - a
                elif off >= a:
                    raise ValueError('offset in removed range')
            return off - delta
        align = 8 if cls == 2 else 4
        while len(out) % align:
            out.append(0)
        new_shoff = len(out)
        for i, sh in enumerate(shs):
            if i in rem:
                sh[:] = [0] * len(sh)
                continue
            if sh[1] != 8 and sh[5] > 0 and sh[4] < e_shoff:
                sh[4] = new_off(sh[4])
        for sh in shs:
            out += struct.pack(shfmt, *sh)
        struct.pack_into(eh_fmt, out, eh_off, new_shoff)
        if len(out) >= len(data):
            return data
        return bytes(out)
    except Exception:
        return data


def make_added_entry(name, src):
    with open(src, 'rb') as f:
        data = f.read()
    if name.endswith('.so'):
        data = strip_elf_symbols(data)
    crc = binascii.crc32(data) & 0xFFFFFFFF
    raw = raw_deflate(data)
    return {
        'name': name,
        'name_bytes': name.encode('ascii'),
        'flag': 0,
        'method': 8,
        'mtime': DOS_TIME_0000,
        'mdate': DOS_DATE_1980,
        'crc': crc,
        'csize': len(raw),
        'usize': len(data),
        'local_extra': b'',
        'central_extra': b'',
        'comment': b'',
        'internal_attr': 0,
        'external_attr': 0o644 << 16,
        'create_version': 20,
        'create_system': 0,
        'extract_version': 20,
        'data': raw,
    }


def write_zip(entries, out_path):
    central = []
    offset = 0
    with open(out_path, 'wb') as out:
        for e in entries:
            fnlen = len(e['name_bytes'])
            lh = struct.pack(
                '<IHHHHHIIIHH', ZIP_LOCAL, 20, e['flag'], e['method'],
                e['mtime'], e['mdate'], e['crc'], e['csize'], e['usize'],
                fnlen, len(e['local_extra']))
            out.write(lh)
            out.write(e['name_bytes'])
            out.write(e['local_extra'])
            out.write(e['data'])
            central.append((e, offset))
            offset += len(lh) + fnlen + len(e['local_extra']) + len(e['data'])
        cd_start = offset
        for e, local_offset in central:
            fnlen = len(e['name_bytes'])
            ch = struct.pack(
                '<IHHHHHHIIIHHHHHII', ZIP_CENTRAL,
                (e['create_system'] << 8) | e['create_version'],
                e['extract_version'], e['flag'], e['method'], e['mtime'], e['mdate'],
                e['crc'], e['csize'], e['usize'], fnlen, len(e['central_extra']),
                len(e['comment']), 0, e['internal_attr'], e['external_attr'], local_offset)
            out.write(ch)
            out.write(e['name_bytes'])
            out.write(e['central_extra'])
            out.write(e['comment'])
        cd_size = offset - cd_start
        eocd = struct.pack('<IHHHHIIH', ZIP_EOCD, 0, 0, len(entries), len(entries),
                           cd_size, cd_start, 0)
        out.write(eocd)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('base')
    ap.add_argument('out')
    ap.add_argument('--dex', required=True)
    ap.add_argument('--arm64', required=True)
    ap.add_argument('--armv7', required=True)
    args = ap.parse_args()

    entries = read_existing_entries(args.base)
    entries, brotli_count = compress_text_assets(entries)
    additions = [
        ('classes.dex', args.dex),
        ('lib/arm64-v8a/libtorrent4j.so', args.arm64),
        ('lib/armeabi-v7a/libtorrent4j.so', args.armv7),
    ]
    add_names = {name for name, _ in additions}
    entries = [e for e in entries if e['name'] not in add_names]
    for name, src in additions:
        entries.append(make_added_entry(name, src))
    write_zip(entries, args.out)
    print('packed %s entries=%d brotli_assets=%d bytes=%d' % (args.out, len(entries), brotli_count, os.path.getsize(args.out)))


if __name__ == '__main__':
    main()