package com.dsh.menu;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Locale;

/**
 * v3.151 从 MainActivity 拆出的 SAF 目录树与文件工具（迁移/视频/备份共用）。
 * 无状态静态方法，避免 Activity 继续膨胀；失败语义与原实现一致。
 */
public final class FileTreeUtils {
    private FileTreeUtils() { }

    public static Uri writeToTree(Context ctx, Uri tree, String name, byte[] bytes) throws IOException {
        ContentResolver cr = ctx.getContentResolver();
        String docId = DocumentsContract.getTreeDocumentId(tree);
        Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String existing = findChild(cr, children, name);
        if (existing != null) {
            try {
                DocumentsContract.deleteDocument(cr, DocumentsContract.buildDocumentUriUsingTree(tree, existing));
            } catch (Exception ignored) { /* ignore */ }
        }
        Uri doc = DocumentsContract.createDocument(cr, parent, mimeFor(name), name);
        if (doc == null) throw new IOException("无法创建文件");
        OutputStream os = cr.openOutputStream(doc, "w");
        if (os == null) throw new IOException("无法写入文件");
        try {
            os.write(bytes);
            os.flush();
        } finally {
            os.close();
        }
        return doc;
    }

    public static void copyFileToTree(Context ctx, Uri tree, String name, File src) throws IOException {
        ContentResolver cr = ctx.getContentResolver();
        String docId = DocumentsContract.getTreeDocumentId(tree);
        Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String existing = findChild(cr, children, name);
        if (existing != null) {
            try {
                DocumentsContract.deleteDocument(cr, DocumentsContract.buildDocumentUriUsingTree(tree, existing));
            } catch (Exception ignored) { /* ignore */ }
        }
        Uri doc = DocumentsContract.createDocument(cr, parent, mimeFor(name), name);
        if (doc == null) throw new IOException("无法创建视频文件");
        InputStream in = new FileInputStream(src);
        OutputStream os = cr.openOutputStream(doc, "w");
        if (os == null) {
            in.close();
            throw new IOException("无法写入视频文件");
        }
        try {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
            os.flush();
        } finally {
            try { in.close(); } catch (Exception ignored) { /* ignore */ }
            try { os.close(); } catch (Exception ignored) { /* ignore */ }
        }
    }

    private static String findChild(ContentResolver cr, Uri children, String name) {
        String existing = null;
        Cursor c = null;
        try {
            c = cr.query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
            if (c != null) {
                while (c.moveToNext()) {
                    if (name.equals(c.getString(1))) {
                        existing = c.getString(0);
                        break;
                    }
                }
            }
        } catch (Exception ignored) { /* ignore */ } finally {
            if (c != null) c.close();
        }
        return existing;
    }

    public static String queryDisplayName(Context ctx, Uri uri) {
        Cursor c = null;
        try {
            c = ctx.getContentResolver().query(uri,
                    new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null);
            if (c != null && c.moveToFirst()) {
                String name = c.getString(0);
                if (name != null && !name.isEmpty()) return name;
            }
        } catch (Exception ignored) { /* ignore */ } finally {
            if (c != null) c.close();
        }
        String last = uri.getLastPathSegment();
        return last == null ? "video.mp4" : last;
    }

    public static String extensionFor(String name, String mime) {
        if (name != null) {
            String lower = name.toLowerCase(Locale.US);
            if (lower.endsWith(".mp4")) return ".mp4";
            if (lower.endsWith(".webm")) return ".webm";
            if (lower.endsWith(".mov")) return ".mov";
            if (lower.endsWith(".m4v")) return ".m4v";
        }
        if (mime != null) {
            if (mime.contains("webm")) return ".webm";
            if (mime.contains("quicktime")) return ".mov";
        }
        return ".mp4";
    }

    public static void decodeBase64ToFile(String base64, File out, long maxBytes) throws IOException {
        java.io.BufferedOutputStream fos = null;
        try {
            fos = new java.io.BufferedOutputStream(new FileOutputStream(out), 64 * 1024);
            int len = base64.length();
            int pos = 0;
            long total = 0;
            while (pos < len) {
                int end = Math.min(len, pos + 8192);
                int rem = (end - pos) % 4;
                if (rem != 0) end -= rem;
                if (end <= pos) break;
                byte[] chunk = Base64.decode(base64.substring(pos, end), Base64.DEFAULT);
                total += chunk.length;
                if (total > maxBytes) throw new IOException("内嵌视频超过 80MB，请用文件导入");
                fos.write(chunk);
                pos = end;
            }
            if (pos < len) {
                byte[] chunk = Base64.decode(base64.substring(pos), Base64.DEFAULT);
                total += chunk.length;
                if (total > maxBytes) throw new IOException("内嵌视频超过 80MB，请用文件导入");
                fos.write(chunk);
            }
            fos.flush();
            if (out.length() <= 0) throw new IOException("视频解码为空");
        } finally {
            if (fos != null) try { fos.close(); } catch (Throwable ignored) { /* ignore */ }
        }
    }

    public static void pruneVideoCache(File dir, long maxAgeMs, long maxTotalBytes) {
        try {
            File[] files = dir.listFiles();
            if (files == null) return;
            long now = System.currentTimeMillis();
            long total = 0;
            java.util.List<File> list = new java.util.ArrayList<>();
            for (File f : files) {
                if (!f.isFile()) continue;
                if (now - f.lastModified() > maxAgeMs) {
                    f.delete();
                    continue;
                }
                total += f.length();
                list.add(f);
            }
            if (total <= maxTotalBytes) return;
            java.util.Collections.sort(list, new java.util.Comparator<File>() {
                public int compare(File a, File b) { return Long.compare(a.lastModified(), b.lastModified()); }
            });
            for (File f : list) {
                if (total <= maxTotalBytes) break;
                long size = f.length();
                if (f.delete()) total -= size;
            }
        } catch (Throwable ignored) { /* ignore */ }
    }

    public static String formatBytes(long bytes) {
        if (bytes < 1024) return bytes + " B";
        double kb = bytes / 1024.0;
        if (kb < 1024) return String.format(Locale.US, "%.1f KB", kb);
        double mb = kb / 1024.0;
        if (mb < 1024) return String.format(Locale.US, "%.1f MB", mb);
        return String.format(Locale.US, "%.2f GB", mb / 1024.0);
    }

    public static String sanitizeFileName(String name, String fallbackExt) {
        String safe = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (safe.isEmpty()) safe = "menu_" + System.currentTimeMillis() + fallbackExt;
        if (!safe.contains(".")) safe += fallbackExt;
        if (safe.length() > 120) {
            int dot = safe.lastIndexOf('.');
            if (dot > 0) safe = safe.substring(0, 100) + safe.substring(dot);
            else safe = safe.substring(0, 120);
        }
        return safe;
    }

    public static String mimeFor(String name) {
        String s = name.toLowerCase(Locale.US);
        if (s.endsWith(".json")) return "application/json";
        if (s.endsWith(".txt")) return "text/plain";
        if (s.endsWith(".md")) return "text/markdown";
        if (s.endsWith(".mp4") || s.endsWith(".m4v")) return "video/mp4";
        if (s.endsWith(".webm")) return "video/webm";
        if (s.endsWith(".mov")) return "video/quicktime";
        if (s.endsWith(".jpg") || s.endsWith(".jpeg")) return "image/jpeg";
        if (s.endsWith(".png")) return "image/png";
        if (s.endsWith(".zip")) return "application/zip";
        return "application/octet-stream";
    }
}