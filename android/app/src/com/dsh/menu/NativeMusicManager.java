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
final class NativeMusicManager {
    private final MainActivity host;
    private volatile boolean musicImportCancelled = false;

    NativeMusicManager(MainActivity host) { this.host = host; }

    void cancelImport() { musicImportCancelled = true; }

    void importMusicFolder(final Uri treeUri) {
        try {
            musicImportCancelled = false;
            notifyMusicProgress(0, "");
            if (host.mediaDir == null) {
                File base = host.getExternalFilesDir(Environment.DIRECTORY_MUSIC);
                if (base == null) base = host.getFilesDir();
                host.mediaDir = new File(base, "menu-media");
            }
            File outDir = host.storage != null ? host.storage.musicDir : new File(host.mediaDir, "music");
            if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("无法创建音乐目录");
            JSONArray result = new JSONArray();
            String rootId = DocumentsContract.getTreeDocumentId(treeUri);
            scanMusicChildren(treeUri, rootId, 0, outDir, result, new HashSet<String>());
            if (musicImportCancelled) {
                host.notifyJsOnUi("onNativeMusicImportCancelled", "");
            } else {
                final String json = result.toString();
                host.notifyJsOnUi("onNativeMusicFolderImported", json);
            }
        } catch (final Throwable e) {
            host.runOnUiThread(new Runnable() {
                public void run() {
                    host.toast(host.getString(R.string.native_music_read_fail_fmt, e.getMessage() == null ? host.getString(R.string.native_unknown_error) : e.getMessage()));
                }
            });
        }
    }

    void notifyMusicProgress(final int count, final String name) {
        host.notifyJsOnUi("onNativeMusicImportProgress", String.valueOf(count), name == null ? "" : name);
    }

    void scanMusicChildren(Uri treeUri, String parentId, int depth, File outDir,
                                   JSONArray result, Set<String> seen) {
        if (depth > 2 || result.length() >= 100 || parentId == null || seen.contains(parentId)) return;
        seen.add(parentId);
        Cursor cursor = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId);
            cursor = host.getContentResolver().query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE
            }, null, null, null);
            if (cursor == null) return;
            while (cursor.moveToNext() && result.length() < 100 && !musicImportCancelled) {
                String docId = cursor.getString(0);
                String name = cursor.getString(1);
                String mime = cursor.getString(2);
                long size = cursor.getLong(3);
                if (docId == null || name == null) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    scanMusicChildren(treeUri, docId, depth + 1, outDir, result, seen);
                    if (musicImportCancelled) break;
                    continue;
                }
                if (!host.isAudioFile(name, mime)) continue;
                if (size > 30L * 1024 * 1024) continue;
                if (musicImportCancelled) break;
                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                String ext = host.importMusicExtensionOf(name);
                if (ext.isEmpty()) continue;
                String outName = UUID.randomUUID().toString().replace("-", "") + "." + ext;
                File target = new File(outDir, outName);
                InputStream in = host.getContentResolver().openInputStream(docUri);
                if (in == null) continue;
                FileOutputStream out = new FileOutputStream(target);
                byte[] buf = new byte[32768];
                int n;
                long total = 0;
                while ((n = in.read(buf)) > 0) {
                    if (musicImportCancelled) break;
                    total += n;
                    if (total > 30L * 1024 * 1024) throw new IOException("单文件超过 30MB");
                    out.write(buf, 0, n);
                }
                in.close();
                out.close();
                if (musicImportCancelled || target.length() == 0) {
                    target.delete();
                    break;
                }
                JSONObject item = new JSONObject();
                item.put("name", name);
                item.put("url", "/media/music/" + outName);
                item.put("format", ext);
                item.put("size", target.length());
                result.put(item);
                notifyMusicProgress(result.length(), name);
            }
        } catch (Throwable ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
    }

}
