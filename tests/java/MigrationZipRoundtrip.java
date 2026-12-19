package com.dsh.menu;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.util.*;

/** v3.125 ZIP64/流式迁移包单测：直接验证 MigrationZip 的写入、读取、校验与解压。 */
public class MigrationZipRoundtrip {
    static int passed = 0, failed = 0;
    static void check(String name, boolean ok, String detail) {
        if (ok) { passed++; System.out.println("PASS " + name); }
        else { failed++; System.out.println("FAIL " + name + " | " + (detail == null ? "" : detail)); }
    }
    static String sha(byte[] b) throws Exception {
        byte[] d = MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : d) sb.append(String.format(Locale.US, "%02x", x & 0xff));
        return sb.toString();
    }
    public static void main(String[] args) throws Exception {
        File outDir = new File(args.length > 0 ? args[0] : ".");
        if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("cannot mkdir " + outDir);

        byte[] backup = "{\"type\":\"menu-full-backup\",\"dishes\":[]}".getBytes(StandardCharsets.UTF_8);
        byte[] manifest = "{\"magic\":\"MENU_MIGRATION_ARCHIVE\",\"formatVersion\":1,\"files\":[]}".getBytes(StandardCharsets.UTF_8);
        Random rnd = new Random(123456789L);
        byte[] big = new byte[3 * 1024 * 1024 + 123];
        rnd.nextBytes(big);
        byte[] text = "中文迁移测试文本\n".repeat(3000).getBytes(StandardCharsets.UTF_8);

        // 1) 经典 ZIP（小文件默认阈值）
        File classic = new File(outDir, "classic.zip");
        MigrationZip.Writer w1 = new MigrationZip.Writer(classic);
        w1.addBytes("backup.json", backup);
        MigrationZip.EntryResult rBig = w1.addBytes("files/media/中文 视频.bin", big);
        MigrationZip.EntryResult rText = w1.addStream("files/memos/备忘.txt", text.length, new ByteArrayInputStream(text));
        w1.addBytes("manifest.json", manifest);
        w1.close();
        check("classic writer creates non-empty zip", classic.length() > big.length, "len=" + classic.length());
        MigrationZip.RandomSource s1 = new MigrationZip.RafSource(new RandomAccessFile(classic, "r"));
        List<MigrationZip.EntryInfo> e1 = MigrationZip.readCentral(s1);
        check("classic central lists 4 entries", e1.size() == 4, "size=" + e1.size());
        Map<String, MigrationZip.EntryInfo> m1 = new HashMap<String, MigrationZip.EntryInfo>();
        for (MigrationZip.EntryInfo e : e1) m1.put(e.name, e);
        check("classic reads UTF-8 entry name", m1.containsKey("files/media/中文 视频.bin"), m1.keySet().toString());
        MigrationZip.EntryResult v1 = MigrationZip.verifyEntry(s1, m1.get("files/media/中文 视频.bin"), null);
        check("classic verify size and sha256", v1.size == big.length && v1.sha256.equals(rBig.sha256) && v1.sha256.equals(sha(big)), v1.sha256);
        ByteArrayOutputStream bout = new ByteArrayOutputStream();
        MigrationZip.EntryResult x1 = MigrationZip.extractEntry(s1, m1.get("files/memos/备忘.txt"), bout, null);
        check("classic extract text matches", Arrays.equals(bout.toByteArray(), text) && x1.sha256.equals(rText.sha256), "len=" + bout.size());
        byte[] mb = MigrationZip.readEntryBytes(s1, m1.get("manifest.json"), 1024 * 1024);
        check("classic readEntryBytes manifest matches", Arrays.equals(mb, manifest), "len=" + mb.length);
        s1.close();

        // 2) 强制 ZIP64（阈值 1024，模拟 >4GB 时的 ZIP64 头/扩展字段/EOCD 逻辑）
        File z64 = new File(outDir, "zip64.zip");
        MigrationZip.Writer w2 = new MigrationZip.Writer(z64, 1024L);
        w2.addBytes("backup.json", backup);
        MigrationZip.EntryResult zBig = w2.addBytes("files/media/zip64 大文件.bin", big);
        MigrationZip.EntryResult zSmall = w2.addBytes("files/memos/小.txt", "小文件".getBytes(StandardCharsets.UTF_8));
        w2.addBytes("manifest.json", manifest);
        w2.close();
        MigrationZip.RandomSource s2 = new MigrationZip.RafSource(new RandomAccessFile(z64, "r"));
        List<MigrationZip.EntryInfo> e2 = MigrationZip.readCentral(s2);
        check("zip64 central lists 4 entries", e2.size() == 4, "size=" + e2.size());
        Map<String, MigrationZip.EntryInfo> m2 = new HashMap<String, MigrationZip.EntryInfo>();
        for (MigrationZip.EntryInfo e : e2) m2.put(e.name, e);
        MigrationZip.EntryResult v2 = MigrationZip.verifyEntry(s2, m2.get("files/media/zip64 大文件.bin"), null);
        check("zip64 verify big entry", v2.size == big.length && v2.sha256.equals(zBig.sha256), v2.sha256);
        MigrationZip.EntryResult v2s = MigrationZip.verifyEntry(s2, m2.get("files/memos/小.txt"), null);
        check("zip64 verify small entry", v2s.sha256.equals(zSmall.sha256), v2s.sha256);
        ByteArrayOutputStream bout2 = new ByteArrayOutputStream();
        MigrationZip.extractEntry(s2, m2.get("files/media/zip64 大文件.bin"), bout2, null);
        check("zip64 extract big entry matches bytes", Arrays.equals(bout2.toByteArray(), big), "len=" + bout2.size());
        s2.close();

        // 3) 损坏检测：篡改 paylaod 后 verify 必须失败
        File bad = new File(outDir, "corrupt.zip");
        byte[] zbytes = Files.readAllBytes(classic.toPath());
        // 翻转第一个文件条目数据区域的一个字节（从第 500 字节开始找非头数据）
        zbytes[Math.min(zbytes.length - 1, 600)] ^= 0x5A;
        Files.write(bad.toPath(), zbytes);
        MigrationZip.RandomSource s3 = new MigrationZip.RafSource(new RandomAccessFile(bad, "r"));
        boolean detected = false;
        try {
            List<MigrationZip.EntryInfo> e3 = MigrationZip.readCentral(s3);
            for (MigrationZip.EntryInfo e : e3) MigrationZip.verifyEntry(s3, e, null);
        } catch (Throwable ex) { detected = true; }
        check("corrupted entry detected by CRC/SHA", detected, "no error");
        s3.close();

        System.out.println("__SUMMARY__\t" + passed + "\t" + failed);
        if (failed > 0) System.exit(1);
    }
}