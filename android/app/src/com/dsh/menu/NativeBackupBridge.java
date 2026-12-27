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
final class NativeBackupBridge {
    private final MainActivity host;

    NativeBackupBridge(MainActivity host) { this.host = host; }

        public void saveBackupToDocument(final String json, final String name) {
            try {
                host.pendingCloudBackupBytes = (json == null ? "{}" : json).getBytes("UTF-8");
                host.pendingCloudBackupName = name == null ? "menu-backup.json" : name;
                host.runOnUiThread(new Runnable() { public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        i.addCategory(Intent.CATEGORY_OPENABLE);
                        i.setType("application/json");
                        i.putExtra(Intent.EXTRA_TITLE, host.pendingCloudBackupName);
                        host.startActivityForResult(i, MainActivity.REQ_CLOUD_BACKUP);
                    } catch (Throwable e) { host.notifyJs("onCloudBackupError", host.getString(R.string.native_file_picker_open_fail)); }
                }});
            } catch (Throwable e) { host.notifyJs("onCloudBackupError", host.getString(R.string.native_backup_encode_failed)); }
        }

        public void shareBackupToCloud(final String json, final String name, final String target) {
            new Thread(new Runnable() { public void run() {
                try {
                    File f = BackupFileProvider.file(host);
                    java.io.FileOutputStream fos = new java.io.FileOutputStream(f);
                    fos.write((json == null ? "{}" : json).getBytes("UTF-8"));
                    fos.close();
                    Uri uri = Uri.parse("content://" + BackupFileProvider.AUTHORITY + "/" + BackupFileProvider.FILE_NAME);
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("application/json");
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.putExtra(Intent.EXTRA_SUBJECT, name == null ? host.getString(R.string.native_backup_share_subject) : name);
                    send.putExtra(Intent.EXTRA_TEXT, host.getString(R.string.native_backup_file_title));
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    final Intent finalSend = send;
                    host.runOnUiThread(new Runnable() { public void run() {
                        try {
                            String[] candidates;
                            if ("baidu".equals(target)) candidates = new String[]{"com.baidu.netdisk", "com.baidu.netdisk.lite"};
                            else if ("quark".equals(target)) candidates = new String[]{"com.quark.browser", "com.quark.quark", "com.quark.browser.lite"};
                            else candidates = new String[]{};
                            for (String pkg : candidates) {
                                try {
                                    Intent direct = new Intent(finalSend);
                                    direct.setPackage(pkg);
                                    host.startActivity(direct);
                                    host.notifyJs("onCloudBackupShared", target);
                                    return;
                                } catch (Throwable ignored) { Log.w("MenuBackup", "direct share failed: " + pkg, ignored); }
                            }
                            Intent chooser = Intent.createChooser(finalSend, host.getString(R.string.native_backup_share_chooser));
                            host.startActivity(chooser);
                            host.notifyJs("onCloudBackupShared", "chooser");
                        } catch (Throwable e) { host.notifyJs("onCloudBackupError", host.getString(R.string.native_no_share_app)); }
                    }});
                } catch (Throwable e) { host.notifyJs("onCloudBackupError", host.getString(R.string.native_backup_file_failed)); }
            }}).start();
        }

        public void chooseRestoreTree() {
            host.runOnUiThread(new Runnable() { public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    host.startActivityForResult(i, MainActivity.REQ_RESTORE_TREE);
                } catch (Throwable e) { host.notifyJs("onRestoreTreePicked", ""); }
            }});
        }

        public String getRestoreTreeName() {
            return host.prefs.getString("restore_tree_name", "");
        }

        public String getRestoreTreeUri() {
            return host.prefs.getString("restore_tree_uri", "");
        }

        public void clearRestoreTree() {
            String uri = host.prefs.getString("restore_tree_uri", "");
            try {
                if (!uri.isEmpty()) host.getContentResolver().releasePersistableUriPermission(Uri.parse(uri),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (Throwable ignored) { Log.w("MenuBackup", "release restore tree permission failed", ignored); }
            host.prefs.edit().remove("restore_tree_uri").remove("restore_tree_name").apply();
        }

        String findChildDoc(Uri tree, String parentDocId, String name, boolean wantDir) {
            try {
                Uri children = android.provider.DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentDocId);
                android.database.Cursor c = host.getContentResolver().query(children, new String[]{
                        android.provider.DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        android.provider.DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        android.provider.DocumentsContract.Document.COLUMN_MIME_TYPE}, null, null, null);
                if (c != null) {
                    while (c.moveToNext()) {
                        String n = c.getString(1);
                        String mime = c.getString(2);
                        boolean isDir = android.provider.DocumentsContract.Document.MIME_TYPE_DIR.equals(mime);
                        if (name.equals(n) && (!wantDir || isDir)) { String id = c.getString(0); c.close(); return id; }
                    }
                    c.close();
                }
            } catch (Throwable ignored) { Log.w("MenuBackup", "find child document failed", ignored); }
            return null;
        }

        boolean writeToRestoreTree(String relativePath, String base64) {
            try {
                String treeStr = host.prefs.getString("restore_tree_uri", "");
                if (treeStr.isEmpty()) return false;
                Uri tree = Uri.parse(treeStr);
                if (!"content".equals(tree.getScheme())) return false;
                String[] parts = relativePath.replace('\\', '/').split("/");
                if (parts.length == 0 || parts.length > 8) return false;
                for (String part : parts) {
                    if (part.isEmpty() || part.equals(".") || part.equals("..") || part.contains("\\")) return false;
                }
                String parentId = android.provider.DocumentsContract.getTreeDocumentId(tree);
                String safeName = parts[parts.length - 1];
                for (int i = 0; i < parts.length - 1; i++) {
                    String dir = parts[i];
                    String found = findChildDoc(tree, parentId, dir, true);
                    if (found == null) {
                        Uri parent = android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
                        Uri created = android.provider.DocumentsContract.createDocument(host.getContentResolver(), parent,
                                android.provider.DocumentsContract.Document.MIME_TYPE_DIR, dir);
                        if (created == null) return false;
                        found = android.provider.DocumentsContract.getDocumentId(created);
                    }
                    if (found == null) return false;
                    parentId = found;
                }
                Uri parentUri = android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
                String old = findChildDoc(tree, parentId, safeName, false);
                if (old != null) {
                    try { android.provider.DocumentsContract.deleteDocument(host.getContentResolver(),
                            android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, old)); } catch (Throwable ignored) { Log.w("MenuBackup", "delete existing restore doc failed", ignored); }
                }
                byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                if (bytes.length <= 0 || bytes.length > 20 * 1024 * 1024) return false;
                String mime = safeName.toLowerCase().endsWith(".png") ? "image/png" : safeName.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
                Uri file = android.provider.DocumentsContract.createDocument(host.getContentResolver(), parentUri, mime, safeName);
                if (file == null) return false;
                java.io.OutputStream os = host.getContentResolver().openOutputStream(file);
                if (os == null) return false;
                os.write(bytes); os.flush(); os.close();
                return true;
            } catch (Throwable e) { return false; }
        }

        public boolean saveRestoreFile(final String relativePath, final String base64) {
            return writeToRestoreTree(relativePath, base64);
        }

        public boolean restoreMediaFile(final String folder, final String name, final String base64) {
            try {
                if (host.mediaRestore == null) host.mediaRestore = new NativeMediaRestore(host.mediaDir);
                return host.mediaRestore.restoreMedia(folder, name, base64, false);
            } catch (Throwable e) { return false; }
        }

        public boolean restoreImageFile(final String name, final String base64) {
            try {
                if (host.mediaRestore == null) host.mediaRestore = new NativeMediaRestore(host.mediaDir);
                return host.mediaRestore.restoreMedia("images", name, base64, true);
            } catch (Throwable e) { return false; }
        }

        public boolean beginMediaRestore() {
            try {
                if (host.mediaRestore == null) host.mediaRestore = new NativeMediaRestore(host.mediaDir);
                return host.mediaRestore.begin();
            } catch (Throwable e) { return false; }
        }

        public boolean commitMediaRestore() {
            try { return host.mediaRestore != null && host.mediaRestore.commit(); } catch (Throwable e) { return false; }
        }

        public boolean rollbackMediaRestore() {
            try { return host.mediaRestore != null && host.mediaRestore.rollback(); } catch (Throwable e) { return false; }
        }

        public String getMediaRestoreStatus() {
            try {
                JSONObject o = new JSONObject();
                o.put("active", host.mediaRestore != null && host.mediaRestore.isActive());
                o.put("committing", host.mediaRestore != null && host.mediaRestore.isCommitting());
                return o.toString();
            } catch (Throwable e) { return "{}"; }
        }

        public String createNativeTask(String type, long timeoutMs) {
            try { return host.taskManager == null ? "" : host.taskManager.startTask(type, timeoutMs); } catch (Throwable e) { return ""; }
        }

        public boolean completeNativeTask(String id, boolean ok, String payload) {
            try { return host.taskManager != null && host.taskManager.complete(id, ok, payload); } catch (Throwable e) { return false; }
        }

        public boolean failNativeTask(String id, String message) {
            try { return host.taskManager != null && host.taskManager.complete(id, false, message); } catch (Throwable e) { return false; }
        }

        public boolean cancelNativeTask(String id) {
            try { return host.taskManager != null && host.taskManager.cancel(id); } catch (Throwable e) { return false; }
        }

        public String getNativeTask(String id) {
            try { return host.taskManager == null ? "{}" : host.taskManager.getTaskJson(id); } catch (Throwable e) { return "{}"; }
        }

        public String getNativeTaskStats() {
            try { return host.taskManager == null ? "{}" : host.taskManager.snapshotJson(); } catch (Throwable e) { return "{}"; }
        }

        public void saveWallPhotoTask(final String taskId, final String dataUrl) {
            new Thread(new Runnable() {
                public void run() {
                    String url = "";
                    boolean ok = false;
                    try {
                        int comma = dataUrl == null ? -1 : dataUrl.indexOf(',');
                        if (comma < 0) throw new IllegalArgumentException("无效图片");
                        byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                        if (bytes.length > 8 * 1024 * 1024) throw new IllegalArgumentException("图片太大");
                        if (host.imagesDir == null || (!host.imagesDir.exists() && !host.imagesDir.mkdirs())) throw new IllegalArgumentException("图片目录不可用");
                        String stored = "wall_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6) + ".jpg";
                        File dir = new File(host.imagesDir, "wall"); if (!dir.exists()) dir.mkdirs();
                        File out = new File(dir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes); fos.close();
                        url = host.mediaUrl("images/wall/" + stored);
                        ok = true;
                    } catch (Throwable e) { url = String.valueOf(e.getMessage()); }
                    if (host.taskManager != null) host.taskManager.complete(taskId, ok, url);
                }
            }).start();
        }

        public void saveDiaryPhotoTask(final String taskId, final String dataUrl) {
            new Thread(new Runnable() {
                public void run() {
                    String url = "";
                    boolean ok = false;
                    try {
                        int comma = dataUrl == null ? -1 : dataUrl.indexOf(',');
                        if (comma < 0) throw new IllegalArgumentException("无效照片");
                        byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                        if (bytes.length > 8 * 1024 * 1024) throw new IllegalArgumentException("照片太大");
                        if (host.imagesDir == null || (!host.imagesDir.exists() && !host.imagesDir.mkdirs())) throw new IllegalArgumentException("图片目录不可用");
                        String stored = "diary_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6) + ".jpg";
                        File dir = new File(host.imagesDir, "diary"); if (!dir.exists()) dir.mkdirs();
                        File out = new File(dir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes); fos.close();
                        url = host.mediaUrl("images/diary/" + stored);
                        ok = true;
                    } catch (Throwable e) { url = String.valueOf(e.getMessage()); }
                    if (host.taskManager != null) host.taskManager.complete(taskId, ok, url);
                }
            }).start();
        }

}
