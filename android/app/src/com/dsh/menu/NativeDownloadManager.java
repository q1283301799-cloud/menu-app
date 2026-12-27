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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;

/** v3.146 从 MainActivity 拆出的数据迁移打包/恢复管理器（约 1000 行）。 */
final class NativeDownloadManager {
    /* v3.154 复用线程池：顶层下载最多 2 个并发，分段 worker 共享最多 4 个并发，避免每任务/每分段无限 new Thread。 */
    private static final ExecutorService DOWNLOAD_POOL = Executors.newFixedThreadPool(2);
    private static final ExecutorService SEGMENT_POOL = Executors.newFixedThreadPool(4);
    private final MainActivity host;
    private final List<HttpURLConnection> activeDownloads = Collections.synchronizedList(new ArrayList<HttpURLConnection>());
    private volatile boolean downloadCancelled = false;
    private volatile long lastDownloadNotify = 0;

    NativeDownloadManager(MainActivity host) { this.host = host; }

    /** 取消当前下载：标记取消并断开所有活动连接。 */
    void cancel() {
        downloadCancelled = true;
        synchronized (activeDownloads) {
            for (HttpURLConnection conn : activeDownloads) {
                try { conn.disconnect(); } catch (Exception ignored) { }
            }
            activeDownloads.clear();
        }
    }

