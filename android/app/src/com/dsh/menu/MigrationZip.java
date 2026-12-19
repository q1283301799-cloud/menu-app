package com.dsh.menu;

import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.zip.CRC32;
import java.util.zip.DataFormatException;
import java.util.zip.Inflater;

/**
 * v3.125 大容量迁移包 ZIP64 工具（纯 Java，无 Android 依赖，可在桌面 JDK 上单测）。
 *
 * 写入：全部条目使用 STORED 流式直写（不重复压缩视频等大文件），边写边算 CRC32/SHA-256；
 * 本地头先写占位 CRC 再回填，不依赖 data descriptor；单文件/总大小/偏移超过 4GB 时自动写 ZIP64 记录。
 * 读取：基于可随机访问的文件源解析中央目录（支持 ZIP64），条目按 4MB 分块流式校验/解压，
 * 大文件不会一次性读入内存，也不需要把整个迁移包先解到临时目录。
 */
public final class MigrationZip {
    public static final long LIMIT32 = 0xFFFFFFFFL;
    private static final int SIG_LOCAL = 0x04034b50;
    private static final int SIG_CENTRAL = 0x02014b50;
    private static final int SIG_EOCD = 0x06054b50;
    private static final int SIG_ZIP64_EOCD = 0x06064b50;
    private static final int SIG_ZIP64_LOCATOR = 0x07064b50;
    private static final int MAX_CENTRAL_BYTES = 128 * 1024 * 1024;
    private static final int MAX_INFLATE_COMPRESSED = 64 * 1024 * 1024;
    private static final int MAX_INFLATE_OUTPUT = 256 * 1024 * 1024;
    private static final int COPY_BUF = 4 * 1024 * 1024;

    private MigrationZip() { }

    public interface Progress { void onBytes(long n); }

    public static final class EntryInfo {
        public String name;
        public int flags;
        public int method;
        public int time;
        public int day;
        public long crc;
        public long csize;
        public long usize;
        public long localOffset;
    }

    public static final class EntryResult {
        public long size;
        public long compressed;
        public String sha256;
    }

