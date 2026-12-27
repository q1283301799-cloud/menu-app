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
final class NativeAlarmManager {
    private final MainActivity host;
    private volatile MediaPlayer alarmPlayer;
    private volatile int alarmToken = 0;

    NativeAlarmManager(MainActivity host) { this.host = host; }

    void pickSystemAlarm() {
        Intent intent = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI,
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
        String existing = host.prefs.getString("alarm_uri", "");
        if (!existing.isEmpty()) {
            try {
                intent.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(existing));
            } catch (Exception ignored) {
            }
        }
        try {
            host.startActivityForResult(intent, MainActivity.REQ_RINGTONE);
        } catch (Exception e) {
            host.toast(host.getString(R.string.native_ring_picker_fail_fmt, String.valueOf(e.getMessage())));
        }
    }

    void pickAlarmFileInternal() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            host.startActivityForResult(intent, MainActivity.REQ_ALARM_FILE);
        } catch (Exception e) {
            host.toast(host.getString(R.string.native_audio_picker_fail_fmt, String.valueOf(e.getMessage())));
        }
    }

    void importAlarmFile(final Uri uri) {
        host.importDialog = ProgressDialog.show(host, host.getString(R.string.native_import_alarm), host.getString(R.string.native_copying_audio), true, false);
        new Thread(new Runnable() {
            public void run() {
                InputStream in = null;
                FileOutputStream out = null;
                try {
                    String display = host.queryDisplayName(uri);
                    String mime = host.getContentResolver().getType(uri);
                    String ext = audioExtension(display, mime);
                    File dest = new File(host.getFilesDir(), "alarm-sound" + ext);
                    in = host.getContentResolver().openInputStream(uri);
                    if (in == null) throw new IOException("无法读取音频");
                    out = new FileOutputStream(dest);
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    out.close();
                    out = null;
                    in.close();
                    in = null;
                    host.prefs.edit()
                            .putString("alarm_file", dest.getAbsolutePath())
                            .putString("alarm_name", display)
                            .remove("alarm_uri")
                            .apply();
                    final String name = display;
                    host.runOnUiThread(new Runnable() {
                        public void run() {
                            host.dismissImportDialog();
                            host.notifyJs("onAlarmSoundPicked", name);
                            host.toast(host.getString(R.string.native_alarm_set_fmt, name));
                        }
                    });
                } catch (final Exception e) {
                    host.runOnUiThread(new Runnable() {
                        public void run() {
                            host.dismissImportDialog();
                            host.toast(host.getString(R.string.native_alarm_import_fail_fmt, e.getMessage()));
                        }
                    });
                } finally {
                    try { if (in != null) in.close(); } catch (Exception ignored) { }
                    try { if (out != null) out.close(); } catch (Exception ignored) { }
                }
            }
        }).start();
    }

    String alarmTitle(Uri uri) {
        try {
            Ringtone ringtone = RingtoneManager.getRingtone(host, uri);
            if (ringtone != null) {
                String title = ringtone.getTitle(host);
                if (title != null && !title.isEmpty()) return title;
            }
        } catch (Exception ignored) {
        }
        return host.getString(R.string.native_system_ringtone);
    }

    String alarmName() {
        String name = host.prefs.getString("alarm_name", "");
        return name == null || name.isEmpty() ? host.getString(R.string.native_default_alarm) : name;
    }

    String audioExtension(String name, String mime) {
        if (name != null) {
            String lower = name.toLowerCase(Locale.US);
            for (String ext : new String[]{".mp3", ".ogg", ".wav", ".m4a", ".aac", ".flac"}) {
                if (lower.endsWith(ext)) return ext;
            }
        }
        if (mime != null) {
            if (mime.contains("mpeg")) return ".mp3";
            if (mime.contains("ogg")) return ".ogg";
            if (mime.contains("wav")) return ".wav";
            if (mime.contains("mp4") || mime.contains("m4a")) return ".m4a";
        }
        return ".mp3";
    }

    void playAlarmInternal() {
        stopAlarmInternal();
        final int token = ++alarmToken;
        new Thread(new Runnable() {
            public void run() {
                MediaPlayer mp = null;
                try {
                    mp = new MediaPlayer();
                    mp.setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build());
                    String file = host.prefs.getString("alarm_file", "");
                    String uri = host.prefs.getString("alarm_uri", "");
                    if (!file.isEmpty() && new File(file).isFile()) {
                        mp.setDataSource(file);
                    } else if (!uri.isEmpty()) {
                        mp.setDataSource(host, Uri.parse(uri));
                    } else {
                        mp.setDataSource(host,
                                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
                    }
                    mp.setLooping(true);
                    mp.prepare();
                    if (token != alarmToken) {
                        mp.release();
                        return;
                    }
                    mp.start();
                    alarmPlayer = mp;
                    // 循环响铃直到用户在页面上点「停止铃声」或 Activity 销毁
                } catch (final Exception e) {
                    if (mp != null) {
                        try { mp.release(); } catch (Exception ignored) { }
                    }
                    host.runOnUiThread(new Runnable() {
                        public void run() {
                            host.toast(host.getString(R.string.native_ring_play_fail_fmt, String.valueOf(e.getMessage())));
                        }
                    });
                }
            }
        }).start();
    }

    void stopAlarmInternal() {
        alarmToken++;
        host.alarmHandler.removeCallbacks(host.alarmStopRunnable);
        MediaPlayer mp = alarmPlayer;
        alarmPlayer = null;
        if (mp != null) {
            try {
                if (mp.isPlaying()) mp.stop();
            } catch (Exception ignored) {
            }
            try { mp.release(); } catch (Exception ignored) { }
        }
    }

    void clearAlarmInternal() {
        stopAlarmInternal();
        host.prefs.edit()
                .remove("alarm_uri")
                .remove("alarm_name")
                .remove("alarm_file")
                .apply();
    }

}