    DownloadProbe probeDownload(String url) {
        DownloadProbe probe = new DownloadProbe();
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);
            conn.setRequestProperty("User-Agent", "MenuApp/2.6");
            conn.setRequestProperty("Accept-Encoding", "identity");
            conn.setRequestProperty("Range", "bytes=0-0");
            activeDownloads.add(conn);
            int code = conn.getResponseCode();
            if (code == 206) {
                String cr = conn.getHeaderField("Content-Range");
                if (cr != null && cr.lastIndexOf('/') >= 0) {
                    probe.size = Long.parseLong(cr.substring(cr.lastIndexOf('/') + 1).trim());
                    probe.range = probe.size > 0;
                }
            } else if (code == 200) {
                probe.size = conn.getContentLengthLong();
            }
        } catch (Exception e) { Log.w("MenuDownload", "probe failed: " + url, e);
        } finally {
            if (conn != null) { conn.disconnect(); activeDownloads.remove(conn); }
        }
        return probe;
    }

    void downloadFileInternal(final String url, final String name, final int threads) {
        if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
            notifyDownload(false, "", "", host.getString(R.string.native_download_http_only));
            return;
        }
        downloadCancelled = false;
        lastDownloadNotify = 0;
        try { DownloadService.start(host, name == null ? host.getString(R.string.common_file) : name); } catch (Throwable ignored) { Log.w("MenuDownload", "start DownloadService failed", ignored); }
        final int count = Math.max(1, Math.min(8, threads));
        final String safe = host.sanitizeFileName(
                (name == null || name.trim().isEmpty()) ? downloadNameFromUrl(url) : name,
                ".bin");
        DOWNLOAD_POOL.execute(new Runnable() {
            public void run() {
                File temp = null;
                try {
                    DownloadProbe probe = probeDownload(url);
                    temp = new File(host.getCacheDir(), "download_" + UUID.randomUUID().toString() + ".tmp");
                    boolean segmented = probe.range && probe.size > 1024 * 1024 && count > 1;
                    if (segmented) {
                        try {
                            downloadSegmented(url, temp, probe.size, count);
                        } catch (Exception e) {
                            if (downloadCancelled) throw e;
                            // 服务器不支持并发 Range 时回退单线程
                            if (temp.exists()) temp.delete();
                            downloadSingle(url, temp, probe.size);
                        }
                    } else {
                        downloadSingle(url, temp, probe.size);
                    }
                    if (downloadCancelled) throw new IOException("已取消");
                    String path = saveDownloadedFile(temp, safe);
                    temp = null;
                    notifyDownload(true, path, safe, "");
                } catch (Exception e) {
                    String message = downloadCancelled ? host.getString(R.string.native_p2p_cancelled) : (e.getMessage() == null ? host.getString(R.string.native_download_failed) : e.getMessage());
                    notifyDownload(false, "", safe, message);
                } finally {
                    if (temp != null) temp.delete();
                    try { DownloadService.stop(host); } catch (Throwable ignored) { Log.w("MenuDownload", "stop DownloadService failed", ignored); }
                }
            }
        });
    }

    void downloadSingle(String url, File temp, long expectedSize) throws IOException {
        HttpURLConnection conn = null;
        InputStream in = null;
        FileOutputStream out = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(30000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "MenuApp/2.6");
            conn.setRequestProperty("Accept-Encoding", "identity");
            activeDownloads.add(conn);
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) throw new IOException("HTTP " + code);
            long total = expectedSize > 0 ? expectedSize : conn.getContentLengthLong();
            in = new BufferedInputStream(conn.getInputStream());
            out = new FileOutputStream(temp);
            byte[] buf = new byte[64 * 1024];
            int n;
            long done = 0;
            while ((n = in.read(buf)) > 0) {
                if (downloadCancelled) throw new IOException("已取消");
                out.write(buf, 0, n);
                done += n;
                notifyDownloadProgress(done, total);
            }
            out.flush();
            notifyDownloadProgress(total > 0 ? total : done, total > 0 ? total : done);
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) { }
            try { if (out != null) out.close(); } catch (Exception ignored) { }
            if (conn != null) { conn.disconnect(); activeDownloads.remove(conn); }
        }
    }

    void downloadSegmented(final String url, final File temp, final long size, final int count) throws Exception {
        RandomAccessFile raf = new RandomAccessFile(temp, "rw");
        raf.setLength(size);
        raf.close();

        final AtomicLong done = new AtomicLong(0);
        final AtomicReference<String> error = new AtomicReference<>();
        List<java.util.concurrent.Future<?>> workers = new ArrayList<>();
        long part = Math.max(1, size / count);

        for (int i = 0; i < count; i++) {
            final long start = i * part;
            final long end = (i == count - 1) ? size - 1 : Math.min(size - 1, (i + 1) * part - 1);
            if (start >= size) break;
            java.util.concurrent.Future<?> worker = SEGMENT_POOL.submit(new Runnable() {
                public void run() {
                    HttpURLConnection conn = null;
                    RandomAccessFile out = null;
                    InputStream in = null;
                    try {
                        conn = (HttpURLConnection) new URL(url).openConnection();
                        conn.setInstanceFollowRedirects(true);
                        conn.setConnectTimeout(30000);
                        conn.setReadTimeout(60000);
                        conn.setRequestProperty("User-Agent", "MenuApp/2.6");
                        conn.setRequestProperty("Accept-Encoding", "identity");
                        conn.setRequestProperty("Range", "bytes=" + start + "-" + end);
                        activeDownloads.add(conn);
                        int code = conn.getResponseCode();
                        if (code != 206) throw new IOException("服务器不支持分段下载 (HTTP " + code + ")");
                        out = new RandomAccessFile(temp, "rw");
                        out.seek(start);
                        in = new BufferedInputStream(conn.getInputStream());
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            if (downloadCancelled) throw new IOException("已取消");
                            out.write(buf, 0, n);
                            notifyDownloadProgress(done.addAndGet(n), size);
                        }
                    } catch (Exception e) {
                        if (!downloadCancelled) error.compareAndSet(null, e.getMessage());
                    } finally {
                        try { if (in != null) in.close(); } catch (Exception ignored) { }
                        try { if (out != null) out.close(); } catch (Exception ignored) { }
                        if (conn != null) { conn.disconnect(); activeDownloads.remove(conn); }
                    }
                }
            });
            workers.add(worker);
        }

        for (java.util.concurrent.Future<?> worker : workers) { try { worker.get(); } catch (Exception ex) { if (!downloadCancelled) error.compareAndSet(null, ex.getMessage()); } }
        if (downloadCancelled) throw new IOException("已取消");
        if (error.get() != null) throw new IOException(error.get());
        if (done.get() < size) throw new IOException("分段下载不完整");
        notifyDownloadProgress(size, size);
    }

    String saveDownloadedFile(File temp, String safe) throws IOException {
        String folderUri = host.prefs.getString("folder_download", "");
        if (!folderUri.isEmpty()) {
            host.copyFileToTree(Uri.parse(folderUri), safe, temp);
            return host.prefs.getString("folder_name_download", host.getString(R.string.native_selected_folder)) + "/" + safe;
        }
        File dir;
        if (host.storage != null) dir = host.storage.downloadsDir;
        else {
            File base = host.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (base == null) base = host.getFilesDir();
            dir = new File(base, "menu-downloads");
        }
        if (!dir.exists()) dir.mkdirs();
        File dest = new File(dir, safe);
        if (!temp.renameTo(dest)) {
            FileInputStream fin = new FileInputStream(temp);
            FileOutputStream fout = new FileOutputStream(dest);
            byte[] copy = new byte[64 * 1024];
            int m;
            while ((m = fin.read(copy)) > 0) fout.write(copy, 0, m);
            fin.close();
            fout.close();
        }
        return dest.getAbsolutePath();
    }

    void notifyDownloadProgress(long done, long total) {
        long now = System.currentTimeMillis();
        if (now - lastDownloadNotify < 350 && done < total) return;
        lastDownloadNotify = now;
        final String d = String.valueOf(done);
        final String t = String.valueOf(total);
        final String p = String.valueOf(total > 0 ? Math.min(100, done * 100 / total) : 0);
        host.runOnUiThread(new Runnable() {
            public void run() {
                host.notifyJs("onNativeDownloadProgress", d, t, p);
            }
        });
    }

    String downloadNameFromUrl(String url) {
        try {
            String path = new URL(url).getPath();
            String name = path.substring(path.lastIndexOf('/') + 1);
            name = URLDecoder.decode(name, "UTF-8");
            if (name == null || name.trim().isEmpty()) name = "download_" + System.currentTimeMillis() + ".bin";
            return name;
        } catch (Exception e) {
            return "download_" + System.currentTimeMillis() + ".bin";
        }
    }

    void notifyDownload(final boolean ok, final String path, final String name, final String error) {
        host.runOnUiThread(new Runnable() {
            public void run() {
                host.notifyJs("onNativeDownloadDone",
                        ok ? "1" : "0", path == null ? "" : path,
                        name == null ? "" : name, error == null ? "" : error);
            }
        });
    }

}