    /* ---------------- 小端读写 ---------------- */
    private static byte[] intLE(int v) {
        return new byte[]{(byte) v, (byte) (v >>> 8), (byte) (v >>> 16), (byte) (v >>> 24)};
    }
    private static byte[] u16LE(int v) {
        return new byte[]{(byte) v, (byte) (v >>> 8)};
    }
    private static byte[] u64LE(long v) {
        byte[] b = new byte[8];
        for (int i = 0; i < 8; i++) b[i] = (byte) (v >>> (i * 8));
        return b;
    }
    private static void putU16(byte[] b, int off, int v) {
        b[off] = (byte) v; b[off + 1] = (byte) (v >>> 8);
    }
    private static void putU32(byte[] b, int off, long v) {
        b[off] = (byte) v; b[off + 1] = (byte) (v >>> 8); b[off + 2] = (byte) (v >>> 16); b[off + 3] = (byte) (v >>> 24);
    }
    private static void putU64(byte[] b, int off, long v) {
        for (int i = 0; i < 8; i++) b[off + i] = (byte) (v >>> (i * 8));
    }
    private static int getU16(byte[] b, int off) {
        return (b[off] & 0xff) | ((b[off + 1] & 0xff) << 8);
    }
    private static long getU32(byte[] b, int off) {
        return (b[off] & 0xffL) | ((b[off + 1] & 0xffL) << 8) | ((b[off + 2] & 0xffL) << 16) | ((b[off + 3] & 0xffL) << 24);
    }
    private static long getU64(byte[] b, int off) throws IOException {
        long v = 0;
        for (int i = 7; i >= 0; i--) {
            if (v > (Long.MAX_VALUE >>> 8)) throw new IOException("ZIP64 数值超出支持范围");
            v = (v << 8) | (b[off + i] & 0xffL);
        }
        if (v < 0) throw new IOException("ZIP64 数值超出支持范围");
        return v;
    }
    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) sb.append(String.format(Locale.US, "%02x", x & 0xff));
        return sb.toString();
    }
    private static int[] dosTimeDay(long millis) {
        Calendar c = Calendar.getInstance();
        if (millis > 0) c.setTimeInMillis(millis);
        int year = Math.max(1980, c.get(Calendar.YEAR));
        int time = ((c.get(Calendar.HOUR_OF_DAY) & 31) << 11) | ((c.get(Calendar.MINUTE) & 63) << 5)
                | ((c.get(Calendar.SECOND) / 2) & 31);
        int day = (((year - 1980) & 127) << 9) | (((c.get(Calendar.MONTH) + 1) & 15) << 5) | (c.get(Calendar.DAY_OF_MONTH) & 31);
        return new int[]{time, day};
    }

    /* ======================= 写入 ======================= */
    public static final class Writer implements Closeable {
        private final RandomAccessFile raf;
        private final ByteArrayOutputStream central = new ByteArrayOutputStream();
        private int entries = 0;
        private boolean finished = false;
        private boolean closed = false;
        private final long zip64Threshold;

        public Writer(File out) throws IOException {
            this(out, LIMIT32);
        }

        Writer(File out, long zip64Threshold) throws IOException {
            this.zip64Threshold = zip64Threshold;
            File parent = out.getParentFile();
            if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("无法创建迁移包目录");
            raf = new RandomAccessFile(out, "rw");
            raf.setLength(0);
        }

        public EntryResult addBytes(String name, byte[] data) throws IOException {
            return addStream(name, data.length, new java.io.ByteArrayInputStream(data));
        }

        public EntryResult addFile(String name, File file) throws IOException {
            long len = file.length();
            InputStream in = new FileInputStream(file);
            try {
                return addStream(name, len, in);
            } finally {
                try { in.close(); } catch (Exception ignored) { }
            }
        }

        public EntryResult addStream(String name, long size, InputStream in) throws IOException {
            if (finished) throw new IOException("迁移包已结束写入");
            if (name == null || name.isEmpty()) throw new IOException("条目名称为空");
            if (size < 0) throw new IOException("条目大小未知: " + name);
            byte[] nameBytes = name.getBytes(StandardCharsets.UTF_8);
            if (nameBytes.length > 65535) throw new IOException("条目名称过长: " + name);
            int[] td = dosTimeDay(System.currentTimeMillis());
            long localOffset = raf.getFilePointer();
            boolean zip64 = size >= zip64Threshold || localOffset >= zip64Threshold;
            int extraLen = zip64 ? 20 : 0;
            byte[] h = new byte[30];
            putU32(h, 0, SIG_LOCAL);
            putU16(h, 4, zip64 ? 45 : 20);
            putU16(h, 6, 0x0800); // UTF-8，无 data descriptor
            putU16(h, 8, 0);      // STORED
            putU16(h, 10, td[0]);
            putU16(h, 12, td[1]);
            putU32(h, 14, 0);     // CRC 占位，写完回填
            if (zip64) { putU32(h, 18, LIMIT32); putU32(h, 22, LIMIT32); }
            else { putU32(h, 18, size); putU32(h, 22, size); }
            putU16(h, 26, nameBytes.length);
            putU16(h, 28, extraLen);
            raf.write(h);
            raf.write(nameBytes);
            if (zip64) {
                byte[] extra = new byte[20];
                putU16(extra, 0, 0x0001); putU16(extra, 2, 16);
                putU64(extra, 4, size); putU64(extra, 12, size);
                raf.write(extra);
            }
            MessageDigest md;
            try { md = MessageDigest.getInstance("SHA-256"); } catch (Exception e) { throw new IOException("SHA-256 不可用"); }
            CRC32 crc = new CRC32();
            byte[] buf = new byte[256 * 1024];
            long total = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > size) throw new IOException("读取文件大小时超过声明大小: " + name);
                crc.update(buf, 0, n);
                md.update(buf, 0, n);
                raf.write(buf, 0, n);
            }
            if (total != size) throw new IOException("读取文件大小不符（可能正在被修改）: " + name);
            long crcVal = crc.getValue();
            long endPos = raf.getFilePointer();
            raf.seek(localOffset + 14);
            raf.write(intLE((int) crcVal));
            raf.seek(endPos);

            byte[] c = new byte[46];
            boolean need64 = size >= zip64Threshold || localOffset >= zip64Threshold;
            putU32(c, 0, SIG_CENTRAL);
            putU16(c, 4, need64 ? 0x002d : 0x0014);
            putU16(c, 6, need64 ? 45 : 20);
            putU16(c, 8, 0x0800);
            putU16(c, 10, 0);
            putU16(c, 12, td[0]);
            putU16(c, 14, td[1]);
            putU32(c, 16, crcVal);
            if (need64) {
                putU32(c, 20, LIMIT32); putU32(c, 24, LIMIT32); putU32(c, 42, LIMIT32);
            } else {
                putU32(c, 20, size); putU32(c, 24, size); putU32(c, 42, localOffset);
            }
            putU16(c, 28, nameBytes.length);
            putU16(c, 30, need64 ? 28 : 0);
            central.write(c);
            central.write(nameBytes);
            if (need64) {
                byte[] extra = new byte[28];
                putU16(extra, 0, 0x0001); putU16(extra, 2, 24);
                putU64(extra, 4, size); putU64(extra, 12, size); putU64(extra, 20, localOffset);
                central.write(extra);
            }
            entries++;
            EntryResult r = new EntryResult();
            r.size = size; r.compressed = size; r.sha256 = hex(md.digest());
            return r;
        }

        public void finish() throws IOException {
            if (finished) return;
            long cdOffset = raf.getFilePointer();
            byte[] cd = central.toByteArray();
            raf.write(cd);
            long cdSize = cd.length;
            boolean need64 = entries >= 0xFFFF || cdOffset >= zip64Threshold || cdSize >= zip64Threshold;
            if (need64) {
                long z64Offset = raf.getFilePointer();
                byte[] rec = new byte[56];
                putU32(rec, 0, SIG_ZIP64_EOCD);
                putU64(rec, 4, 44);
                putU16(rec, 12, 0x002d);
                putU16(rec, 14, 45);
                putU32(rec, 16, 0);
                putU32(rec, 20, 0);
                putU64(rec, 24, entries);
                putU64(rec, 32, entries);
                putU64(rec, 40, cdSize);
                putU64(rec, 48, cdOffset);
                raf.write(rec);
                byte[] loc = new byte[20];
                putU32(loc, 0, SIG_ZIP64_LOCATOR);
                putU32(loc, 4, 0);
                putU64(loc, 8, z64Offset);
                putU32(loc, 16, 1);
                raf.write(loc);
            }
            byte[] e = new byte[22];
            putU32(e, 0, SIG_EOCD);
            putU16(e, 4, 0);
            putU16(e, 6, 0);
            putU16(e, 8, need64 ? 0xFFFF : (entries & 0xFFFF));
            putU16(e, 10, need64 ? 0xFFFF : (entries & 0xFFFF));
            putU32(e, 12, cdSize >= zip64Threshold ? LIMIT32 : cdSize);
            putU32(e, 16, cdOffset >= zip64Threshold ? LIMIT32 : cdOffset);
            putU16(e, 20, 0);
            raf.write(e);
            finished = true;
        }

        public void close() throws IOException {
            if (closed) return;
            closed = true;
            try {
                if (!finished) finish();
            } finally {
                try { raf.close(); } catch (Exception ignored) { }
            }
        }
    }

    /* ======================= 随机读文件源 ======================= */
    public interface RandomSource extends Closeable {
        long size() throws IOException;
        void readAt(long pos, byte[] buf, int off, int len) throws IOException;
    }

    public static final class ChannelSource implements RandomSource {
        private final FileChannel ch;
        private final long sz;
        public ChannelSource(FileChannel ch) throws IOException {
            this.ch = ch;
            this.sz = ch.size();
            if (sz < 0) throw new IOException("无法读取文件大小");
        }
        public long size() { return sz; }
        public void readAt(long pos, byte[] buf, int off, int len) throws IOException {
            if (pos < 0 || len < 0 || pos + len > sz) throw new IOException("读取位置越界");
            int done = 0;
            while (done < len) {
                int n = ch.read(ByteBuffer.wrap(buf, off + done, len - done), pos + done);
                if (n <= 0) throw new IOException("文件提前结束");
                done += n;
            }
        }
        public void close() {
            try { ch.close(); } catch (Exception ignored) { }
        }
    }

    public static final class RafSource implements RandomSource {
        private final RandomAccessFile raf;
        private final long sz;
        public RafSource(RandomAccessFile raf) throws IOException {
            this.raf = raf;
            this.sz = raf.length();
        }
        public long size() { return sz; }
        public void readAt(long pos, byte[] buf, int off, int len) throws IOException {
            if (pos < 0 || len < 0 || pos + len > sz) throw new IOException("读取位置越界");
            raf.seek(pos);
            raf.readFully(buf, off, len);
        }
        public void close() {
            try { raf.close(); } catch (Exception ignored) { }
        }
    }

    /* ======================= 读取 ======================= */
    public static List<EntryInfo> readCentral(RandomSource src) throws IOException {
        long size = src.size();
        if (size < 22) throw new IOException("不是有效的 ZIP 文件");
        int tailLen = (int) Math.min(size, 66000L);
        byte[] tail = new byte[tailLen];
        src.readAt(size - tailLen, tail, 0, tailLen);
        int eocd = -1;
        for (int i = tailLen - 22; i >= 0; i--) {
            if ((int) getU32(tail, i) == SIG_EOCD) {
                int commentLen = getU16(tail, i + 20);
                if (i + 22 + commentLen <= tailLen) { eocd = i; break; }
            }
        }
        if (eocd < 0) throw new IOException("ZIP 文件损坏（缺少目录结尾）");
        long total = getU16(tail, eocd + 10);
        long cdSize = getU32(tail, eocd + 12);
        long cdOffset = getU32(tail, eocd + 16);
        long eocdAbs = size - tailLen + eocd;
        if (total == 0xFFFFL || cdSize == LIMIT32 || cdOffset == LIMIT32) {
            if (eocdAbs < 20) throw new IOException("ZIP64 目录定位失败");
            byte[] loc = new byte[20];
            src.readAt(eocdAbs - 20, loc, 0, 20);
            if ((int) getU32(loc, 0) != SIG_ZIP64_LOCATOR) throw new IOException("ZIP 文件损坏（缺少 ZIP64 目录定位）");
            long z64Off = getU64(loc, 8);
            if (z64Off < 0 || z64Off + 56 > size) throw new IOException("ZIP64 目录记录越界");
            byte[] rec = new byte[56];
            src.readAt(z64Off, rec, 0, 56);
            if ((int) getU32(rec, 0) != SIG_ZIP64_EOCD) throw new IOException("ZIP 文件损坏（ZIP64 目录记录无效）");
            total = getU64(rec, 32);
            cdSize = getU64(rec, 40);
            cdOffset = getU64(rec, 48);
        }
        if (cdSize < 0 || cdSize > MAX_CENTRAL_BYTES) throw new IOException("ZIP 中央目录过大");
        if (cdOffset < 0 || cdOffset + cdSize > size) throw new IOException("ZIP 中央目录损坏");
        byte[] cd = new byte[(int) cdSize];
        if (cdSize > 0) src.readAt(cdOffset, cd, 0, (int) cdSize);
        if (total > 200000) throw new IOException("ZIP 条目数量过多");
        List<EntryInfo> entries = new ArrayList<EntryInfo>((int) total);
        int p = 0;
        for (int i = 0; i < total; i++) {
            if (p + 46 > cd.length || (int) getU32(cd, p) != SIG_CENTRAL) throw new IOException("ZIP 目录项损坏");
            EntryInfo e = new EntryInfo();
            e.flags = getU16(cd, p + 8);
            e.method = getU16(cd, p + 10);
            e.time = getU16(cd, p + 12);
            e.day = getU16(cd, p + 14);
            e.crc = getU32(cd, p + 16);
            e.csize = getU32(cd, p + 20);
            e.usize = getU32(cd, p + 24);
            int nameLen = getU16(cd, p + 28);
            int extraLen = getU16(cd, p + 30);
            int commentLen = getU16(cd, p + 32);
            e.localOffset = getU32(cd, p + 42);
            int nameStart = p + 46, nameEnd = nameStart + nameLen;
            int extraStart = nameEnd, extraEnd = extraStart + extraLen;
            if (extraEnd + commentLen > cd.length) throw new IOException("ZIP 目录项越界");
            e.name = new String(cd, nameStart, nameLen, StandardCharsets.UTF_8);
            if (e.csize == LIMIT32 || e.usize == LIMIT32 || e.localOffset == LIMIT32) {
                boolean found = false;
                int ep = extraStart;
                while (ep + 4 <= extraEnd) {
                    int id = getU16(cd, ep), len = getU16(cd, ep + 2);
                    int ds = ep + 4;
                    if (ds + len > extraEnd) break;
                    if (id == 0x0001) {
                        int q = ds;
                        int need = (e.usize == LIMIT32 ? 1 : 0) + (e.csize == LIMIT32 ? 1 : 0) + (e.localOffset == LIMIT32 ? 1 : 0);
                        if (q + need * 8 <= ds + len) {
                            if (e.usize == LIMIT32) { e.usize = getU64(cd, q); q += 8; }
                            if (e.csize == LIMIT32) { e.csize = getU64(cd, q); q += 8; }
                            if (e.localOffset == LIMIT32) { e.localOffset = getU64(cd, q); }
                            found = true;
                        }
                        break;
                    }
                    ep = ds + len;
                }
                if (!found) throw new IOException("ZIP64 目录项缺少扩展字段");
            }
            p = extraEnd + commentLen;
            entries.add(e);
        }
        return entries;
    }

    private static long dataStart(RandomSource src, EntryInfo e) throws IOException {
        if (e.localOffset < 0 || e.localOffset + 30 > src.size()) throw new IOException("ZIP 本地头越界: " + e.name);
        byte[] lh = new byte[30];
        src.readAt(e.localOffset, lh, 0, 30);
        if ((int) getU32(lh, 0) != SIG_LOCAL) throw new IOException("ZIP 本地头损坏: " + e.name);
        int nameLen = getU16(lh, 26), extraLen = getU16(lh, 28);
        long start = e.localOffset + 30 + nameLen + extraLen;
        if (start < 0 || start + e.csize > src.size()) throw new IOException("ZIP 数据越界: " + e.name);
        return start;
    }

    private static byte[] readRawEntry(RandomSource src, EntryInfo e, long maxBytes) throws IOException {
        if (e.usize > maxBytes) throw new IOException("ZIP 内文件过大: " + e.name);
        long start = dataStart(src, e);
        if (e.method == 0) {
            if (e.csize != e.usize) throw new IOException("ZIP 条目大小不一致: " + e.name);
            if (e.usize > Integer.MAX_VALUE - 16) throw new IOException("ZIP 条目过大: " + e.name);
            byte[] out = new byte[(int) e.usize];
            if (out.length > 0) src.readAt(start, out, 0, out.length);
            CRC32 crc = new CRC32();
            crc.update(out);
            if (crc.getValue() != e.crc) throw new IOException("CRC 校验失败: " + e.name);
            return out;
        }
        if (e.method == 8) {
            if (e.csize > MAX_INFLATE_COMPRESSED || e.usize > MAX_INFLATE_OUTPUT) throw new IOException("压缩条目过大，无法安全解压: " + e.name);
            byte[] raw = new byte[(int) e.csize];
            if (raw.length > 0) src.readAt(start, raw, 0, raw.length);
            ByteArrayOutputStream bos = new ByteArrayOutputStream((int) Math.min(e.usize, 16 * 1024 * 1024));
            Inflater inf = new Inflater(true);
            try {
                inf.setInput(raw);
                byte[] buf = new byte[65536];
                while (!inf.finished()) {
                    int n = inf.inflate(buf);
                    if (n > 0) {
                        bos.write(buf, 0, n);
                        if (bos.size() > e.usize) throw new IOException("解压大小超出声明: " + e.name);
                    } else if (inf.needsInput() || inf.needsDictionary()) break;
                }
            } catch (DataFormatException ex) {
                throw new IOException("ZIP 解压失败: " + e.name);
            } finally { inf.end(); }
            byte[] out = bos.toByteArray();
            if (out.length != e.usize) throw new IOException("解压大小不符: " + e.name);
            CRC32 crc = new CRC32();
            crc.update(out);
            if (crc.getValue() != e.crc) throw new IOException("CRC 校验失败: " + e.name);
            return out;
        }
        throw new IOException("不支持的 ZIP 压缩方式: " + e.name);
    }

    public static byte[] readEntryBytes(RandomSource src, EntryInfo e, long maxBytes) throws IOException {
        return readRawEntry(src, e, maxBytes);
    }

    public static EntryResult verifyEntry(RandomSource src, EntryInfo e, Progress progress) throws IOException {
        return processEntry(src, e, null, progress);
    }

    public static EntryResult extractEntry(RandomSource src, EntryInfo e, OutputStream out, Progress progress) throws IOException {
        return processEntry(src, e, out, progress);
    }

    private static EntryResult processEntry(RandomSource src, EntryInfo e, OutputStream out, Progress progress) throws IOException {
        MessageDigest md;
        try { md = MessageDigest.getInstance("SHA-256"); } catch (Exception ex) { throw new IOException("SHA-256 不可用"); }
        CRC32 crc = new CRC32();
        long size = 0;
        if (e.method == 8) {
            byte[] data = readRawEntry(src, e, MAX_INFLATE_OUTPUT);
            if (out != null) out.write(data);
            md.update(data); crc.update(data); size = data.length;
            if (progress != null) progress.onBytes(data.length);
        } else if (e.method == 0) {
            if (e.csize != e.usize) throw new IOException("ZIP 条目大小不一致: " + e.name);
            long start = dataStart(src, e);
            byte[] buf = new byte[COPY_BUF];
            long pos = 0;
            while (pos < e.csize) {
                int want = (int) Math.min(buf.length, e.csize - pos);
                src.readAt(start + pos, buf, 0, want);
                crc.update(buf, 0, want);
                md.update(buf, 0, want);
                if (out != null) out.write(buf, 0, want);
                pos += want;
                size += want;
                if (progress != null) progress.onBytes(want);
            }
        } else {
            throw new IOException("不支持的 ZIP 压缩方式: " + e.name);
        }
        if (size != e.usize) throw new IOException("解压大小不符: " + e.name);
        if (crc.getValue() != e.crc) throw new IOException("CRC 校验失败: " + e.name);
        EntryResult r = new EntryResult();
        r.size = size;
        r.compressed = e.csize;
        r.sha256 = hex(md.digest());
        return r;
    }
}