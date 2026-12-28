#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v3.176 确定性 APK 打包器：保留 aapt2 原始 ZIP 条目，追加 dex / native lib 并使用 Zopfli 最强 Deflate 压缩。

- 已有条目（aapt2 生成的 resources/assets）保留未压缩内容/存储方式/时间戳与属性，路径统一为正斜杠；
  Deflate 条目重新用 Zopfli 压缩以进一步缩小体积，Stored 条目（字体/PNG/resources.arsc）保持未压缩。
- v3.176：assets 下的文本资源（html/js/css/json/txt/svg）改用 Brotli quality=11 预压缩并直接 stored 存储，
  由 LocalServer 检测 assets/__brotli__ 标记后返回 Content-Encoding: br；缺失 brotli 模块时自动跳过。
- 追加条目使用固定 1980-01-01 00:00:00 时间戳，Zopfli（默认 3 次迭代）压缩；无 zopfli 时自动退回 zlib level 9。
- 输出字节级确定性：相同输入在相同依赖版本下生成完全相同的 APK。
"""
import argparse
import binascii
import os
import struct
import sys
import zlib
import zipfile

DOS_DATE_1980 = ((1980 - 1980) << 9) | (1 << 5) | 1
DOS_TIME_0000 = 0
BROTLI_MARKER = 'assets/__brotli__'
BROTLI_EXTS = ('.html', '.js', '.css', '.json', '.txt', '.svg')
ZIP_LOCAL = 0x04034B50
ZIP_CENTRAL = 0x02014B50
ZIP_EOCD = 0x06054B50


def raw_deflate(data):
    """返回原始 Deflate 流；优先 Zopfli，不可用时退回 zlib level 9。"""
    try:
        import zopfli.zlib  # type: ignore
        iterations = int(os.environ.get('MENU_APK_ZOPFLI_ITER', '3'))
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


def compress_text_assets(entries):
    """v3.176：将文本 assets 替换为 Brotli stored 条目（只有比原 ZIP 压缩更小时才替换），并追加标记。"""
    changed = 0
    for e in entries:
        if not is_brotli_asset(e['name']):
            continue
        raw = e['data']
        if e['method'] == 8:
            try:
                raw = zlib.decompress(e['data'], -15)
            except Exception:
                continue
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

def make_added_entry(name, src):
    with open(src, 'rb') as f:
        data = f.read()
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