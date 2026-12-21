package com.dsh.menu;

import android.net.Uri;
import android.os.ParcelFileDescriptor;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.util.Map;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** v3.139: 从 MainActivity.java 拆出的迁移/下载数据模型（纯数据结构，减少主类体积）。 */
class DownloadProbe {
    boolean range;
    long size;
}

class MigrationTreeFile {
    String docId;
    String rel;
    long size;
}

class MigrationTask {
    String zipPath;
    String displayPath;
    long size;
    File file;
    Uri docUri;
    JSONObject folderObj;
    int counterIndex; // 0 应用媒体 / 1 默认备忘录 / 2 自定义文件夹
}

class MigrationSession {
    String token;
    MigrationZip.RandomSource source;
    ParcelFileDescriptor pfd;
    ParcelFileDescriptor dupPfd;
    FileInputStream fis;
    File tempFile;
    Map<String, MigrationZip.EntryInfo> entries;
    Map<String, Long> listedSize;
    Map<String, String> listedSha;
    long totalBytes;
    JSONObject manifest;
    String backupStr;
    long createdAt;
}
/** v3.139 迁移断点：目标文件已存在且 SHA-256 与清单一致时跳过重复写入。 */
final class MigrationResume {
    private MigrationResume() { }
    static boolean matches(File file, long expectedSize, String expectedSha) {
        if (file == null || !file.isFile() || file.length() != expectedSize || expectedSha == null || expectedSha.isEmpty()) return false;
        try (FileInputStream in = new FileInputStream(file)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[256 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            byte[] d = md.digest();
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02x", b & 0xff));
            return expectedSha.equalsIgnoreCase(sb.toString());
        } catch (Exception e) { return false; }
    }
}
