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
final class NativeP2PManager {
    private final MainActivity host;

    NativeP2PManager(MainActivity host) { this.host = host; }

    void openMagnetInternal(String magnet) {
        String value = magnet == null ? "" : magnet.trim();
        String lower = value.toLowerCase(Locale.ROOT);
        if (value.length() < 20 || !lower.startsWith("magnet:?") || !lower.contains("xt=urn:btih:")) {
            host.toast(host.getString(R.string.native_magnet_invalid));
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(value));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            host.startActivity(Intent.createChooser(intent, host.getString(R.string.native_choose_bt_downloader)));
        } catch (Exception e) {
            host.copyToClipboard(host.getString(R.string.native_magnet_link), value);
            host.toast(host.getString(R.string.native_no_bt_downloader_magnet_copied));
        }
    }

    void openTorrentUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/x-bittorrent");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            host.startActivity(Intent.createChooser(intent, host.getString(R.string.native_choose_bt_downloader)));
        } catch (Exception e) {
            host.toast(host.getString(R.string.native_no_bt_downloader_torrent));
        }
    }

    void importTorrentForP2P(final Uri uri) {
        host.toast(host.getString(R.string.native_reading_torrent));
        new Thread(new Runnable() {
            public void run() {
                InputStream in = null;
                FileOutputStream out = null;
                File temp = null;
                try {
                    temp = new File(host.getCacheDir(), "p2p_" + UUID.randomUUID().toString() + ".torrent");
                    in = host.getContentResolver().openInputStream(uri);
                    if (in == null) throw new IOException("无法打开种子文件");
                    out = new FileOutputStream(temp);
                    byte[] buf = new byte[32 * 1024];
                    long total = 0;
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > 12 * 1024 * 1024) throw new IOException("种子文件超过 12MB");
                        out.write(buf, 0, n);
                    }
                    out.close();
                    out = null;
                    in.close();
                    in = null;
                    final P2PService.LocalBinder binder = host.p2pBinder;
                    if (binder == null) throw new IOException("P2P 服务未就绪");
                    binder.startTorrent(temp, host.queryDisplayName(uri));
                } catch (final Throwable e) {
                    host.runOnUiThread(new Runnable() {
                        public void run() {
                            host.toast(host.getString(R.string.native_torrent_read_fail_fmt, e.getMessage() == null ? host.getString(R.string.native_unknown_error) : e.getMessage()));
                        }
                    });
                } finally {
                    try { if (in != null) in.close(); } catch (Exception ignored) { }
                    try { if (out != null) out.close(); } catch (Exception ignored) { }
                }
            }
        }, "p2p-torrent-copy").start();
    }

}
