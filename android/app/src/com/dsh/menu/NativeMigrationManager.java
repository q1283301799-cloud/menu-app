package com.dsh.menu;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.app.LocaleManager;
import android.app.ProgressDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.ServiceConnection;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.GnssStatus;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Debug;
import android.os.Environment;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.LocaleList;
import android.os.Process;
import android.os.StatFs;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.TextPaint;
import android.text.method.LinkMovementMethod;
import android.text.style.ClickableSpan;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/** v3.146 从 MainActivity 拆出的数据迁移打包/恢复管理器（约 1000 行）。 */
final class NativeMigrationManager {
    private final MainActivity host;
    private long migrationScanLastNotify = 0;
    private final Map<String, File> migrationStaging = Collections.synchronizedMap(new HashMap<String, File>());
    private final Map<String, MigrationSession> migrationSessions = Collections.synchronizedMap(new HashMap<String, MigrationSession>());

    NativeMigrationManager(MainActivity host) { this.host = host; }

    String migrationErrorJson(boolean cancelled, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", false);
            if (cancelled) o.put("cancelled", true);
            else o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Throwable e) { return "{\"ok\":false,\"error\":\"json\"}"; }
    }

    String isoNowUtc() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date());
    }

    void notifyMigrationScanProgress(String label) {
        long now = System.currentTimeMillis();
        if (now - migrationScanLastNotify >= 500) {
            migrationScanLastNotify = now;
            sendMigrationProgress("export", 0, 0, label == null ? "正在扫描文件…" : label);
        }
    }

    void sendMigrationProgress(String phase, long done, long total, String current) {
        try {
            JSONObject o = new JSONObject();
            o.put("phase", phase);
            o.put("done", Math.max(0, done));
            o.put("total", Math.max(0, total));
            o.put("current", current == null ? "" : current);
            host.notifyJsOnUi("onMigrationArchiveProgress", o.toString());
        } catch (Throwable ignored) { }
    }

    boolean isMigrationArchiveName(String name) {
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.US);
        return lower.startsWith("菜单数据迁移_") && lower.endsWith(".zip")
                || lower.startsWith("menu-migration-") && lower.endsWith(".zip")
                || lower.endsWith(".tmp") || lower.endsWith(".part");
    }

    Uri migrationFolderUri(String kind) {
        if ("restore".equals(kind)) {
            String u = host.prefs.getString("restore_tree_uri", "");
            return u.isEmpty() ? null : Uri.parse(u);
        }
        String u = host.prefs.getString("folder_" + kind, "");
        return u.isEmpty() ? null : Uri.parse(u);
    }

    String migrationFolderName(String kind) {
        if ("restore".equals(kind)) {
            String n = host.prefs.getString("restore_tree_name", "");
            return n.isEmpty() ? "恢复目录" : n;
        }
        String n = host.prefs.getString("folder_name_" + kind, "");
        return n.isEmpty() ? kind : n;
    }

    boolean isSafeMigrationRel(String rel) {
        if (rel == null || rel.isEmpty() || rel.length() > 4096) return false;
        if (rel.indexOf('\\') >= 0) return false;
        String[] parts = rel.split("/");
        if (parts.length == 0 || parts.length > 9) return false;
        for (String part : parts) {
            if (part.isEmpty() || part.equals(".") || part.equals("..") || part.indexOf('\0') >= 0) return false;
        }
        return true;
    }

    void addMigrationSkipped(JSONArray skippedArr, int[] skippedCount, String path, String reason) throws Exception {
        skippedCount[0]++;
        if (skippedArr.length() < 300) {
            JSONObject o = new JSONObject();
            o.put("path", path == null ? "" : path);
            o.put("reason", reason == null ? "" : reason);
            skippedArr.put(o);
        }
    }

    void collectDiskFilesForMigration(File dir, int depth, List<File> out) {
        if (dir == null || depth > 8 || out.size() >= MainActivity.MIGRATION_MAX_FILES) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        Arrays.sort(files, new Comparator<File>() {
            public int compare(File a, File b) { return a.getName().compareTo(b.getName()); }
        });
        for (File f : files) {
            if (f == null || f.getName().startsWith(".menu-migration-tmp")) continue;
            if (f.isDirectory()) collectDiskFilesForMigration(f, depth + 1, out);
            else if (f.isFile()) out.add(f);
            if (out.size() >= MainActivity.MIGRATION_MAX_FILES) return;
        }
    }

    void collectTreeFilesForMigration(Uri tree, String parentId, String relPrefix, int depth,
                                              List<MigrationTreeFile> out, JSONArray skippedArr, int[] skippedCount,
                                              Set<String> seen) {
        if (depth > 8 || out.size() >= MainActivity.MIGRATION_MAX_FILES || parentId == null || seen.contains(parentId)) return;
        seen.add(parentId);
        Cursor c = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
            c = host.getContentResolver().query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE
            }, null, null, null);
            if (c == null) return;
            while (c.moveToNext()) {
                notifyMigrationScanProgress("正在扫描 " + (relPrefix.isEmpty() ? "" : relPrefix + "/") + "…");
                String docId = c.getString(0), name = c.getString(1), mime = c.getString(2);
                long size = c.isNull(3) ? -1 : c.getLong(3);
                if (docId == null || name == null) continue;
                String safeSeg = name.replace('/', '_').replace('\\', '_').trim();
                if (safeSeg.isEmpty() || safeSeg.equals(".") || safeSeg.equals("..")) continue;
                String rel = relPrefix.isEmpty() ? safeSeg : relPrefix + "/" + safeSeg;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    collectTreeFilesForMigration(tree, docId, rel, depth + 1, out, skippedArr, skippedCount, seen);
                } else if (!isMigrationArchiveName(name)) {
                    MigrationTreeFile item = new MigrationTreeFile();
                    item.docId = docId;
                    item.rel = rel;
                    item.size = size;
                    out.add(item);
                }
                if (out.size() >= MainActivity.MIGRATION_MAX_FILES) {
                    addMigrationSkipped(skippedArr, skippedCount, relPrefix.isEmpty() ? "." : relPrefix, "文件数量超过 " + MainActivity.MIGRATION_MAX_FILES + " 个上限");
                    break;
                }
            }
        } catch (Throwable e) {
            try { addMigrationSkipped(skippedArr, skippedCount, relPrefix.isEmpty() ? "." : relPrefix, "无法读取文件夹：" + (e.getMessage() == null ? "" : e.getMessage())); } catch (Throwable ignored) { }
        } finally {
            if (c != null) c.close();
        }
    }

    String findTreeChildDoc(Uri tree, String parentDocId, String name, boolean wantDir) {
        Cursor c = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentDocId);
            c = host.getContentResolver().query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE
            }, null, null, null);
            if (c != null) {
                while (c.moveToNext()) {
                    String n = c.getString(1);
                    String mime = c.getString(2);
                    boolean isDir = DocumentsContract.Document.MIME_TYPE_DIR.equals(mime);
                    if (name.equals(n) && (!wantDir || isDir)) return c.getString(0);
                }
            }
        } catch (Throwable ignored) {
        } finally {
            if (c != null) c.close();
        }
        return null;
    }

    OutputStream openTreeFileStream(Uri tree, String rel) throws Exception {
        if (!isSafeMigrationRel(rel)) throw new IOException("路径不合法");
        String[] parts = rel.split("/");
        String parentId = DocumentsContract.getTreeDocumentId(tree);
        for (int i = 0; i < parts.length - 1; i++) {
            String dir = parts[i];
            String found = findTreeChildDoc(tree, parentId, dir, true);
            if (found == null) {
                Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
                Uri created = DocumentsContract.createDocument(host.getContentResolver(), parent,
                        DocumentsContract.Document.MIME_TYPE_DIR, dir);
                if (created == null) throw new IOException("无法创建目录：" + dir);
                found = DocumentsContract.getDocumentId(created);
            }
            if (found == null) throw new IOException("无法创建目录：" + dir);
            parentId = found;
        }
        String safeName = parts[parts.length - 1];
        String existing = findTreeChildDoc(tree, parentId, safeName, false);
        if (existing != null) {
            Uri existingUri = DocumentsContract.buildDocumentUriUsingTree(tree, existing);
            try {
                OutputStream os = host.getContentResolver().openOutputStream(existingUri, "wt");
                if (os != null) return os;
            } catch (Throwable ignored) { }
            try { DocumentsContract.deleteDocument(host.getContentResolver(), existingUri); } catch (Throwable ignored) { }
        }
        Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
        Uri doc = DocumentsContract.createDocument(host.getContentResolver(), parentUri, host.mimeFor(safeName), safeName);
        if (doc == null) throw new IOException("无法创建文件：" + safeName);
        OutputStream os = host.getContentResolver().openOutputStream(doc, "w");
        if (os == null) throw new IOException("无法写入文件：" + safeName);
        return os;
    }

    void writeFileToTreeRel(Uri tree, String rel, File src) throws Exception {
        OutputStream os = openTreeFileStream(tree, rel);
        InputStream in = new FileInputStream(src);
        try {
            byte[] buf = new byte[256 * 1024]; int n;
            while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
            os.flush();
        } finally {
            try { in.close(); } catch (Exception ignored) { }
            try { os.close(); } catch (Exception ignored) { }
        }
    }

    String saveMigrationZipToDownloads(File src, String fileName) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            cv.put(MediaStore.MediaColumns.MIME_TYPE, "application/zip");
            cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MenuMigration");
            cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = host.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new IOException("无法在下载目录创建文件");
            OutputStream os = null;
            try {
                os = host.getContentResolver().openOutputStream(uri);
                if (os == null) throw new IOException("无法写入下载目录");
                InputStream in = new FileInputStream(src);
                try {
                    byte[] buf = new byte[256 * 1024]; int n;
                    while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                    os.flush();
                } finally { try { in.close(); } catch (Exception ignored) { } }
            } finally { if (os != null) try { os.close(); } catch (Exception ignored) { } }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            host.getContentResolver().update(uri, done, null, null);
            return uri.toString();
        }
        File dir = host.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = new File(host.getFilesDir(), "downloads");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("无法创建下载目录");
        File out = new File(dir, fileName);
        InputStream in = new FileInputStream(src);
        FileOutputStream fos = new FileOutputStream(out);
        try {
            byte[] buf = new byte[256 * 1024]; int n;
            while ((n = in.read(buf)) > 0) fos.write(buf, 0, n);
            fos.flush();
        } finally { try { in.close(); } catch (Exception ignored) { } try { fos.close(); } catch (Exception ignored) { } }
        return out.getAbsolutePath();
    }

    File spoolUnknownSizeDocument(Uri docUri, List<File> cleanup) throws Exception {
        File tmp = new File(host.getCacheDir(), "migration-unknown-" + System.currentTimeMillis() + "-" + UUID.randomUUID().toString().substring(0, 6) + ".tmp");
        InputStream in = host.getContentResolver().openInputStream(docUri);
        if (in == null) throw new IOException("无法打开文件");
        FileOutputStream fos = new FileOutputStream(tmp);
        long total = 0;
        try {
            byte[] buf = new byte[256 * 1024]; int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MainActivity.MIGRATION_MAX_FILE) throw new IOException("单文件超过 100GB 上限");
                fos.write(buf, 0, n);
            }
            fos.flush();
        } catch (Throwable e) {
            try { fos.close(); } catch (Exception ignored) { }
            try { tmp.delete(); } catch (Exception ignored) { }
            throw e;
        } finally { try { in.close(); } catch (Exception ignored) { } }
        try { fos.close(); } catch (Exception ignored) { }
        cleanup.add(tmp);
        return tmp;
    }

    String exportMigrationArchiveInternal(String backupJson, String metaJson) throws Exception {
        migrationScanLastNotify = 0;
        if (backupJson == null || !backupJson.contains("\"menu-full-backup\"")) throw new IOException("迁移备份数据格式无效");
        JSONObject meta = new JSONObject();
        try { if (metaJson != null && metaJson.trim().startsWith("{")) meta = new JSONObject(metaJson); } catch (Throwable ignored) { }
        String fileName = meta.optString("fileName", "");
        fileName = (fileName == null ? "" : fileName).replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").trim();
        if (fileName.isEmpty()) fileName = "菜单数据迁移_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".zip";
        if (!fileName.toLowerCase(Locale.US).endsWith(".zip")) fileName += ".zip";
        if (fileName.length() > 120) fileName = fileName.substring(0, 116) + ".zip";

        File cacheFile = new File(host.getCacheDir(), "migration-export-" + System.currentTimeMillis() + "-" + UUID.randomUUID().toString().substring(0, 6) + ".zip");
        JSONArray fileArr = new JSONArray();
        JSONArray folderArr = new JSONArray();
        JSONArray skippedArr = new JSONArray();
        int[] counters = new int[]{0, 0, 0};
        long[] totalBytes = new long[]{0};
        int[] skippedCount = new int[]{0};
        List<MigrationTask> tasks = new ArrayList<MigrationTask>();
        List<File> spoolFiles = new ArrayList<File>();
        JSONObject counts = new JSONObject();
        MigrationZip.Writer writer = null;
        try {
            // 1) 扫描：应用媒体 + 默认备忘录
            List<File> mediaList = new ArrayList<File>();
            collectDiskFilesForMigration(host.mediaDir, 0, mediaList);
            for (File f : mediaList) {
                if (isMigrationArchiveName(f.getName())) continue;
                String fullPath = f.getCanonicalPath();
                String rootPath = host.mediaDir.getCanonicalPath();
                if (!fullPath.startsWith(rootPath + File.separator)) continue;
                String rel = fullPath.substring(rootPath.length() + 1).replace(File.separatorChar, '/');
                if (rel.startsWith("memos/")) continue; /* 默认备忘录由 files/memos/ 单独打包，避免重复 */
                if (rel.startsWith(".thumbs/") || rel.startsWith("images/thumbs/") || rel.equals("manifest.json")) continue;
                String display = "应用媒体/" + rel;
                long size = f.length();
                String skip = null;
                if (tasks.size() >= MainActivity.MIGRATION_MAX_FILES) skip = "文件数量超过 " + MainActivity.MIGRATION_MAX_FILES + " 个";
                else if (size > MainActivity.MIGRATION_MAX_FILE) skip = "单文件超过 100GB 上限";
                else if (totalBytes[0] + size > MainActivity.MIGRATION_MAX_TOTAL) skip = "打包总大小超过 120GB 上限";
                if (skip != null) { addMigrationSkipped(skippedArr, skippedCount, display, skip); continue; }
                MigrationTask t = new MigrationTask();
                t.zipPath = "files/media/" + rel;
                t.displayPath = display;
                t.size = size;
                t.file = f;
                t.counterIndex = 0;
                t.folderObj = null;
                tasks.add(t);
                totalBytes[0] += size;
                counters[0]++;
            }
            List<File> memoList = new ArrayList<File>();
            collectDiskFilesForMigration(host.memoDir, 0, memoList);
            for (File f : memoList) {
                if (isMigrationArchiveName(f.getName())) continue;
                String fullPath = f.getCanonicalPath();
                String rootPath = host.memoDir.getCanonicalPath();
                if (!fullPath.startsWith(rootPath + File.separator)) continue;
                String rel = fullPath.substring(rootPath.length() + 1).replace(File.separatorChar, '/');
                String display = "默认备忘录/" + rel;
                long size = f.length();
                String skip = null;
                if (tasks.size() >= MainActivity.MIGRATION_MAX_FILES) skip = "文件数量超过 " + MainActivity.MIGRATION_MAX_FILES + " 个";
                else if (size > MainActivity.MIGRATION_MAX_FILE) skip = "单文件超过 100GB 上限";
                else if (totalBytes[0] + size > MainActivity.MIGRATION_MAX_TOTAL) skip = "打包总大小超过 120GB 上限";
                if (skip != null) { addMigrationSkipped(skippedArr, skippedCount, display, skip); continue; }
                MigrationTask t = new MigrationTask();
                t.zipPath = "files/memos/" + rel;
                t.displayPath = display;
                t.size = size;
                t.file = f;
                t.counterIndex = 1;
                t.folderObj = null;
                tasks.add(t);
                totalBytes[0] += size;
                counters[1]++;
            }

            // 2) 扫描：所有自定义文件夹（SAF）
            for (String kind : MainActivity.MIGRATION_FOLDER_KINDS) {
                Uri tree = migrationFolderUri(kind);
                if (tree == null) continue;
                String folderName = migrationFolderName(kind);
                JSONObject fobj = new JSONObject();
                fobj.put("kind", kind);
                fobj.put("name", folderName);
                fobj.put("files", 0);
                fobj.put("bytes", 0);
                fobj.put("truncated", false);
                fobj.put("error", "");
                List<MigrationTreeFile> list = new ArrayList<MigrationTreeFile>();
                try {
                    Set<String> seen = new HashSet<String>();
                    collectTreeFilesForMigration(tree, DocumentsContract.getTreeDocumentId(tree), "", 0,
                            list, skippedArr, skippedCount, seen);
                } catch (Throwable e) {
                    fobj.put("error", e.getMessage() == null ? "读取失败" : e.getMessage());
                    folderArr.put(fobj);
                    continue;
                }
                Collections.sort(list, new Comparator<MigrationTreeFile>() {
                    public int compare(MigrationTreeFile a, MigrationTreeFile b) { return a.rel.compareTo(b.rel); }
                });
                for (MigrationTreeFile tf : list) {
                    String display = folderName + "/" + tf.rel;
                    String skip = null;
                    if (tasks.size() >= MainActivity.MIGRATION_MAX_FILES) skip = "文件数量超过 " + MainActivity.MIGRATION_MAX_FILES + " 个";
                    else if (tf.size > MainActivity.MIGRATION_MAX_FILE) skip = "单文件超过 100GB 上限";
                    else if (tf.size >= 0 && totalBytes[0] + tf.size > MainActivity.MIGRATION_MAX_TOTAL) skip = "打包总大小超过 120GB 上限";
                    if (skip != null) {
                        addMigrationSkipped(skippedArr, skippedCount, display, skip);
                        fobj.put("truncated", true);
                        continue;
                    }
                    MigrationTask t = new MigrationTask();
                    t.zipPath = "files/folders/" + kind + "/" + tf.rel;
                    t.displayPath = display;
                    t.size = tf.size;
                    t.docUri = DocumentsContract.buildDocumentUriUsingTree(tree, tf.docId);
                    t.folderObj = fobj;
                    t.counterIndex = 2;
                    if (tf.size < 0) {
                        try {
                            t.file = spoolUnknownSizeDocument(t.docUri, spoolFiles);
                            t.docUri = null;
                            t.size = t.file.length();
                            if (totalBytes[0] + t.size > MainActivity.MIGRATION_MAX_TOTAL) {
                                addMigrationSkipped(skippedArr, skippedCount, display, "打包总大小超过 120GB 上限");
                                fobj.put("truncated", true);
                                continue;
                            }
                        } catch (Throwable e) {
                            addMigrationSkipped(skippedArr, skippedCount, display, "无法读取文件：" + (e.getMessage() == null ? "" : e.getMessage()));
                            fobj.put("truncated", true);
                            continue;
                        }
                    }
                    tasks.add(t);
                    totalBytes[0] += Math.max(0, t.size);
                    counters[2]++;
                }
                folderArr.put(fobj);
            }

            // 3) 先检查缓存空间，避免写到一半才失败
            if (totalBytes[0] > 0) {
                long free = host.getCacheDir().getUsableSpace();
                long margin = 256L * 1024L * 1024L;
                if (free > 0 && free < totalBytes[0] + margin) {
                    throw new IOException("手机可用空间不足：生成迁移包至少需要 " + host.formatBytes(totalBytes[0] + margin)
                            + " 空闲空间，当前可用 " + host.formatBytes(free) + "。请清理空间后重试，或在电脑端完成打包");
                }
            }

            // 4) 流式写入 ZIP（ZIP64 自动启用；不再使用内存压缩大文件）
            writer = new MigrationZip.Writer(cacheFile);
            MigrationZip.EntryResult backupInfo = writer.addBytes("backup.json", backupJson.getBytes(StandardCharsets.UTF_8));
            long writtenTotal = 0;
            long lastNotify = 0;
            for (MigrationTask t : tasks) {
                InputStream in = null;
                try {
                    if (t.file != null) in = new FileInputStream(t.file);
                    else if (t.docUri != null) in = host.getContentResolver().openInputStream(t.docUri);
                    if (in == null) throw new IOException("无法打开文件");
                } catch (Throwable e) {
                    if (in != null) try { in.close(); } catch (Exception ignored) { }
                    addMigrationSkipped(skippedArr, skippedCount, t.displayPath, "无法打开文件：" + (e.getMessage() == null ? "" : e.getMessage()));
                    counters[t.counterIndex]--;
                    if (t.folderObj != null) t.folderObj.put("truncated", true);
                    continue;
                }
                MigrationZip.EntryResult er;
                try {
                    er = writer.addStream(t.zipPath, Math.max(0, t.size), in);
                } finally {
                    try { in.close(); } catch (Exception ignored) { }
                }
                JSONObject entry = new JSONObject();
                entry.put("path", t.zipPath);
                entry.put("size", er.size);
                entry.put("sha256", er.sha256);
                fileArr.put(entry);
                writtenTotal += er.size;
                if (t.folderObj != null) {
                    t.folderObj.put("files", t.folderObj.optInt("files", 0) + 1);
                    t.folderObj.put("bytes", t.folderObj.optLong("bytes", 0) + er.size);
                }
                long now = System.currentTimeMillis();
                if (now - lastNotify >= 400 || writtenTotal >= totalBytes[0]) {
                    lastNotify = now;
                    sendMigrationProgress("export", writtenTotal, totalBytes[0], t.zipPath);
                }
            }
            totalBytes[0] = writtenTotal;
            counts.put("mediaFiles", Math.max(0, counters[0]));
            counts.put("memoFiles", Math.max(0, counters[1]));
            counts.put("folderFiles", Math.max(0, counters[2]));
            counts.put("totalFiles", fileArr.length());
            counts.put("totalBytes", totalBytes[0]);
            String appVer = "unknown";
            long code = 0;
            try {
                PackageInfo pi = host.getPackageManager().getPackageInfo(host.getPackageName(), 0);
                appVer = pi.versionName == null ? "unknown" : pi.versionName;
                code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? pi.getLongVersionCode() : pi.versionCode;
            } catch (Throwable ignored) { }
            JSONObject manifest = new JSONObject();
            manifest.put("magic", MainActivity.MIGRATION_FORMAT);
            manifest.put("formatVersion", 1);
            manifest.put("app", "MenuApp");
            manifest.put("appVersion", appVer);
            manifest.put("versionCode", String.valueOf(code));
            manifest.put("platform", "android");
            manifest.put("exportedAt", isoNowUtc());
            manifest.put("archiveName", fileName);
            manifest.put("backupFile", "backup.json");
            JSONObject bobj = new JSONObject();
            bobj.put("path", "backup.json");
            bobj.put("size", backupInfo.size);
            bobj.put("sha256", backupInfo.sha256);
            manifest.put("backup", bobj);
            manifest.put("counts", counts);
            manifest.put("folders", folderArr);
            manifest.put("skippedCount", skippedCount[0]);
            manifest.put("skipped", skippedArr);
            JSONObject sm = new JSONObject();
            sm.put("schemaVersion", 2); sm.put("root", "menu-app"); sm.put("manifest", "manifest.json");
            sm.put("categories", new JSONArray(java.util.Arrays.asList(NativeStorageBrowser.CATEGORIES)));
            sm.put("subfolders", new JSONArray(java.util.Arrays.asList(NativeStorageBrowser.SUBFOLDERS)));
            manifest.put("storageManifest", sm);
            manifest.put("files", fileArr);
            writer.addBytes("manifest.json", manifest.toString().getBytes(StandardCharsets.UTF_8));
            writer.close();
            writer = null;
            sendMigrationProgress("export", totalBytes[0], totalBytes[0], "打包完成");

            long size = cacheFile.length();
            String savedName = fileName;
            String location = "下载目录";
            boolean saved = false;
            Uri backupTree = migrationFolderUri("backup");
            if (backupTree != null) {
                try {
                    writeFileToTreeRel(backupTree, fileName, cacheFile);
                    saved = true;
                    location = migrationFolderName("backup");
                } catch (Throwable e) {
                    Log.w("MenuApp", "save migration zip to backup folder failed: " + e);
                }
            }
            if (!saved) {
                try {
                    saveMigrationZipToDownloads(cacheFile, fileName);
                } catch (Throwable e) {
                    throw new IOException("无法保存迁移包：" + (e.getMessage() == null ? "写入下载目录失败（可能空间不足）" : e.getMessage()));
                }
                if (backupTree != null) location = "下载目录（备份文件夹写入失败，已改存下载）";
            }
            String skipReason = "";
            if (skippedCount[0] > 0) {
                StringBuilder sb = new StringBuilder();
                Set<String> seenReasons = new HashSet<String>();
                for (int i = 0; i < skippedArr.length() && seenReasons.size() < 2; i++) {
                    String r = skippedArr.optJSONObject(i) == null ? "" : skippedArr.optJSONObject(i).optString("reason", "");
                    if (!r.isEmpty() && !seenReasons.contains(r)) {
                        if (sb.length() > 0) sb.append("；");
                        seenReasons.add(r);
                        sb.append(r);
                    }
                }
                skipReason = sb.toString();
            }
            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("name", savedName);
            res.put("location", location);
            res.put("size", size);
            res.put("counts", counts);
            res.put("skippedCount", skippedCount[0]);
            res.put("skipReason", skipReason);
            return res.toString();
        } finally {
            if (writer != null) try { writer.close(); } catch (Exception ignored) { }
            try { if (cacheFile.exists()) cacheFile.delete(); } catch (Exception ignored) { }
            for (File f : spoolFiles) { try { if (f != null && f.exists()) f.delete(); } catch (Exception ignored) { } }
        }
    }

    void cleanupMigrationSession(MigrationSession sess) {
        if (sess == null) return;
        try { if (sess.source != null) sess.source.close(); } catch (Throwable ignored) { }
        try { if (sess.fis != null) sess.fis.close(); } catch (Throwable ignored) { }
        try { if (sess.dupPfd != null) sess.dupPfd.close(); } catch (Throwable ignored) { }
        try { if (sess.pfd != null) sess.pfd.close(); } catch (Throwable ignored) { }
        try { if (sess.tempFile != null && sess.tempFile.exists()) sess.tempFile.delete(); } catch (Throwable ignored) { }
    }

    void cleanupMigrationStaging(String token) {
        try {
            if (token == null || token.isEmpty()) return;
            MigrationSession sess = null;
            synchronized (migrationSessions) { sess = migrationSessions.remove(token); }
            if (sess != null) cleanupMigrationSession(sess);
            File dir = migrationStaging.remove(token);
            if (dir != null) host.deleteRecursive(dir);
            File alt = new File(host.getCacheDir(), "migration-import-" + token);
            if (alt.exists()) host.deleteRecursive(alt);
            File zipTmp = new File(host.getCacheDir(), "migration-import-" + token + ".zip");
            if (zipTmp.exists()) zipTmp.delete();
        } catch (Throwable ignored) { }
    }

    void cleanupOldMigrationStagingDirs() {
        try {
            long cutoff = System.currentTimeMillis() - 2L * 60L * 60L * 1000L;
            List<MigrationSession> oldSessions = new ArrayList<MigrationSession>();
            Set<String> activeFiles = new HashSet<String>();
            synchronized (migrationSessions) {
                for (MigrationSession s : migrationSessions.values()) {
                    if (s == null) continue;
                    if (s.createdAt < cutoff) oldSessions.add(s);
                    else if (s.tempFile != null) activeFiles.add(s.tempFile.getName());
                }
            }
            for (MigrationSession s : oldSessions) {
                synchronized (migrationSessions) { migrationSessions.remove(s.token); }
                cleanupMigrationSession(s);
            }
            File[] files = host.getCacheDir().listFiles();
            if (files == null) return;
            for (File f : files) {
                if (f == null) continue;
                String n = f.getName();
                if (!(n.startsWith("migration-import-") || n.startsWith("migration-export-") || n.startsWith("migration-unknown-"))) continue;
                if (activeFiles.contains(n)) continue;
                if (f.lastModified() < cutoff) host.deleteRecursive(f);
            }
        } catch (Throwable ignored) { }
    }

    void pickAndStageMigrationArchive(Uri uri) {
        String token = UUID.randomUUID().toString().replace("-", "");
        MigrationSession sess = new MigrationSession();
        sess.token = token;
        ParcelFileDescriptor pfd = null;
        FileInputStream fis = null;
        MigrationZip.RandomSource source = null;
        try {
            cleanupOldMigrationStagingDirs();
            pfd = host.getContentResolver().openFileDescriptor(uri, "r");
            if (pfd != null && pfd.getStatSize() > 0) {
                ParcelFileDescriptor dup = null;
                try {
                    dup = pfd.dup();
                    sess.dupPfd = dup;
                    fis = new FileInputStream(dup.getFileDescriptor());
                    source = new MigrationZip.ChannelSource(fis.getChannel());
                } catch (Throwable e) {
                    sess.dupPfd = null;
                    if (dup != null) try { dup.close(); } catch (Exception ignored) { }
                    if (fis != null) try { fis.close(); } catch (Exception ignored) { }
                    fis = null;
                    source = null;
                }
            }
            if (source == null) {
                // 某些网盘/内容提供器只给不可随机读取的流：流式复制到缓存文件后再解析（受可用空间限制）
                if (pfd != null) { try { pfd.close(); } catch (Exception ignored) { } pfd = null; }
                File tmp = new File(host.getCacheDir(), "migration-import-" + token + ".zip");
                InputStream bin = host.getContentResolver().openInputStream(uri);
                if (bin == null) throw new IOException("无法打开所选迁移包");
                FileOutputStream fos = new FileOutputStream(tmp);
                try {
                    byte[] buf = new byte[1024 * 1024]; int n;
                    while ((n = bin.read(buf)) > 0) fos.write(buf, 0, n);
                    fos.flush();
                } finally {
                    try { bin.close(); } catch (Exception ignored) { }
                    try { fos.close(); } catch (Exception ignored) { }
                }
                sess.tempFile = tmp;
                source = new MigrationZip.RafSource(new RandomAccessFile(tmp, "r"));
            }
            List<MigrationZip.EntryInfo> entriesList = MigrationZip.readCentral(source);
            Map<String, MigrationZip.EntryInfo> byName = new HashMap<String, MigrationZip.EntryInfo>();
            for (MigrationZip.EntryInfo ei : entriesList) {
                if (byName.put(ei.name, ei) != null) throw new IOException("迁移包目录存在重复条目");
            }
            MigrationZip.EntryInfo me = byName.get("manifest.json");
            MigrationZip.EntryInfo be = byName.get("backup.json");
            if (me == null || be == null) throw new IOException("不是 MenuApp 数据迁移包（缺少 manifest.json / backup.json）");
            JSONObject manifest = new JSONObject(new String(MigrationZip.readEntryBytes(source, me, 32L * 1024L * 1024L), StandardCharsets.UTF_8));
            if (!MainActivity.MIGRATION_FORMAT.equals(manifest.optString("magic", "")) || manifest.optInt("formatVersion", 0) != 1) {
                throw new IOException("迁移包格式版本不受支持");
            }
            String backupStr = new String(MigrationZip.readEntryBytes(source, be, 256L * 1024L * 1024L), StandardCharsets.UTF_8);
            JSONObject backupData = new JSONObject(backupStr);
            if (!"menu-full-backup".equals(backupData.optString("type", "")) || backupData.optJSONArray("dishes") == null) {
                throw new IOException("迁移包内备份数据无效");
            }
            JSONArray mfiles = manifest.optJSONArray("files");
            if (mfiles == null) throw new IOException("迁移包清单缺少文件列表");
            if (mfiles.length() > MainActivity.MIGRATION_MAX_FILES) throw new IOException("迁移包文件数量过多（超过 " + MainActivity.MIGRATION_MAX_FILES + " 个）");

            Map<String, Long> listedSize = new LinkedHashMap<String, Long>();
            Map<String, String> listedSha = new HashMap<String, String>();
            Set<String> kinds = new HashSet<String>(Arrays.asList(MainActivity.MIGRATION_FOLDER_KINDS));
            long listedTotal = 0;
            for (int i = 0; i < mfiles.length(); i++) {
                JSONObject fo = mfiles.getJSONObject(i);
                String p = fo.optString("path", "").replace('\\', '/');
                boolean valid = false;
                if (p.startsWith("files/media/")) {
                    valid = isSafeMigrationRel(p.substring(12));
                } else if (p.startsWith("files/memos/")) {
                    valid = isSafeMigrationRel(p.substring(12));
                } else if (p.startsWith("files/folders/")) {
                    String rest = p.substring(14);
                    int slash = rest.indexOf('/');
                    if (slash > 0) {
                        String kind = rest.substring(0, slash);
                        valid = kinds.contains(kind) && isSafeMigrationRel(rest.substring(slash + 1));
                    }
                }
                if (!valid) throw new IOException("迁移包包含不安全或未知路径");
                if (listedSize.containsKey(p)) throw new IOException("迁移包清单存在重复文件");
                long sz = fo.optLong("size", -1);
                if (sz < 0) throw new IOException("迁移包清单文件大小无效");
                listedSize.put(p, sz);
                listedSha.put(p, fo.optString("sha256", "").toLowerCase(Locale.US));
                listedTotal += sz;
                if (listedTotal > MainActivity.MIGRATION_MAX_TOTAL) throw new IOException("迁移包解压大小超过 120GB 上限");
            }
            for (Map.Entry<String, MigrationZip.EntryInfo> en : byName.entrySet()) {
                String n = en.getKey();
                if ("manifest.json".equals(n) || "backup.json".equals(n)) continue;
                Long sz = listedSize.get(n);
                if (sz == null) throw new IOException("迁移包包含清单外文件：" + n);
                if (en.getValue().usize != sz) throw new IOException("迁移包文件大小与清单不符：" + n);
            }
            for (String rel : listedSize.keySet()) {
                if (!byName.containsKey(rel)) throw new IOException("迁移包缺少清单文件：" + rel);
            }

            // v3.139 迁移磁盘预检：提交前先确认目标盘可容纳全部文件 + 64MB 工作余量，避免校验/恢复一半才失败
            long usableTarget = host.mediaDir != null ? host.mediaDir.getUsableSpace() : 0;
            long precheckNeed = listedTotal + 64L * 1024L * 1024L;
            if (usableTarget > 0 && usableTarget < precheckNeed) {
                throw new IOException("目标存储空间不足：迁移需要约 " + host.formatBytes(precheckNeed) + "，当前可用 " + host.formatBytes(usableTarget));
            }
            // 逐条流式校验（不把任何文件解到临时目录，100GB 也不会多占一份空间）
            final long[] processed = new long[]{0};
            final long[] lastNotify = new long[]{0};
            final long listedTotalFinal = listedTotal;
            final MigrationZip.RandomSource srcRef = source;
            for (Map.Entry<String, Long> en : listedSize.entrySet()) {
                final String rel = en.getKey();
                MigrationZip.EntryInfo ei = byName.get(rel);
                MigrationZip.EntryResult vr = MigrationZip.verifyEntry(srcRef, ei, new MigrationZip.Progress() {
                    public void onBytes(long n) {
                        processed[0] += n;
                        long now = System.currentTimeMillis();
                        if (now - lastNotify[0] >= 500) {
                            lastNotify[0] = now;
                            sendMigrationProgress("verify", processed[0], listedTotalFinal, "正在校验 " + rel);
                        }
                    }
                });
                if (vr.size != en.getValue() || !vr.sha256.equalsIgnoreCase(listedSha.get(rel))) {
                    throw new IOException("文件校验失败：" + rel);
                }
            }
            sendMigrationProgress("verify", listedTotal, listedTotal, "校验完成");

            sess.source = source;
            sess.pfd = pfd;
            sess.fis = fis;
            sess.entries = byName;
            sess.listedSize = listedSize;
            sess.listedSha = listedSha;
            sess.totalBytes = listedTotal;
            sess.manifest = manifest;
            sess.backupStr = backupStr;
            sess.createdAt = System.currentTimeMillis();
            synchronized (migrationSessions) { migrationSessions.put(token, sess); }

            JSONObject msum = new JSONObject();
            String[] keys = new String[]{"magic", "formatVersion", "appVersion", "platform", "exportedAt", "counts", "folders", "skippedCount"};
            for (String k : keys) if (manifest.has(k)) msum.put(k, manifest.get(k));
            JSONObject out = new JSONObject();
            out.put("ok", true);
            out.put("token", token);
            out.put("manifest", msum);
            out.put("totalBytes", listedTotal);
            host.notifyJsOnUi("onMigrationArchivePicked", out.toString(), backupStr);
        } catch (Throwable e) {
            try { if (source != null) source.close(); } catch (Throwable ignored) { }
            if (fis != null) try { fis.close(); } catch (Throwable ignored) { }
            try { if (sess.dupPfd != null) sess.dupPfd.close(); } catch (Throwable ignored) { }
            if (pfd != null) try { pfd.close(); } catch (Throwable ignored) { }
            if (sess.tempFile != null) { try { sess.tempFile.delete(); } catch (Throwable ignored) { } }
            host.notifyJsOnUi("onMigrationArchivePicked", migrationErrorJson(false, e.getMessage() == null ? "读取迁移包失败" : e.getMessage()), "");
        }
    }

    void copyFileReplace(File src, File dest) throws Exception {
        File parent = dest.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("无法创建目录");
        InputStream in = new FileInputStream(src);
        FileOutputStream out = new FileOutputStream(dest);
        try {
            byte[] buf = new byte[256 * 1024]; int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            out.flush();
        } finally {
            try { in.close(); } catch (Exception ignored) { }
            try { out.close(); } catch (Exception ignored) { }
        }
    }

    void restoreEntryToFile(MigrationSession sess, MigrationZip.EntryInfo ei, long expected, String expectedSha,
                                    File dest, MigrationZip.Progress progress) throws Exception {
        File parent = dest.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("无法创建目录");
        if (parent != null) {
            long usable = parent.getUsableSpace();
            long need = expected + 32L * 1024L * 1024L;
            if (usable > 0 && usable < need) throw new IOException("存储空间不足：需要 " + host.formatBytes(need) + "，可用 " + host.formatBytes(usable));
        }
        if (MigrationResume.matches(dest, expected, expectedSha)) {
            progress.onBytes(expected);
            return;
        }
        File tmp = new File(parent, ".menu-migrating-" + sess.token.substring(0, Math.min(8, sess.token.length())) + "-" + UUID.randomUUID().toString().substring(0, 6) + ".part");
        try {
            FileOutputStream fos = new FileOutputStream(tmp);
            MigrationZip.EntryResult r;
            try {
                r = MigrationZip.extractEntry(sess.source, ei, fos, progress);
                fos.flush();
            } finally { try { fos.close(); } catch (Exception ignored) { } }
            if (r.size != expected) throw new IOException("文件大小与清单不符");
            if (!r.sha256.equalsIgnoreCase(expectedSha)) throw new IOException("文件 SHA-256 校验失败");
            if (dest.exists() && !dest.delete()) {
                // 覆盖写入也可成功；继续尝试 rename
            }
            if (!tmp.renameTo(dest)) {
                copyFileReplace(tmp, dest);
                try { tmp.delete(); } catch (Exception ignored) { }
            }
        } catch (Throwable e) {
            try { if (tmp.exists()) tmp.delete(); } catch (Throwable ignored) { }
            throw e;
        }
    }

    void restoreEntryToTree(MigrationSession sess, MigrationZip.EntryInfo ei, long expected, String expectedSha,
                                    Uri tree, String rel, MigrationZip.Progress progress) throws Exception {
        OutputStream os = openTreeFileStream(tree, rel);
        MigrationZip.EntryResult r;
        try {
            r = MigrationZip.extractEntry(sess.source, ei, os, progress);
            os.flush();
        } finally { try { os.close(); } catch (Exception ignored) { } }
        if (r.size != expected) throw new IOException("文件大小与清单不符");
        if (!r.sha256.equalsIgnoreCase(expectedSha)) throw new IOException("文件 SHA-256 校验失败");
    }

    String commitMigrationArchiveInternal(String token) {
        MigrationSession sess = null;
        synchronized (migrationSessions) { sess = migrationSessions.remove(token); }
        if (sess == null) {
            return migrationErrorJson(false, "迁移暂存已失效，请重新选择迁移包");
        }
        int restoredMedia = 0, restoredMemos = 0, restoredFolderFiles = 0;
        JSONObject restoredFolders = new JSONObject();
        JSONArray fallbackFolders = new JSONArray();
        JSONArray errors = new JSONArray();
        Set<String> fallbackSet = new HashSet<String>();
        try {
            final long total = sess.totalBytes;
            final long[] done = new long[]{0};
            final long[] cur = new long[]{0};
            final long[] lastNotify = new long[]{System.currentTimeMillis()};
            for (Map.Entry<String, Long> en : sess.listedSize.entrySet()) {
                final String rel = en.getKey();
                final long expected = en.getValue();
                final String expectedSha = sess.listedSha.get(rel);
                final MigrationZip.EntryInfo ei = sess.entries.get(rel);
                cur[0] = 0;
                MigrationZip.Progress prog = new MigrationZip.Progress() {
                    public void onBytes(long n) {
                        cur[0] += n;
                        long now = System.currentTimeMillis();
                        if (now - lastNotify[0] >= 500) {
                            lastNotify[0] = now;
                            sendMigrationProgress("restore", done[0] + cur[0], total, rel);
                        }
                    }
                };
                try {
                    if (ei == null) throw new IOException("缺少文件条目");
                    if (rel.startsWith("files/media/")) {
                        String sub = rel.substring("files/media/".length());
                        if (!isSafeMigrationRel(sub)) throw new IOException("路径不合法");
                        File dest = new File(host.mediaDir, sub.replace('/', File.separatorChar));
                        if (!dest.getCanonicalPath().startsWith(host.mediaDir.getCanonicalPath() + File.separator)) throw new IOException("目标路径越界");
                        restoreEntryToFile(sess, ei, expected, expectedSha, dest, prog);
                        restoredMedia++;
                    } else if (rel.startsWith("files/memos/")) {
                        String sub = rel.substring("files/memos/".length());
                        if (!isSafeMigrationRel(sub)) throw new IOException("路径不合法");
                        File dest = new File(host.memoDir, sub.replace('/', File.separatorChar));
                        if (!dest.getCanonicalPath().startsWith(host.memoDir.getCanonicalPath() + File.separator)) throw new IOException("目标路径越界");
                        restoreEntryToFile(sess, ei, expected, expectedSha, dest, prog);
                        restoredMemos++;
                    } else if (rel.startsWith("files/folders/")) {
                        String rest = rel.substring("files/folders/".length());
                        int slash = rest.indexOf('/');
                        if (slash <= 0) throw new IOException("文件夹路径不合法");
                        String kind = rest.substring(0, slash);
                        String sub = rest.substring(slash + 1);
                        if (!isSafeMigrationRel(sub)) throw new IOException("文件夹路径不合法");
                        boolean ok = false;
                        Uri tree = migrationFolderUri(kind);
                        if (tree != null) {
                            try {
                                restoreEntryToTree(sess, ei, expected, expectedSha, tree, sub, prog);
                                ok = true;
                            } catch (Throwable te) {
                                Log.w("MenuApp", "migration restore to custom folder failed: " + kind + " / " + te);
                            }
                        }
                        if (!ok) {
                            File root = "memo".equals(kind) ? host.memoDir : new File(host.mediaDir, "migrated-folders/" + kind);
                            File dest = new File(root, sub.replace('/', File.separatorChar));
                            String rootCanon = root.getCanonicalPath();
                            if (!dest.getCanonicalPath().startsWith(rootCanon + File.separator)) throw new IOException("目标路径越界");
                            restoreEntryToFile(sess, ei, expected, expectedSha, dest, prog);
                            if (tree != null && fallbackSet.add(kind)) fallbackFolders.put(kind);
                        }
                        restoredFolderFiles++;
                        restoredFolders.put(kind, restoredFolders.optInt(kind, 0) + 1);
                    }
                    done[0] += expected;
                    cur[0] = 0;
                    long now = System.currentTimeMillis();
                    if (now - lastNotify[0] >= 400) {
                        lastNotify[0] = now;
                        sendMigrationProgress("restore", done[0], total, rel);
                    }
                } catch (Throwable e) {
                    cur[0] = 0;
                    if (errors.length() < 50) errors.put(rel + ": " + (e.getMessage() == null ? "写入失败" : e.getMessage()));
                }
            }
            sendMigrationProgress("restore", total, total, "恢复完成");
        } catch (Throwable e) {
            if (errors.length() < 50) errors.put(e.getMessage() == null ? "提交失败" : e.getMessage());
        } finally {
            cleanupMigrationSession(sess);
        }
        int totalRestored = restoredMedia + restoredMemos + restoredFolderFiles;
        boolean ok = errors.length() == 0 || totalRestored > 0;
        try {
            JSONObject res = new JSONObject();
            res.put("ok", ok);
            if (!ok) res.put("error", errors.optString(0, "迁移文件写入失败"));
            res.put("restoredMedia", restoredMedia);
            res.put("restoredMemos", restoredMemos);
            res.put("restoredFolderFiles", restoredFolderFiles);
            res.put("restoredFolders", restoredFolders);
            res.put("fallbackFolders", fallbackFolders);
            res.put("errors", errors);
            return res.toString();
        } catch (Throwable e) {
            return migrationErrorJson(false, "结果生成失败");
        }
    }

    String queryTreeName(Uri tree) {
        Cursor c = null;
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
            c = host.getContentResolver().query(doc,
                    new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                String name = c.getString(0);
                if (name != null && !name.isEmpty()) return name;
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        return "已选择文件夹";
    }

}
