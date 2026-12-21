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

public class MainActivity extends Activity {

    private static final int REQ_FILE = 1001;
    private static final int REQ_DIR = 1002;
    private static final int REQ_VIDEO = 1003;
    private static final int REQ_RINGTONE = 1004;
    private static final int REQ_ALARM_FILE = 1005;
    private static final int REQ_IMAGE = 1006;
    private static final int REQ_TORRENT = 1007;
    private static final int REQ_LOCATION = 1008;
    private static final int REQ_AUDIO = 1009;
    private static final int REQ_NOTIFY = 1009;
    private static final int REQ_MUSIC_FOLDER = 1010;
    private static final int REQ_CLOUD_BACKUP = 1011;
    private static final int REQ_RESTORE_TREE = 1012;
    private byte[] pendingCloudBackupBytes = null;
    private String pendingCloudBackupName = null;
    private static final int REQ_FONT_FOLDER = 1011;
    private static final int REQ_PDF_BOOK = 1012;
    private static final int REQ_MIGRATION_IMPORT = 1020;
    // v3.132: 成果墙专用原生选图请求码（1007 已被 REQ_TORRENT 占用，不能复用）
    private static final int REQ_WALL_IMAGE = 1021;
    private final Map<String, File> migrationStaging = Collections.synchronizedMap(new HashMap<String, File>());
    private final Map<String, MigrationSession> migrationSessions = Collections.synchronizedMap(new HashMap<String, MigrationSession>());
    private volatile boolean musicImportCancelled = false;
    private volatile boolean fontScanning = false;
    private volatile boolean pdfBookCancelled = false;
    private static final String PREFS = "menu_prefs";
    private static final String DOWNLOADS_ROOT_URI =
            "content://com.android.providers.downloads.documents/root/downloads";

    private WebView web;
    private LocalServer server;
    private android.speech.tts.TextToSpeech tts;
    private android.speech.SpeechRecognizer speechRecognizer;
    private boolean voicePermissionAsked = false;
    private android.media.AudioManager audioManager;
    private android.content.BroadcastReceiver volumeReceiver;
    private ValueCallback<Uri[]> filePathCallback;
    private SharedPreferences prefs;
    private Bridge bridge;
    private P2PService.LocalBinder p2pBinder;
    private boolean p2pBound = false;
    /** 用户因缺少「安装未知应用」权限被带去系统设置后，授权返回时自动继续安装已校验的 APK */
    private boolean pendingUpdateInstall = false;
    private SensorManager sensorManager;
    private Sensor accelerometer;
    private Sensor magnetometer;
    private final float[] gravityValues = new float[3];
    private final float[] magneticValues = new float[3];
    private boolean compassRunning = false;
    private long lastCompassNotify = 0;
    private LocationManager locationManager;
    private LocationListener locationListener;
    private boolean altimeterRunning = false;
    private long altitudeStartAt = 0;
    private long altitudeLastFixAt = 0;
    private boolean altitudeFixed = false;
    private int altitudeSats = 0;
    private int altitudeSatsUsed = 0;
    private String altitudeProvider = "";
    private final Handler altitudeHandler = new Handler(Looper.getMainLooper());
    private Runnable altitudeTicker = null;
    private GnssStatus.Callback gnssCallback = null;
    private Sensor pressureSensor = null;
    private final SensorEventListener pressureListener = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent event) {
            try {
                if (event.sensor.getType() == Sensor.TYPE_PRESSURE) {
                    notifyJs("onNativePressure", String.valueOf(event.values[0]), String.valueOf(System.currentTimeMillis()));
                }
            } catch (Throwable ignored) { }
        }
        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) { }
    };
    private File mediaDir;
    private File imagesDir;
    private File memoDir;
    private NativeMediaRestore mediaRestore;
    private NativeTaskManager taskManager;
    private String pendingFolderKind;
    private ProgressDialog importDialog;
    private volatile MediaPlayer alarmPlayer;
    private volatile boolean downloadCancelled = false;
    private volatile long lastDownloadNotify = 0;
    private volatile boolean videoImportCancelled = false;
    private volatile long videoImportTotalBytes = 0;
    private static boolean crashHandlerInstalled = false;
    private static File lastCrashFile = null;
    private final List<HttpURLConnection> activeDownloads =
            Collections.synchronizedList(new ArrayList<HttpURLConnection>());
    private volatile int alarmToken = 0;
    private final Handler alarmHandler = new Handler(Looper.getMainLooper());
    private final Runnable alarmStopRunnable = new Runnable() {
        public void run() {
            stopAlarmInternal();
        }
    };

    private void installCrashHandler() {
        if (crashHandlerInstalled) return;
        crashHandlerInstalled = true;
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            public void uncaughtException(Thread thread, Throwable error) {
                try {
                    if (lastCrashFile != null) {
                        StringWriter sw = new StringWriter();
                        PrintWriter pw = new PrintWriter(sw);
                        pw.println("time=" + new java.util.Date().toString());
                        pw.println("thread=" + (thread == null ? "?" : thread.getName()));
                        if (error != null) error.printStackTrace(pw);
                        pw.flush();
                        String text = sw.toString();
                        if (text.length() > 16000) text = text.substring(0, 16000);
                        FileOutputStream fos = new FileOutputStream(lastCrashFile);
                        fos.write(text.getBytes("UTF-8"));
                        fos.close();
                    }
                } catch (Throwable ignored) {
                }
                if (previous != null) previous.uncaughtException(thread, error);
                else System.exit(2);
            }
        });
    }

    private void showLastCrashIfAny() {
        try {
            File file = new File(getFilesDir(), "last-crash.txt");
            if (!file.isFile()) return;
            byte[] data = new byte[(int) Math.min(file.length(), 40000)];
            FileInputStream in = new FileInputStream(file);
            int read = in.read(data);
            in.close();
            file.delete();
            if (read <= 0) return;
            final String text = new String(data, 0, read, "UTF-8");
            String preview = text.length() > 3500 ? text.substring(0, 3500) + "\n…" : text;
            new AlertDialog.Builder(this)
                    .setTitle("上次异常退出")
                    .setMessage(preview)
                    .setPositiveButton("复制日志", new DialogInterface.OnClickListener() {
                        public void onClick(DialogInterface dialog, int which) {
                            try {
                                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("崩溃日志", text));
                                toast("日志已复制");
                            } catch (Exception ignored) {
                            }
                        }
                    })
                    .setNegativeButton("关闭", null)
                    .show();
        } catch (Throwable ignored) {
        }
    }

    private int mediaVolumePercent() {
        try {
            if (audioManager == null) audioManager = (android.media.AudioManager) getSystemService(AUDIO_SERVICE);
            int max = audioManager.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC);
            int cur = audioManager.getStreamVolume(android.media.AudioManager.STREAM_MUSIC);
            return max <= 0 ? 0 : Math.round(cur * 100f / max);
        } catch (Throwable e) { return 0; }
    }

    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        lastCrashFile = new File(getFilesDir(), "last-crash.txt");
        installCrashHandler();
        try {
            audioManager = (android.media.AudioManager) getSystemService(AUDIO_SERVICE);
            volumeReceiver = new android.content.BroadcastReceiver() {
                public void onReceive(android.content.Context context, android.content.Intent intent) {
                    notifyJs("onNativeVolumeChanged", String.valueOf(mediaVolumePercent()));
                }
            };
            android.content.IntentFilter filter = new android.content.IntentFilter("android.media.VOLUME_CHANGED_ACTION");
            if (android.os.Build.VERSION.SDK_INT >= 33) {
                registerReceiver(volumeReceiver, filter, android.content.Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(volumeReceiver, filter);
            }
        } catch (Throwable ignored) { }
        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setBackgroundColor(Color.parseColor("#FAFAF9"));
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 35) {
            // Android 15（targetSdk 35）强制 edge-to-edge：给 WebView 加系统栏/输入法内边距，避免内容被状态栏和导航栏遮挡
            web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    try {
                        android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                        v.setPadding(0, bars.top, 0, bars.bottom);
                        return insets;
                    } catch (Throwable ignored) { return insets; }
                }
            });
        }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        bridge = new Bridge();
        web.addJavascriptInterface(bridge, "AndroidBridge");
        bindP2PService();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null && (url.startsWith("http://127.0.0.1") || url.startsWith("file:"))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                }
                return true;
            }
            @Override
            public void onPageFinished(WebView view, String url) {
                // 下载钩子已经移到页面内联脚本中（同源，错误可追踪），
                // 不再通过 evaluateJavascript 注入，避免 Android WebView 报无来源的 Script error。
                try { handleShareIntent(getIntent()); } catch (Throwable ignored) { }
            }
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                try {
                    long now = System.currentTimeMillis();
                    long last = prefs.getLong("renderer_crash_time", 0);
                    int count = prefs.getInt("renderer_crash_count", 0);
                    count = (now - last > 60000) ? 1 : count + 1;
                    prefs.edit()
                            .putLong("renderer_crash_time", now)
                            .putInt("renderer_crash_count", count)
                            .apply();
                    if (count <= 2) {
                        toast("页面渲染异常，正在自动恢复…");
                        view.postDelayed(new Runnable() {
                            public void run() {
                                recreate();
                            }
                        }, 400);
                    } else {
                        new AlertDialog.Builder(MainActivity.this)
                                .setTitle("页面连续异常")
                                .setMessage("WebView 渲染进程多次异常。可以重启应用，或先清理缓存后再试。")
                                .setPositiveButton("重启应用", new DialogInterface.OnClickListener() {
                                    public void onClick(DialogInterface dialog, int which) {
                                        prefs.edit().putInt("renderer_crash_count", 0).apply();
                                        recreate();
                                    }
                                })
                                .setNegativeButton("退出", new DialogInterface.OnClickListener() {
                                    public void onClick(DialogInterface dialog, int which) {
                                        finish();
                                    }
                                })
                                .show();
                    }
                } catch (Throwable ignored) {
                    try { recreate(); } catch (Throwable ignored2) { }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                String[] accept = (params == null) ? null : params.getAcceptTypes();
                if (accept != null && accept.length > 0 && accept[0] != null) {
                    String a = accept[0].toLowerCase();
                    if (a.contains("image")) {
                        intent.setType("image/*");
                    } else if (a.contains("video")) {
                        intent.setType("video/*");
                    } else if (a.contains("json")) {
                        intent.setType("application/json");
                    }
                }
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_FILE);
                } catch (Exception e) {
                    filePathCallback = null;
                    toast("没有可用的文件选择器");
                    return false;
                }
                return true;
            }
        });
        try {
            File base = getExternalFilesDir(Environment.DIRECTORY_MOVIES);
            if (base == null) base = getFilesDir();
            mediaDir = new File(base, "menu-media");
            if (!mediaDir.exists()) mediaDir.mkdirs();
            imagesDir = new File(mediaDir, "images");
            if (!imagesDir.exists()) imagesDir.mkdirs();
            mediaRestore = new NativeMediaRestore(mediaDir);
            taskManager = NativeTaskManager.getInstance();
            taskManager.setListener(new NativeTaskManager.Listener() {
                @Override public void onTaskFinished(String id, String type, boolean ok, String payload) {
                    notifyJsOnUi("onNativeTaskDone", id == null ? "" : id, type == null ? "" : type, ok ? "1" : "0", payload == null ? "" : payload);
                }
            });
            File memoBase = getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
            if (memoBase == null) memoBase = getFilesDir();
            memoDir = new File(memoBase, "menu-memos");
            if (!memoDir.exists()) memoDir.mkdirs();
            server = new LocalServer(getAssets(), "index.html", mediaDir, getApplicationInfo().sourceDir);
            server.start();
            if (getIntent() != null && getIntent().getBooleanExtra("debug_webview", false)) {
                WebView.setWebContentsDebuggingEnabled(true);
            }
            web.loadUrl("http://127.0.0.1:" + server.getPort() + "/index.html?v=" + Uri.encode(getAppVersionName()) + "&launch=" + System.currentTimeMillis());
        } catch (Exception e) {
            // v3.138: 固定端口 18765 承载 localStorage 的 origin，绑定失败时绝不回退到 file://（否则 origin 变化会像数据全部丢失）。
            // 改为明确阻断并允许用户重试，数据仍安全保留在原 origin 下。
            android.util.Log.e("MenuApp", "本地页面服务启动失败（固定端口 18765 被占用）", e);
            try {
                web.loadUrl("about:blank");
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("无法启动本地数据服务")
                        .setMessage("固定端口 18765 被占用，应用不会切换地址以免已保存的数据看似丢失。\n\n请关闭占用该端口的应用后点击“重试”；如仍失败可重启手机后再试。")
                        .setCancelable(false)
                        .setPositiveButton("重试", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface dialog, int which) { recreate(); }
                        })
                        .setNegativeButton("退出", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface dialog, int which) { finish(); }
                        })
                        .show();
            } catch (Throwable ignored) { toast("本地页面服务启动失败：端口 18765 被占用，请关闭占用应用后重试"); }
        }
        web.postDelayed(new Runnable() {
            public void run() {
                showLastCrashIfAny();
                handleShortcutIntent(getIntent());
            }
        }, 1200);
    }    private final ServiceConnection p2pConnection = new ServiceConnection() {
        public void onServiceConnected(ComponentName name, IBinder service) {
            p2pBinder = (P2PService.LocalBinder) service;
            p2pBinder.setListener(new P2PService.Listener() {
                public void onState(String state) {
                    notifyJs("onNativeP2PState", state == null ? "" : state);
                }
                public void onProgress(int percent, long done, long total, long rate, int peers) {
                    notifyJs("onNativeP2PProgress",
                            String.valueOf(percent), String.valueOf(done), String.valueOf(total),
                            String.valueOf(rate), String.valueOf(peers));
                }
                public void onFinished(String name, String path) {
                    notifyJs("onNativeP2PFinished", name == null ? "" : name, path == null ? "" : path);
                }
                public void onError(String message) {
                    notifyJs("onNativeP2PError", message == null ? "P2P 下载失败" : message);
                }
                public void onCancelled() {
                    notifyJs("onNativeP2PState", "已取消");
                }
            });
        }
        public void onServiceDisconnected(ComponentName name) {
            p2pBinder = null;
        }
    };

    private void bindP2PService() {
        try {
            Intent intent = new Intent(this, P2PService.class);
            p2pBound = bindService(intent, p2pConnection, BIND_AUTO_CREATE);
        } catch (Throwable e) {
            p2pBound = false;
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT < 33) return;
        try {
            if (checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFY);
            }
        } catch (Throwable ignored) {
        }
    }

    private void stopP2PServiceIfIdle() {
        try {
            if (p2pBinder != null && !p2pBinder.isRunning()) {
                stopService(new Intent(this, P2PService.class));
            }
        } catch (Throwable ignored) {
        }
    }

    /** blob: downloads never reach DownloadListener inside a WebView, so hand them to Java. */
    private void injectDownloadHook() {
        String js =
            "(function(){try{" +
            "if(window.__dshHook)return;window.__dshHook=1;" +
            "var orig=HTMLAnchorElement.prototype.click;" +
            "HTMLAnchorElement.prototype.click=function(){" +
            " try{ if(this.href&&this.href.indexOf('blob:')===0&&this.download&&window.AndroidBridge){" +
            "  var self=this;" +
            "  fetch(this.href).then(function(r){return r.blob();}).then(function(b){" +
            "   var fr=new FileReader();" +
            "   fr.onload=function(){var b64=String(fr.result);b64=b64.substring(b64.indexOf(',')+1);" +
            "    try{AndroidBridge.saveFile(self.download,b64);}catch(e){}}" +
            "   fr.readAsDataURL(b);" +
            "  }).catch(function(){orig.call(self);});" +
            "  return;" +
            " } }catch(e){} return orig.call(this); };" +
            "}catch(e){}})();";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            web.evaluateJavascript(js, null);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_MIGRATION_IMPORT) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                final Uri uri = data.getData();
                new Thread(new Runnable() {
                    public void run() { pickAndStageMigrationArchive(uri); }
                }, "migration-stage").start();
            } else {
                notifyJsOnUi("onMigrationArchivePicked", "{\"ok\":false,\"cancelled\":true}", "");
            }
            return;
        }
        if (requestCode == REQ_RESTORE_TREE) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                Uri tree = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(tree,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    prefs.edit().putString("restore_tree_uri", tree.toString())
                            .putString("restore_tree_name", queryTreeName(tree)).apply();
                    notifyJs("onRestoreTreePicked", queryTreeName(tree));
                } catch (Throwable e) {
                    notifyJs("onRestoreTreePicked", "");
                }
            } else {
                notifyJs("onRestoreTreePicked", "");
            }
            return;
        }
        if (requestCode == REQ_CLOUD_BACKUP) {
            try {
                if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingCloudBackupBytes != null) {
                    java.io.OutputStream os = getContentResolver().openOutputStream(data.getData());
                    if (os != null) { os.write(pendingCloudBackupBytes); os.flush(); os.close(); }
                    notifyJs("onCloudBackupSaved", pendingCloudBackupName == null ? "" : pendingCloudBackupName);
                } else {
                    notifyJs("onCloudBackupSaved", "");
                }
            } catch (Throwable e) {
                notifyJs("onCloudBackupError", e.getMessage() == null ? "写入失败" : e.getMessage());
            }
            pendingCloudBackupBytes = null; pendingCloudBackupName = null;
            return;
        }
        if (requestCode == REQ_DIR) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingFolderKind != null) {
                Uri tree = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(tree,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                } catch (Exception ignored) {
                }
                String name = queryTreeName(tree);
                prefs.edit()
                        .putString("folder_" + pendingFolderKind, tree.toString())
                        .putString("folder_name_" + pendingFolderKind, name)
                        .apply();
                notifyJs("onNativeFolderPicked", pendingFolderKind, name);
            }
            pendingFolderKind = null;
            return;
        }
        if (requestCode == REQ_VIDEO) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                importPickedVideo(data.getData());
            }
            return;
        }
        if (requestCode == REQ_IMAGE) {
            if (resultCode == RESULT_OK && data != null) {
                importPickedImages(data);
            } else {
                // v3.131: 取消选图也要回调前端结束“选择图片中…”状态
                notifyJs("onNativeImagePickDone", "0", "0", "cancelled");
            }
            return;
        }
        if (requestCode == REQ_WALL_IMAGE) {
            // v3.132: 成果墙独立入口与回调，避免混用菜品编辑的 onNativeImagePicked / onNativeImagePickDone
            if (resultCode == RESULT_OK && data != null) {
                importWallImages(data);
            } else {
                notifyJs("onNativeWallImagePickDone", "cancel", "0", "0", "");
            }
            return;
        }
        if (requestCode == REQ_RINGTONE) {
            if (resultCode == RESULT_OK && data != null) {
                Uri picked = data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
                if (picked != null) {
                    String name = alarmTitle(picked);
                    prefs.edit()
                            .putString("alarm_uri", picked.toString())
                            .putString("alarm_name", name)
                            .remove("alarm_file")
                            .apply();
                    notifyJs("onAlarmSoundPicked", name);
                } else {
                    clearAlarmInternal();
                    notifyJs("onAlarmSoundPicked", "系统默认闹钟");
                }
            }
            return;
        }
        if (requestCode == REQ_ALARM_FILE) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                importAlarmFile(data.getData());
            }
            return;
        }
        if (requestCode == REQ_TORRENT) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                Uri uri = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {
                }
                importTorrentForP2P(uri);
            } else {
                notifyJs("onNativeP2PState", "已取消");
            }
            return;
        }
        if (requestCode == REQ_MUSIC_FOLDER) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                final Uri tree = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {
                }
                new Thread(new Runnable() {
                    public void run() {
                        importMusicFolder(tree);
                    }
                }).start();
            } else {
                toast("未选择音乐文件夹");
            }
            return;
        }
        if (requestCode == REQ_PDF_BOOK) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                startPdfImport(data.getData());
            } else {
                toast("未选择 PDF 文件");
            }
            return;
        }
        if (requestCode == REQ_FONT_FOLDER) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                final Uri tree = data.getData();
                try {
                    getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {
                }
                new Thread(new Runnable() {
                    public void run() {
                        if (fontScanning) return;
                        fontScanning = true;
                        try {
                            importFontFolder(tree, true);
                        } finally {
                            fontScanning = false;
                        }
                    }
                }).start();
            } else {
                toast("未选择字体文件夹");
            }
            return;
        }
        if (requestCode == REQ_FILE) {
            if (filePathCallback == null) {
                super.onActivityResult(requestCode, resultCode, data);
                return;
            }
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    results = new Uri[n];
                    for (int i = 0; i < n; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private void openMagnetInternal(String magnet) {
        String value = magnet == null ? "" : magnet.trim();
        String lower = value.toLowerCase(Locale.ROOT);
        if (value.length() < 20 || !lower.startsWith("magnet:?") || !lower.contains("xt=urn:btih:")) {
            toast("请输入有效的磁力链接");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(value));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(Intent.createChooser(intent, "选择 BT 下载器"));
        } catch (Exception e) {
            copyToClipboard("磁力链接", value);
            toast("没有可用的 BT 下载器，磁力链接已复制");
        }
    }

    private void openTorrentUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/x-bittorrent");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(intent, "选择 BT 下载器"));
        } catch (Exception e) {
            toast("没有可打开 .torrent 的 BT 下载器");
        }
    }

    private void importTorrentForP2P(final Uri uri) {
        toast("正在读取种子…");
        new Thread(new Runnable() {
            public void run() {
                InputStream in = null;
                FileOutputStream out = null;
                File temp = null;
                try {
                    temp = new File(getCacheDir(), "p2p_" + UUID.randomUUID().toString() + ".torrent");
                    in = getContentResolver().openInputStream(uri);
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
                    final P2PService.LocalBinder binder = p2pBinder;
                    if (binder == null) throw new IOException("P2P 服务未就绪");
                    binder.startTorrent(temp, queryDisplayName(uri));
                } catch (final Throwable e) {
                    runOnUiThread(new Runnable() {
                        public void run() {
                            toast("种子读取失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage()));
                        }
                    });
                } finally {
                    try { if (in != null) in.close(); } catch (Exception ignored) { }
                    try { if (out != null) out.close(); } catch (Exception ignored) { }
                }
            }
        }, "p2p-torrent-copy").start();
    }

    private void copyToClipboard(String label, String text) {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText(label, text));
        } catch (Exception ignored) {
        }
    }

    private final SensorEventListener compassListener = new SensorEventListener() {
        private final float[] rotation = new float[9];
        private final float[] orientation = new float[3];

        public void onSensorChanged(SensorEvent event) {
            if (event.sensor.getType() == Sensor.TYPE_ACCELEROMETER) {
                for (int i = 0; i < 3; i++) gravityValues[i] = 0.8f * gravityValues[i] + 0.2f * event.values[i];
            } else if (event.sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) {
                for (int i = 0; i < 3; i++) magneticValues[i] = 0.8f * magneticValues[i] + 0.2f * event.values[i];
            }
            if (!SensorManager.getRotationMatrix(rotation, null, gravityValues, magneticValues)) return;
            SensorManager.getOrientation(rotation, orientation);
            float azimuth = (float) ((Math.toDegrees(orientation[0]) + 360) % 360);
            float pitch = (float) Math.toDegrees(orientation[1]);
            float roll = (float) Math.toDegrees(orientation[2]);
            long now = System.currentTimeMillis();
            if (now - lastCompassNotify < 120) return;
            lastCompassNotify = now;
            notifyJs("onNativeCompass", String.format(Locale.US, "%.1f", azimuth),
                    String.format(Locale.US, "%.1f", pitch),
                    String.format(Locale.US, "%.1f", roll));
        }

        public void onAccuracyChanged(Sensor sensor, int accuracy) {
            if (sensor != null && sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) {
                notifyJs("onNativeCompassAccuracy", String.valueOf(accuracy));
            }
        }
    };

    private void startCompassInternal() {
        try {
            if (sensorManager == null) sensorManager = (SensorManager) getSystemService(SENSOR_SERVICE);
            if (accelerometer == null) accelerometer = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (magnetometer == null) magnetometer = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
            if (accelerometer == null || magnetometer == null) {
                notifyJs("onNativeCompassError", "设备没有加速度计或磁力计");
                return;
            }
            stopCompassInternal();
            sensorManager.registerListener(compassListener, accelerometer, SensorManager.SENSOR_DELAY_UI);
            sensorManager.registerListener(compassListener, magnetometer, SensorManager.SENSOR_DELAY_UI);
            compassRunning = true;
        } catch (Throwable e) {
            notifyJs("onNativeCompassError", "指南针启动失败：" + (e.getMessage() == null ? "传感器不可用" : e.getMessage()));
        }
    }

    private void stopCompassInternal() {
        compassRunning = false;
        try {
            if (sensorManager != null) sensorManager.unregisterListener(compassListener);
        } catch (Throwable ignored) {
        }
    }

    private final LocationListener altitudeListener = new LocationListener() {
        public void onLocationChanged(Location location) {
            sendAltitude(location);
        }
        public void onStatusChanged(String provider, int status, Bundle extras) { }
        public void onProviderEnabled(String provider) { }
        public void onProviderDisabled(String provider) { }
    };

    private void startAltimeterInternal() {
        try {
            if (checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
            if (locationManager == null) locationManager = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (locationManager == null) throw new IllegalStateException("定位服务不可用");
            boolean gps = false, network = false;
            try { gps = locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Throwable ignored) { }
            try { network = locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER); } catch (Throwable ignored) { }
            if (!gps && !network) {
                notifyJs("onNativeAltitudeError", "请开启 GPS 或网络定位");
                return;
            }
            stopAltimeterInternal();
            altitudeStartAt = System.currentTimeMillis();
            altitudeFixed = false;
            altitudeLastFixAt = 0;
            altitudeSats = 0;
            altitudeSatsUsed = 0;
            altitudeProvider = "";
            Location best = bestLastKnownAltitude();
            if (best != null && best.hasAltitude()) sendAltitude(best);
            altimeterRunning = true;
            if (gps) {
                try { locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0, altitudeListener, Looper.getMainLooper()); } catch (Throwable ignored) { }
                try {
                    locationManager.sendExtraCommand(LocationManager.GPS_PROVIDER, "force_xtra_injection", null);
                    locationManager.sendExtraCommand(LocationManager.GPS_PROVIDER, "force_time_injection", null);
                } catch (Throwable ignored) { }
                if (Build.VERSION.SDK_INT >= 24) {
                    try {
                        gnssCallback = new GnssStatus.Callback() {
                            @Override
                            public void onSatelliteStatusChanged(GnssStatus status) {
                                try {
                                    altitudeSats = status.getSatelliteCount();
                                    int used = 0;
                                    for (int i = 0; i < altitudeSats; i++) {
                                        if (status.usedInFix(i)) used++;
                                    }
                                    altitudeSatsUsed = used;
                                    sendAltitudeStatus();
                                } catch (Throwable ignored) { }
                            }
                        };
                        locationManager.registerGnssStatusCallback(gnssCallback, altitudeHandler);
                    } catch (Throwable ignored) { gnssCallback = null; }
                }
            }
            if (network) {
                try { locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0, 0, altitudeListener, Looper.getMainLooper()); } catch (Throwable ignored) { }
            }
            requestSingleAltitudeFix(gps ? LocationManager.GPS_PROVIDER : LocationManager.NETWORK_PROVIDER);
            startBarometer();
            altitudeTicker = new Runnable() {
                public void run() {
                    if (!altimeterRunning) return;
                    sendAltitudeStatus();
                    altitudeHandler.postDelayed(this, 1000);
                }
            };
            altitudeHandler.post(altitudeTicker);
            sendAltitudeStatus();
        } catch (SecurityException e) {
            notifyJs("onNativeAltitudeError", "没有定位权限");
        } catch (Throwable e) {
            notifyJs("onNativeAltitudeError", "高度仪启动失败：" + (e.getMessage() == null ? "定位不可用" : e.getMessage()));
        }
    }

    private Location bestLastKnownAltitude() {
        try {
            Location best = null;
            String[] providers = new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER};
            for (String provider : providers) {
                try {
                    Location loc = locationManager.getLastKnownLocation(provider);
                    if (loc == null || !loc.hasAltitude()) continue;
                    if (System.currentTimeMillis() - loc.getTime() > 30L * 60 * 1000) continue;
                    if (best == null || loc.getTime() > best.getTime()) best = loc;
                } catch (Throwable ignored) { }
            }
            return best;
        } catch (Throwable e) {
            return null;
        }
    }

    private void requestSingleAltitudeFix(final String provider) {
        if (provider == null || locationManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                locationManager.getCurrentLocation(provider, null, getMainExecutor(),
                        new java.util.function.Consumer<Location>() {
                            @Override
                            public void accept(Location location) {
                                if (location != null) sendAltitude(location);
                            }
                        });
            } else {
                locationManager.requestSingleUpdate(provider, altitudeListener, Looper.getMainLooper());
            }
        } catch (Throwable ignored) { }
    }

    private void refreshAltitudeInternal() {
        try {
            if (locationManager == null) locationManager = (LocationManager) getSystemService(LOCATION_SERVICE);
            if (locationManager == null) return;
            Location last = bestLastKnownAltitude();
            if (last != null) {
                sendAltitude(last);
                toast("已读取最近一次定位");
                return;
            }
            if (checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                notifyJs("onNativeAltitudeError", "没有定位权限");
                return;
            }
            if (!altimeterRunning) {
                try { locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0, altitudeListener, Looper.getMainLooper()); } catch (Throwable ignored) { }
            }
            requestSingleAltitudeFix(LocationManager.GPS_PROVIDER);
            notifyJs("onNativeAltitudeStatus", altitudeStatusJson());
            toast("正在刷新 GPS 海拔");
        } catch (Throwable e) {
            notifyJs("onNativeAltitudeError", "刷新海拔失败");
        }
    }

    private String altitudeStatusJson() {
        try {
            long elapsed = altitudeStartAt > 0 ? Math.max(0, (System.currentTimeMillis() - altitudeStartAt) / 1000) : 0;
            int etaMin, etaMax;
            String hint;
            if (altitudeFixed) {
                etaMin = 0; etaMax = 0; hint = "已锁定海拔";
            } else if (altitudeLastFixAt > 0) {
                etaMin = 2; etaMax = 5; hint = "正在更新海拔";
            } else if (altitudeSats >= 6) {
                etaMin = 3; etaMax = 8; hint = "卫星信号良好，正在解算";
            } else if (altitudeSats >= 3) {
                etaMin = 8; etaMax = 20; hint = "已看到卫星，正在等待定位";
            } else if (altitudeSats >= 1) {
                etaMin = 15; etaMax = 40; hint = "卫星较少，请到开阔处";
            } else {
                etaMin = 15; etaMax = 60; hint = "正在搜索 GPS 卫星";
            }
            JSONObject o = new JSONObject();
            o.put("state", altitudeFixed ? "fixed" : "searching");
            o.put("elapsed", elapsed);
            o.put("sats", altitudeSats);
            o.put("used", altitudeSatsUsed);
            o.put("etaMin", etaMin);
            o.put("etaMax", etaMax);
            o.put("provider", altitudeProvider);
            o.put("hint", hint);
            return o.toString();
        } catch (Throwable e) {
            return "{}";
        }
    }

    private void sendAltitudeStatus() {
        try { notifyJs("onNativeAltitudeStatus", altitudeStatusJson()); } catch (Throwable ignored) { }
    }

    private void sendAltitude(Location location) {
        if (location == null) return;
        sendLocationInfo(location);
        altitudeProvider = location.getProvider() == null ? "GPS" : location.getProvider();
        if (!location.hasAltitude()) {
            sendAltitudeStatus();
            return;
        }
        altitudeLastFixAt = System.currentTimeMillis();
        altitudeFixed = true;
        float accuracy = -1;
        if (Build.VERSION.SDK_INT >= 26) {
            if (location.hasVerticalAccuracy()) accuracy = location.getVerticalAccuracyMeters();
        } else {
            accuracy = location.getAccuracy();
        }
        long ts = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();
        notifyJs("onNativeAltitude",
                String.valueOf(location.getAltitude()),
                accuracy >= 0 ? String.valueOf(accuracy) : "",
                altitudeProvider,
                String.valueOf(ts));
        sendAltitudeStatus();
    }

    private void startBarometer() {
        try {
            if (sensorManager == null) sensorManager = (SensorManager) getSystemService(SENSOR_SERVICE);
            if (sensorManager == null) { notifyJs("onNativeBarometerStatus", "0"); return; }
            pressureSensor = sensorManager.getDefaultSensor(Sensor.TYPE_PRESSURE);
            if (pressureSensor == null) {
                notifyJs("onNativeBarometerStatus", "0");
                return;
            }
            sensorManager.registerListener(pressureListener, pressureSensor, SensorManager.SENSOR_DELAY_UI);
            notifyJs("onNativeBarometerStatus", "1");
        } catch (Throwable e) {
            notifyJs("onNativeBarometerStatus", "0");
        }
    }

    private void stopBarometer() {
        try {
            if (sensorManager != null) sensorManager.unregisterListener(pressureListener);
        } catch (Throwable ignored) { }
        pressureSensor = null;
    }

    private void sendLocationInfo(Location location) {
        try {
            JSONObject o = new JSONObject();
            o.put("lat", location.getLatitude());
            o.put("lon", location.getLongitude());
            o.put("alt", location.hasAltitude() ? location.getAltitude() : 0);
            o.put("speed", location.hasSpeed() ? location.getSpeed() : 0);
            o.put("bearing", location.hasBearing() ? location.getBearing() : 0);
            o.put("accuracy", location.hasAccuracy() ? location.getAccuracy() : -1);
            o.put("provider", location.getProvider() == null ? "" : location.getProvider());
            o.put("time", location.getTime());
            notifyJs("onNativeLocationInfo", o.toString());
        } catch (Throwable ignored) { }
    }

    private void stopAltimeterInternal() {
        altimeterRunning = false;
        altitudeFixed = false;
        altitudeStartAt = 0;
        stopBarometer();
        try {
            if (altitudeTicker != null) altitudeHandler.removeCallbacks(altitudeTicker);
            altitudeTicker = null;
            if (locationManager != null) {
                locationManager.removeUpdates(altitudeListener);
                if (gnssCallback != null) {
                    locationManager.unregisterGnssStatusCallback(gnssCallback);
                    gnssCallback = null;
                }
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_LOCATION) {
            boolean granted = false;
            if (grantResults != null) {
                for (int result : grantResults) {
                    if (result == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        granted = true;
                        break;
                    }
                }
            }
            if (granted) startAltimeterInternal();
            else notifyJs("onNativeAltitudeError", "定位权限被拒绝");
            return;
        }
        if (requestCode == REQ_AUDIO) {
            boolean granted = grantResults != null && grantResults.length > 0
                    && grantResults[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
            if (granted) startVoiceInternal();
            else notifyJs("onVoiceError", "denied");
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    public boolean onKeyDown(int keyCode, android.view.KeyEvent event) {
        if (keyCode == android.view.KeyEvent.KEYCODE_VOLUME_UP || keyCode == android.view.KeyEvent.KEYCODE_VOLUME_DOWN) {
            web.postDelayed(new Runnable() {
                public void run() {
                    try {
                        notifyJs("onNativeVolumeChanged", String.valueOf(mediaVolumePercent()));
                    } catch (Throwable ignored) { }
                }
            }, 120);
        }
        return super.onKeyDown(keyCode, event);
    }

    public void onBackPressed() {
        if (web == null) {
            super.onBackPressed();
            return;
        }
        try {
            web.evaluateJavascript("(window.onAndroidBack&&window.onAndroidBack())?1:0", new ValueCallback<String>() {
                public void onReceiveValue(String value) {
                    if (!"1".equals(value)) finish();
                }
            });
        } catch (Throwable e) {
            if (web.canGoBack()) web.goBack();
            else finish();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        boolean hadSensors = compassRunning || altimeterRunning;
        stopCompassInternal();
        stopAltimeterInternal();
        if (hadSensors) notifyJs("onNativeSensorsPaused");
    }

    @Override
    protected void onResume() {
        super.onResume();
        try {
            if (!pendingUpdateInstall) return;
            pendingUpdateInstall = false;
            if (android.os.Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                toast("尚未允许安装未知应用，授权后请重新检查更新");
                return;
            }
            if (bridge != null && UpdateFileProvider.file(this).isFile()) {
                bridge.installUpdateApk();
            }
        } catch (Throwable ignored) { }
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        try {
            if (level >= TRIM_MEMORY_RUNNING_LOW) {
                notifyJs("onNativeMemoryPressure", String.valueOf(level));
            }
        } catch (Throwable ignored) { }
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        try { notifyJs("onNativeMemoryPressure", "80"); } catch (Throwable ignored) { }
    }

    private void handleShortcutIntent(Intent intent) {
        try {
            if (intent == null) return;
            String s = intent.getStringExtra("menu_shortcut");
            if (s != null && !s.isEmpty()) {
                notifyJs("onNativeShortcut", s);
                intent.removeExtra("menu_shortcut");
            }
        } catch (Throwable ignored) { }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShortcutIntent(intent);
        handleShareIntent(intent);
    }

    /** v3.138 系统分享入口：文本转备忘，图片导入菜品成果墙。 */
    private void handleShareIntent(Intent intent) {
        try {
            if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
            String type = intent.getType();
            if (type != null && type.startsWith("image/")) {
                Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (stream == null) stream = intent.getData();
                if (stream == null) { toast("分享内容中没有图片"); return; }
                intent.setAction(Intent.ACTION_VIEW);
                Intent wrapper = new Intent();
                wrapper.setData(stream);
                toast("正在把分享的图片保存到成果墙…");
                importWallImages(wrapper);
                return;
            }
            CharSequence cs = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            String text = cs == null ? "" : cs.toString().trim();
            if (text.isEmpty()) { toast("分享内容为空"); return; }
            intent.setAction(Intent.ACTION_VIEW);
            notifyJs("onSharedText", text);
            toast("已接收分享文本");
        } catch (Throwable e) {
            Log.w("MenuApp", "处理系统分享失败", e);
            toast("处理分享内容失败");
        }
    }

    @Override
    protected void onDestroy() {
        try { if (volumeReceiver != null) unregisterReceiver(volumeReceiver); } catch (Throwable ignored) { }
        volumeReceiver = null;
        try { if (tts != null) { tts.stop(); tts.shutdown(); tts = null; } } catch (Throwable ignored) { }
        dismissImportDialog();
        stopAlarmInternal();
        stopCompassInternal();
        stopAltimeterInternal();
        if (p2pBinder != null) {
            try { p2pBinder.setListener(null); } catch (Throwable ignored) { }
        }
        stopP2PServiceIfIdle();
        if (p2pBound) {
            try { unbindService(p2pConnection); } catch (Throwable ignored) { }
            p2pBound = false;
        }
        p2pBinder = null;
        if (server != null) {
            server.stop();
        }
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private String safe(String value) {
        return value == null ? "" : value;
    }

    private String joinArray(String[] values) {
        if (values == null || values.length == 0) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < values.length; i++) {
            if (i > 0) sb.append(", ");
            sb.append(values[i]);
        }
        return sb.toString();
    }

    private String getAppVersionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Throwable e) {
            return "";
        }
    }

    private void importMusicFolder(final Uri treeUri) {
        try {
            musicImportCancelled = false;
            notifyMusicProgress(0, "");
            if (mediaDir == null) {
                File base = getExternalFilesDir(Environment.DIRECTORY_MUSIC);
                if (base == null) base = getFilesDir();
                mediaDir = new File(base, "menu-media");
            }
            File outDir = new File(mediaDir, "imported-music");
            if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("无法创建音乐目录");
            JSONArray result = new JSONArray();
            String rootId = DocumentsContract.getTreeDocumentId(treeUri);
            scanMusicChildren(treeUri, rootId, 0, outDir, result, new HashSet<String>());
            if (musicImportCancelled) {
                notifyJsOnUi("onNativeMusicImportCancelled", "");
            } else {
                final String json = result.toString();
                notifyJsOnUi("onNativeMusicFolderImported", json);
            }
        } catch (final Throwable e) {
            runOnUiThread(new Runnable() {
                public void run() {
                    toast("读取音乐文件夹失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage()));
                }
            });
        }
    }

    private void notifyMusicProgress(final int count, final String name) {
        notifyJsOnUi("onNativeMusicImportProgress", String.valueOf(count), name == null ? "" : name);
    }

    private void notifyJsOnUi(final String function, final String... args) {
        runOnUiThread(new Runnable() {
            public void run() {
                notifyJs(function, args);
            }
        });
    }

    private void scanMusicChildren(Uri treeUri, String parentId, int depth, File outDir,
                                   JSONArray result, Set<String> seen) {
        if (depth > 2 || result.length() >= 100 || parentId == null || seen.contains(parentId)) return;
        seen.add(parentId);
        Cursor cursor = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId);
            cursor = getContentResolver().query(children, new String[]{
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
                if (!isAudioFile(name, mime)) continue;
                if (size > 30L * 1024 * 1024) continue;
                if (musicImportCancelled) break;
                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                String ext = importMusicExtensionOf(name);
                if (ext.isEmpty()) continue;
                String outName = UUID.randomUUID().toString().replace("-", "") + "." + ext;
                File target = new File(outDir, outName);
                InputStream in = getContentResolver().openInputStream(docUri);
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
                item.put("url", "/media/imported-music/" + outName);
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

    /* ---------------- PDF 书籍：原生渲染为图片 ---------------- */

    private void startPdfImport(final Uri uri) {
        pdfBookCancelled = false;
        importDialog = ProgressDialog.show(this, "导入 PDF", "正在渲染页面…", true, true);
        importDialog.setOnCancelListener(new DialogInterface.OnCancelListener() {
            public void onCancel(DialogInterface dialog) {
                pdfBookCancelled = true;
            }
        });
        new Thread(new Runnable() {
            public void run() {
                importPdfBook(uri);
            }
        }).start();
    }

    private void importPdfBook(final Uri uri) {
        ParcelFileDescriptor pfd = null;
        PdfRenderer renderer = null;
        File outDir = null;
        try {
            String display = queryDisplayName(uri);
            long sourceSize = -1;
            Cursor c = null;
            try {
                c = getContentResolver().query(uri, new String[]{OpenableColumns.SIZE}, null, null, null);
                if (c != null && c.moveToFirst()) {
                    int idx = c.getColumnIndex(OpenableColumns.SIZE);
                    if (idx >= 0 && !c.isNull(idx)) sourceSize = c.getLong(idx);
                }
            } finally {
                if (c != null) c.close();
            }
            if (sourceSize > 500L * 1024 * 1024) throw new IOException("PDF 超过 500MB");
            pfd = getContentResolver().openFileDescriptor(uri, "r");
            if (pfd == null) throw new IOException("无法读取 PDF");
            renderer = new PdfRenderer(pfd);
            int total = Math.min(renderer.getPageCount(), 1000);
            if (total <= 0) throw new IOException("PDF 没有页面");
            String id = UUID.randomUUID().toString().replace("-", "").substring(0, 16);
            outDir = new File(mediaDir, "pdfbooks/" + id);
            if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("无法创建 PDF 目录");
            long rendered = 0;
            int failedPages = 0;
            for (int i = 0; i < total; i++) {
                if (pdfBookCancelled) break;
                boolean pageWritten = false;
                try {
                    PdfRenderer.Page page = renderer.openPage(i);
                    try {
                        int pw = Math.max(1, page.getWidth());
                        int ph = Math.max(1, page.getHeight());
                        double scale = Math.min(1.0, 1600.0 / pw);
                        if (ph * scale > 3200) scale = 3200.0 / ph;
                        int bw = Math.max(1, (int) Math.round(pw * scale));
                        int bh = Math.max(1, (int) Math.round(ph * scale));
                        Bitmap bitmap = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
                        try {
                            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                            File pageFile = new File(outDir, String.format(Locale.US, "page_%04d.jpg", i + 1));
                            FileOutputStream fos = new FileOutputStream(pageFile);
                            bitmap.compress(Bitmap.CompressFormat.JPEG, 82, fos);
                            fos.close();
                            rendered += pageFile.length();
                            pageWritten = true;
                        } finally {
                            bitmap.recycle();
                        }
                    } finally {
                        page.close();
                    }
                } catch (Throwable pageError) {
                    failedPages++;
                    try {
                        File pageFile = new File(outDir, String.format(Locale.US, "page_%04d.jpg", i + 1));
                        writePdfPlaceholder(pageFile, i + 1);
                        rendered += pageFile.length();
                        pageWritten = true;
                    } catch (Throwable ignored) { }
                }
                final int done = i + 1;
                notifyJsOnUi("onNativePdfImportProgress", String.valueOf(done), String.valueOf(total));
                if (!pageWritten) logPdfPageError(i + 1);
                if ((i + 1) % 10 == 0) {
                    File targetDir = mediaDir;
                    long freeNow = new StatFs(targetDir.getAbsolutePath()).getAvailableBytes();
                    if (freeNow < 100L * 1024 * 1024) {
                        throw new IOException("存储空间不足，PDF 渲染已停止");
                    }
                }
            }
            if (pdfBookCancelled) {
                deleteRecursive(outDir);
                notifyJsOnUi("onNativePdfImportCancelled", "");
                runOnUiThread(new Runnable() {
                    public void run() { dismissImportDialog(); }
                });
                return;
            }
            JSONObject result = new JSONObject();
            result.put("id", id);
            result.put("name", display == null || display.isEmpty() ? "PDF 书籍" : display);
            result.put("pages", total);
            result.put("size", rendered);
            result.put("failed", failedPages);
            result.put("format", "pdf");
            final String json = result.toString();
            runOnUiThread(new Runnable() {
                public void run() {
                    dismissImportDialog();
                    notifyJs("onNativePdfBookImported", json);
                    toast("PDF 已渲染为图片书籍");
                }
            });
        } catch (final Throwable e) {
            if (outDir != null) deleteRecursive(outDir);
            runOnUiThread(new Runnable() {
                public void run() {
                    dismissImportDialog();
                    toast("PDF 导入失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage()));
                }
            });
        } finally {
            try { if (renderer != null) renderer.close(); } catch (Throwable ignored) { }
            try { if (pfd != null) pfd.close(); } catch (Throwable ignored) { }
        }
    }

    private void writePdfPlaceholder(File file, int pageNumber) throws IOException {
        Bitmap bitmap = Bitmap.createBitmap(1000, 1400, Bitmap.Config.ARGB_8888);
        try {
            Canvas canvas = new Canvas(bitmap);
            canvas.drawColor(Color.WHITE);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(Color.rgb(150, 150, 150));
            paint.setTextSize(44);
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText("第 " + pageNumber + " 页渲染失败", 500, 680, paint);
            paint.setTextSize(30);
            canvas.drawText("可尝试重新导入 PDF", 500, 740, paint);
            FileOutputStream fos = new FileOutputStream(file);
            bitmap.compress(Bitmap.CompressFormat.JPEG, 82, fos);
            fos.close();
        } finally {
            bitmap.recycle();
        }
    }

    private void logPdfPageError(int pageNumber) {
        try {
            Log.w("MenuApp", "PDF page render failed: " + pageNumber);
        } catch (Throwable ignored) { }
    }

    private void deleteRecursive(File file) {
        try {
            if (file == null || !file.exists()) return;
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursive(child);
            }
            file.delete();
        } catch (Throwable ignored) { }
    }

    /* ---------------- 字体文件夹 ---------------- */

    private void importFontFolder(Uri treeUri, boolean fromPicker) {
        try {
            File outDir = new File(mediaDir, "fonts");
            if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("无法创建字体目录");
            String folderName = queryTreeName(treeUri);
            if (fromPicker) {
                prefs.edit()
                        .putString("folder_font", treeUri.toString())
                        .putString("folder_name_font", folderName == null ? "字体文件夹" : folderName)
                        .apply();
            }
            JSONArray result = new JSONArray();
            String rootId = DocumentsContract.getTreeDocumentId(treeUri);
            scanFontChildren(treeUri, rootId, 0, outDir, result, new HashSet<String>());
            JSONObject out = new JSONObject();
            out.put("fonts", result);
            out.put("folder", folderName == null ? prefs.getString("folder_name_font", "") : folderName);
            notifyJsOnUi("onNativeFontsImported", out.toString());
        } catch (Throwable e) {
            notifyJsOnUi("onNativeFontsImported", listFontsJson(prefs.getString("folder_name_font", "")));
        }
    }

    private void scanFontChildren(Uri treeUri, String parentId, int depth, File outDir,
                                  JSONArray result, Set<String> seen) {
        if (depth > 2 || result.length() >= 100 || parentId == null || seen.contains(parentId)) return;
        seen.add(parentId);
        Cursor cursor = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId);
            cursor = getContentResolver().query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE
            }, null, null, null);
            if (cursor == null) return;
            while (cursor.moveToNext() && result.length() < 100) {
                String docId = cursor.getString(0);
                String name = cursor.getString(1);
                String mime = cursor.getString(2);
                long size = cursor.getLong(3);
                if (docId == null || name == null) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    scanFontChildren(treeUri, docId, depth + 1, outDir, result, seen);
                    continue;
                }
                String ext = fontExtension(name);
                if (ext.isEmpty() || size > 40L * 1024 * 1024) continue;
                String hash = Integer.toHexString((name + "|" + size).hashCode());
                String outName = "f_" + hash + "." + ext;
                File target = new File(outDir, outName);
                if (!target.isFile() || target.length() != size) {
                    Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                    InputStream in = getContentResolver().openInputStream(docUri);
                    if (in == null) continue;
                    FileOutputStream out = new FileOutputStream(target);
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    in.close();
                    out.close();
                }
                JSONObject item = new JSONObject();
                item.put("name", name);
                item.put("url", "/media/fonts/" + outName);
                item.put("format", ext);
                item.put("size", target.length());
                result.put(item);
            }
        } catch (Throwable ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
    }

    private String fontExtension(String name) {
        String lower = name == null ? "" : name.toLowerCase(Locale.US);
        if (lower.endsWith(".ttf")) return "ttf";
        if (lower.endsWith(".otf")) return "otf";
        if (lower.endsWith(".woff2")) return "woff2";
        if (lower.endsWith(".woff")) return "woff";
        return "";
    }

    private String listFontsJson(String folderName) {
        JSONObject out = new JSONObject();
        JSONArray fonts = new JSONArray();
        try {
            File dir = new File(mediaDir, "fonts");
            File[] files = dir.listFiles();
            if (files != null) {
                Arrays.sort(files, new Comparator<File>() {
                    public int compare(File a, File b) { return a.getName().compareTo(b.getName()); }
                });
                for (File f : files) {
                    if (f == null || !f.isFile()) continue;
                    String ext = fontExtension(f.getName());
                    if (ext.isEmpty()) continue;
                    JSONObject item = new JSONObject();
                    item.put("name", f.getName());
                    item.put("url", "/media/fonts/" + f.getName());
                    item.put("format", ext);
                    item.put("size", f.length());
                    fonts.put(item);
                    if (fonts.length() >= 100) break;
                }
            }
            out.put("fonts", fonts);
            out.put("folder", folderName == null ? "" : folderName);
        } catch (Throwable ignored) {
        }
        return out.toString();
    }

    private boolean isAudioFile(String name, String mime) {
        String lower = name == null ? "" : name.toLowerCase(Locale.US);
        if (lower.endsWith(".mp3") || lower.endsWith(".m4a") || lower.endsWith(".aac")
                || lower.endsWith(".wav") || lower.endsWith(".ogg") || lower.endsWith(".oga")
                || lower.endsWith(".flac")) return true;
        String m = mime == null ? "" : mime.toLowerCase(Locale.US);
        return m.startsWith("audio/");
    }

    private String importMusicExtensionOf(String name) {
        if (name == null) return "";
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return "";
        String ext = name.substring(dot + 1).toLowerCase(Locale.US).replaceAll("[^a-z0-9]", "");
        return ext;
    }

    private void toast(String msg) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
    }

    /* ---------------------------------------------------------------
       导出结果提示：显示文件名 + 可点击的文件夹路径
       --------------------------------------------------------------- */

    private void showSavedDialog(final String fileName, final String folder, final String fullPath) {
        String msg = "文件：" + fileName + "\n\n"
                + "位置：" + folder + "\n\n"
                + "点击下面的路径可直接打开文件夹；导出文件只在手机上，想换设备请先传到手机里再导入。";

        SpannableString ss = new SpannableString(msg);
        int start = msg.indexOf(folder);
        if (start >= 0) {
            ss.setSpan(new ClickableSpan() {
                @Override
                public void onClick(View widget) {
                    openFolder();
                }

                @Override
                public void updateDrawState(TextPaint ds) {
                    ds.setColor(0xFF1A73E8);
                    ds.setUnderlineText(true);
                }
            }, start, start + folder.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }

        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("导出成功")
                .setMessage(ss)
                .setPositiveButton("打开文件夹", new DialogInterface.OnClickListener() {
                    public void onClick(DialogInterface d, int which) {
                        openFolder();
                    }
                })
                .setNeutralButton("复制路径", new DialogInterface.OnClickListener() {
                    public void onClick(DialogInterface d, int which) {
                        copyToClipboard(fullPath);
                        toast("路径已复制");
                    }
                })
                .setNegativeButton("关闭", null)
                .create();
        dialog.show();

        TextView tv = (TextView) dialog.findViewById(android.R.id.message);
        if (tv != null) {
            tv.setMovementMethod(LinkMovementMethod.getInstance());
            tv.setTextSize(14f);
        }
    }

    private void openFolder() {
        // 1) Android 8+ 用 DocumentsUI 直接定位到「下载」目录
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(Uri.parse(DOWNLOADS_ROOT_URI), "vnd.android.document/root");
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                return;
            } catch (Exception ignored) {
            }
        }
        // 2) 退而求其次：调起文件管理器
        try {
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.setType("*/*");
            startActivity(Intent.createChooser(i, "在文件管理器中查看「下载」"));
            return;
        } catch (Exception ignored) {
        }
        toast("没有可用的文件管理器，请手动打开「下载」目录");
    }

    private void copyToClipboard(String text) {
        try {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(ClipData.newPlainText("路径", text));
            }
        } catch (Exception ignored) {
        }
    }

    public class Bridge {
        @JavascriptInterface
        public void scheduleReminder(final String json) {
            try { ReminderScheduler.schedule(MainActivity.this, json); } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void cancelAllReminders() {
            try { ReminderScheduler.cancelAll(MainActivity.this); } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(new Runnable() {
                public void run() { requestNotificationPermissionIfNeeded(); }
            });
        }

        @JavascriptInterface
        public void testReminderNotification(final String title, final String body) {
            try { ReminderScheduler.showNotification(MainActivity.this, "test_" + System.currentTimeMillis(), title, body); } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void updateWidget(final String json) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try { MenuWidgetProvider.updateAll(MainActivity.this, json); } catch (Throwable ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void saveFile(final String name, final String base64) {
            String safe = (name == null || name.trim().isEmpty())
                    ? "menu_" + UUID.randomUUID().toString().substring(0, 8) + ".json"
                    : name.replaceAll("[\\\\/:*?\"<>|]", "_");

            // 只有「菜品库导出」固定覆盖；「菜品库备份_日期」不能也被改名成 菜品库.json
            boolean overwrite = safe.equals("菜品库.json") || safe.startsWith("菜品库_backup");
            if (overwrite) {
                safe = "菜品库.json";
            }

            final String fileName = safe;
            String folder = "Download";
            String fullPath = folder + "/" + safe;

            try {
                if (overwrite) {
                    removeExisting("菜品库_backup");
                    removeExisting("菜品库.json");
                }
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                boolean isJson = safe.toLowerCase().endsWith(".json");

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues cv = new ContentValues();
                    cv.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                    cv.put(MediaStore.MediaColumns.MIME_TYPE,
                            isJson ? "application/json" : mimeFor(safe));
                    cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                    if (uri == null) throw new RuntimeException("无法创建文件");
                    OutputStream os = getContentResolver().openOutputStream(uri);
                    os.write(bytes);
                    os.close();

                    // 取真实绝对路径，拿不到就用 Download/文件名 兜底
                    try {
                        Cursor c = getContentResolver().query(uri,
                                new String[]{MediaStore.MediaColumns.DATA}, null, null, null);
                        if (c != null) {
                            if (c.moveToFirst()) {
                                String data = c.getString(0);
                                if (data != null && data.length() > 0) {
                                    fullPath = data;
                                    int cut = data.lastIndexOf('/');
                                    if (cut > 0) folder = data.substring(0, cut);
                                }
                            }
                            c.close();
                        }
                    } catch (Exception ignored) {
                    }
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) dir = new File(getFilesDir(), "downloads");
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, safe);
                    FileOutputStream fos = new FileOutputStream(out);
                    fos.write(bytes);
                    fos.close();
                    fullPath = out.getAbsolutePath();
                    folder = dir.getAbsolutePath();
                }

                final String fFolder = folder;
                final String fPath = fullPath;
                runOnUiThread(new Runnable() {
                    public void run() {
                        showSavedDialog(fileName, fFolder, fPath);
                    }
                });
            } catch (Exception e) {
                final String msg = "保存失败：" + e.getMessage();
                runOnUiThread(new Runnable() {
                    public void run() {
                        toast(msg);
                    }
                });
            }
        }

        /** 网页里「打开导出位置」按钮调用 */
        @JavascriptInterface
        public void openExportFolder() {
            runOnUiThread(new Runnable() {
                public void run() {
                    String folder = prefs.getString("folder_export", "");
                    if (!folder.isEmpty()) {
                        try {
                            Uri tree = Uri.parse(folder);
                            Intent intent = new Intent(Intent.ACTION_VIEW);
                            intent.setDataAndType(tree, "vnd.android.document/root");
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                                    | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(intent);
                            return;
                        } catch (Exception ignored) {
                        }
                    }
                    openFolder();
                }
            });
        }

        /**
         * 网页里的视频交给原生播放器：支持 http(s)、file/content URI 和 data:video base64。
         * base64 会先落到 cacheDir，避免把超大字符串直接塞进 PlayerActivity。
         */
        @JavascriptInterface
        public void openVideo(final String name, final String source) {
            if (source == null || source.isEmpty()) return;
            new Thread(new Runnable() {
                public void run() {
                    try {
                        String target = source;
                        if (source.startsWith("data:video/")) {
                            int comma = source.indexOf(',');
                            if (comma < 0) throw new IllegalArgumentException("无效的视频 data URL");
                            String meta = source.substring(5, comma);
                            String ext = meta.contains("webm") ? ".webm"
                                    : meta.contains("quicktime") ? ".mov" : ".mp4";
                            String base64 = source.substring(comma + 1);
                            final long maxVideoBytes = 80L * 1024 * 1024;
                            if ((long) base64.length() / 4 * 3 > maxVideoBytes + 4) {
                                throw new IllegalArgumentException("内嵌视频超过 80MB，请用文件导入");
                            }
                            File dir = new File(getCacheDir(), "native-videos");
                            if (!dir.exists() && !dir.mkdirs()) {
                                throw new IllegalStateException("无法创建缓存目录");
                            }
                            pruneVideoCache(dir, 24L * 60 * 60 * 1000, 256L * 1024 * 1024);
                            File out = new File(dir, "video_" + System.currentTimeMillis() + ext);
                            decodeBase64ToFile(base64, out, maxVideoBytes);
                            target = out.getAbsolutePath();
                        }
                        final String finalTarget = target;
                        runOnUiThread(new Runnable() {
                            public void run() {
                                Intent intent = new Intent(MainActivity.this, PlayerActivity.class);
                                intent.putExtra(PlayerActivity.EXTRA_SOURCE, finalTarget);
                                intent.putExtra(PlayerActivity.EXTRA_TITLE,
                                        name == null || name.isEmpty() ? "视频" : name);
                                startActivity(intent);
                            }
                        });
                    } catch (final Exception e) {
                        runOnUiThread(new Runnable() {
                            public void run() {
                                toast("打开视频失败：" + e.getMessage());
                            }
                        });
                    }
                }
            }).start();
        }

        /* ---------- SAF 文件夹选择 / 保存 ---------- */

        @JavascriptInterface
        public void pickFolder(final String kind) {
            final String safeKind = kind == null ? "export" : kind;
            runOnUiThread(new Runnable() {
                public void run() {
                    pickFolderInternal(safeKind);
                }
            });
        }

        @JavascriptInterface
        public String getFolderName(String kind) {
            return prefs.getString("folder_name_" + kind, "");
        }

        @JavascriptInterface
        public String getVideoDir() {
            return mediaDir == null ? "" : mediaDir.getAbsolutePath();
        }

        /* ---------- 图片磁盘存储 ---------- */

        @JavascriptInterface
        public void pickImage() {
            runOnUiThread(new Runnable() {
                public void run() {
                    pickImageInternal();
                }
            });
        }

        @JavascriptInterface
        public void pickWallImages() {
            runOnUiThread(new Runnable() {
                public void run() {
                    pickWallImagesInternal();
                }
            });
        }

        @JavascriptInterface
        public String getImageDir() {
            return imagesDir == null ? "" : imagesDir.getAbsolutePath();
        }

        /* ---------- 备忘录 ---------- */

        @JavascriptInterface
        public String getMemoDir() {
            return memoDir == null ? "" : memoDir.getAbsolutePath();
        }

        @JavascriptInterface
        public String saveMemo(String name, String content) {
            return saveMemoInternal(name, content);
        }

        @JavascriptInterface
        public String deleteMemo(String uri, String path, String name) {
            return deleteMemoInternal(uri, path, name);
        }

        /* ---------- 内存 / 缓存 / 下载 ---------- */

        @JavascriptInterface
        public String getMemoryInfo() {
            return memoryInfoJson();
        }

        @JavascriptInterface
        public void clearCache() {
            clearCacheInternal();
        }

        @JavascriptInterface
        public String getDownloadDir() {
            File base = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (base == null) base = getFilesDir();
            return new File(base, "menu-downloads").getAbsolutePath();
        }

        @JavascriptInterface
        public void downloadFile(final String url, final String name, final int threads) {
            downloadFileInternal(url, name, threads);
        }

        @JavascriptInterface
        public void cancelDownload() {
            downloadCancelled = true;
            synchronized (activeDownloads) {
                for (HttpURLConnection conn : activeDownloads) {
                    try { conn.disconnect(); } catch (Exception ignored) { }
                }
                activeDownloads.clear();
            }
        }

        @JavascriptInterface
        public void startP2PMagnet(final String magnet) {
            runOnUiThread(new Runnable() {
                public void run() {
                    String value = magnet == null ? "" : magnet.trim();
                    String lower = value.toLowerCase(Locale.ROOT);
                    if (value.length() < 20 || !lower.startsWith("magnet:?") || !lower.contains("xt=urn:btih:")) {
                        toast("请输入有效的磁力链接");
                        return;
                    }
                    requestNotificationPermissionIfNeeded();
                    if (p2pBinder != null) p2pBinder.startMagnet(value);
                    else toast("P2P 服务正在启动，请稍后再试");
                }
            });
        }

        @JavascriptInterface
        public void pickTorrentP2P() {
            runOnUiThread(new Runnable() {
                public void run() {
                    requestNotificationPermissionIfNeeded();
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("*/*");
                        intent.putExtra(Intent.EXTRA_MIME_TYPES,
                                new String[]{"application/x-bittorrent", "application/octet-stream"});
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivityForResult(intent, REQ_TORRENT);
                    } catch (Exception e) {
                        toast("无法打开文件选择器");
                    }
                }
            });
        }

        @JavascriptInterface
        public void cancelP2P() {
            runOnUiThread(new Runnable() {
                public void run() {
                    if (p2pBinder != null) p2pBinder.cancel();
                }
            });
        }

        @JavascriptInterface
        public String webdavUpload(String url, String user, String password, String base64Data) {
            return WebDavClient.upload(url, user, password, base64Data);
        }

        @JavascriptInterface
        public String webdavDownload(String url, String user, String password) {
            return WebDavClient.download(url, user, password);
        }

        @JavascriptInterface
        public void deleteImportedMusic(String url) {
            try {
                if (url == null || !url.startsWith("/media/imported-music/")) return;
                String name = URLDecoder.decode(url.substring("/media/imported-music/".length()), "UTF-8");
                File dir = new File(mediaDir, "imported-music").getCanonicalFile();
                File file = new File(dir, name).getCanonicalFile();
                String root = dir.getCanonicalPath();
                if (!file.getPath().startsWith(root + File.separator)) return;
                if (file.isFile()) file.delete();
            } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void cancelMusicImport() {
            musicImportCancelled = true;
        }

        @JavascriptInterface
        public void pickMusicFolder() {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                        startActivityForResult(intent, REQ_MUSIC_FOLDER);
                    } catch (Throwable e) {
                        toast("无法打开文件夹选择器");
                    }
                }
            });
        }

        @JavascriptInterface
        public void pickFontFolder() {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                        startActivityForResult(intent, REQ_FONT_FOLDER);
                    } catch (Throwable e) {
                        toast("无法打开字体文件夹选择器");
                    }
                }
            });
        }

        @JavascriptInterface
        public void refreshFontFolder() {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        String uri = prefs.getString("folder_font", "");
                        if (uri == null || uri.isEmpty()) {
                            notifyJsOnUi("onNativeFontsImported", listFontsJson(""));
                            return;
                        }
                        if (fontScanning) return;
                        fontScanning = true;
                        try {
                            importFontFolder(Uri.parse(uri), false);
                        } finally {
                            fontScanning = false;
                        }
                    } catch (Throwable e) {
                        notifyJsOnUi("onNativeFontsImported", listFontsJson(""));
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public String listImportedFonts() {
            try {
                return listFontsJson(prefs.getString("folder_name_font", ""));
            } catch (Throwable e) {
                return "{\"fonts\":[]}";
            }
        }

        @JavascriptInterface
        public void pickPdfBook() {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("application/pdf");
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivityForResult(intent, REQ_PDF_BOOK);
                    } catch (Throwable e) {
                        toast("无法打开 PDF 选择器");
                    }
                }
            });
        }

        @JavascriptInterface
        public void cancelPdfImport() {
            pdfBookCancelled = true;
        }

        @JavascriptInterface
        public void deletePdfBook(final String id) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        if (id != null && id.matches("[A-Za-z0-9_-]{1,80}")) {
                            deleteRecursive(new File(mediaDir, "pdfbooks/" + id));
                        }
                    } catch (Throwable ignored) { }
                }
            }).start();
        }

        @JavascriptInterface
        public String deleteBookFile(String name) {
            try {
                String safe = sanitizeFileName(name, ".txt");
                if (safe.isEmpty()) return bookFileResult(false, false, "文件名为空");
                String folderUri = prefs.getString("folder_books", "");
                boolean deleted = false;
                if (!folderUri.isEmpty()) {
                    Uri tree = Uri.parse(folderUri);
                    String docId = DocumentsContract.getTreeDocumentId(tree);
                    Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
                    Cursor c = null;
                    String targetDoc = null;
                    try {
                        c = getContentResolver().query(children,
                                new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                                        DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                                null, null, null);
                        if (c != null) {
                            while (c.moveToNext()) {
                                if (safe.equals(c.getString(1))) {
                                    targetDoc = c.getString(0);
                                    break;
                                }
                            }
                        }
                    } finally {
                        if (c != null) c.close();
                    }
                    if (targetDoc != null) {
                        deleted = DocumentsContract.deleteDocument(getContentResolver(),
                                DocumentsContract.buildDocumentUriUsingTree(tree, targetDoc));
                    }
                    removeTrackedBookFile(safe);
                    return bookFileResult(true, deleted, deleted ? "" : "文件不存在或已被移动");
                }
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) dir = new File(getFilesDir(), "downloads");
                File file = new File(dir, safe);
                if (file.isFile()) deleted = file.delete();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    java.util.Set<String> tracked = new java.util.HashSet<>(
                            prefs.getStringSet("book_files", new java.util.HashSet<String>()));
                    if (tracked.contains(safe)) {
                        Cursor c = null;
                        try {
                            c = getContentResolver().query(MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                                    new String[]{MediaStore.MediaColumns._ID},
                                    MediaStore.MediaColumns.DISPLAY_NAME + "=?",
                                    new String[]{safe}, null);
                            if (c != null) {
                                while (c.moveToNext()) {
                                    Uri uri = android.content.ContentUris.withAppendedId(
                                            MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                                            c.getLong(0));
                                    if (getContentResolver().delete(uri, null, null) > 0) deleted = true;
                                }
                            }
                        } finally {
                            if (c != null) c.close();
                        }
                    }
                }
                removeTrackedBookFile(safe);
                return bookFileResult(true, deleted, deleted ? "" : "文件不存在或已被移动");
            } catch (Throwable e) {
                return bookFileResult(false, false, e.getMessage() == null ? "删除失败" : e.getMessage());
            }
        }

        private String bookFileResult(boolean ok, boolean deleted, String error) {
            try {
                JSONObject o = new JSONObject();
                o.put("ok", ok);
                o.put("deleted", deleted);
                o.put("error", error == null ? "" : error);
                return o.toString();
            } catch (Throwable e) {
                return "{\"ok\":false,\"deleted\":false,\"error\":\"JSON\"}";
            }
        }

        private void removeTrackedBookFile(String name) {
            try {
                java.util.Set<String> tracked = new java.util.HashSet<>(
                        prefs.getStringSet("book_files", new java.util.HashSet<String>()));
                if (tracked.remove(name)) {
                    prefs.edit().putStringSet("book_files", tracked).apply();
                }
            } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public String getHardwareInfo() {
            JSONObject o = new JSONObject();
            try {
                o.put("manufacturer", safe(Build.MANUFACTURER));
                o.put("brand", safe(Build.BRAND));
                o.put("model", safe(Build.MODEL));
                o.put("device", safe(Build.DEVICE));
                o.put("product", safe(Build.PRODUCT));
                o.put("hardware", safe(Build.HARDWARE));
                o.put("board", safe(Build.BOARD));
                o.put("android", safe(Build.VERSION.RELEASE));
                o.put("sdk", Build.VERSION.SDK_INT);
                o.put("patch", safe(Build.VERSION.SECURITY_PATCH));
                o.put("abi", safe(Build.SUPPORTED_ABIS.length > 0 ? Build.SUPPORTED_ABIS[0] : ""));
                o.put("abis", joinArray(Build.SUPPORTED_ABIS));
                o.put("cores", Runtime.getRuntime().availableProcessors());

                ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
                if (am != null) {
                    ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                    am.getMemoryInfo(mi);
                    o.put("ramTotal", mi.totalMem);
                    o.put("ramAvail", mi.availMem);
                }
                File data = Environment.getDataDirectory();
                StatFs sf = new StatFs(data.getAbsolutePath());
                o.put("storageTotal", sf.getTotalBytes());
                o.put("storageFree", sf.getAvailableBytes());

                DisplayMetrics dm = getResources().getDisplayMetrics();
                o.put("screenW", dm.widthPixels);
                o.put("screenH", dm.heightPixels);
                o.put("densityDpi", dm.densityDpi);
                o.put("density", dm.density);

                try {
                    if (Build.VERSION.SDK_INT >= 26) {
                        android.content.pm.PackageInfo wp = WebView.getCurrentWebViewPackage();
                        if (wp != null) o.put("webview", wp.versionName);
                    }
                } catch (Throwable ignored) { }

                try {
                    Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                    if (battery != null) {
                        int level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                        int scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                        o.put("batteryLevel", scale > 0 ? Math.round(level * 100f / scale) : -1);
                        o.put("batteryStatus", battery.getIntExtra(BatteryManager.EXTRA_STATUS, -1));
                        int temp = battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, -1);
                        if (temp > 0) o.put("batteryTemp", temp / 10.0);
                    }
                } catch (Throwable ignored) { }

                try {
                    SensorManager sm = (SensorManager) getSystemService(SENSOR_SERVICE);
                    JSONArray arr = new JSONArray();
                    if (sm != null) {
                        for (Sensor s : sm.getSensorList(Sensor.TYPE_ALL)) {
                            if (arr.length() >= 40) break;
                            if (s != null && s.getName() != null) arr.put(s.getName());
                        }
                    }
                    o.put("sensors", arr);
                } catch (Throwable ignored) { }

                o.put("appVersion", getAppVersionName());
                o.put("packageName", getPackageName());
            } catch (Throwable e) {
                try { o.put("error", String.valueOf(e.getMessage())); } catch (Throwable ignored) { }
            }
            return o.toString();
        }

        @JavascriptInterface
        public String getP2PDir() {
            try {
                if (p2pBinder != null) return p2pBinder.getSaveDir();
                File base = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (base == null) base = getFilesDir();
                return new File(base, "menu-p2p").getAbsolutePath();
            } catch (Throwable e) {
                return "";
            }
        }

        @JavascriptInterface
        public void startCompass() {
            runOnUiThread(new Runnable() {
                public void run() { startCompassInternal(); }
            });
        }

        @JavascriptInterface
        public void stopCompass() {
            runOnUiThread(new Runnable() {
                public void run() { stopCompassInternal(); }
            });
        }

        @JavascriptInterface
        public void startAltimeter() {
            runOnUiThread(new Runnable() {
                public void run() {
                    if (checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{
                                android.Manifest.permission.ACCESS_FINE_LOCATION,
                                android.Manifest.permission.ACCESS_COARSE_LOCATION
                        }, REQ_LOCATION);
                        return;
                    }
                    startAltimeterInternal();
                }
            });
        }

        @JavascriptInterface
        public void stopAltimeter() {
            runOnUiThread(new Runnable() {
                public void run() { stopAltimeterInternal(); }
            });
        }

        @JavascriptInterface
        public void refreshAltitude() {
            runOnUiThread(new Runnable() {
                public void run() { refreshAltitudeInternal(); }
            });
        }

        @JavascriptInterface
        public void openMagnet(final String magnet) {
            runOnUiThread(new Runnable() {
                public void run() {
                    openMagnetInternal(magnet);
                }
            });
        }

        @JavascriptInterface
        public void pickTorrentFile() {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("*/*");
                        intent.putExtra(Intent.EXTRA_MIME_TYPES,
                                new String[]{"application/x-bittorrent", "application/octet-stream"});
                        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivityForResult(intent, REQ_TORRENT);
                    } catch (Exception e) {
                        toast("无法打开文件选择器");
                    }
                }
            });
        }

        @JavascriptInterface
        public void openDownloadFolder() {
            runOnUiThread(new Runnable() {
                public void run() {
                    String folder = prefs.getString("folder_download", "");
                    if (!folder.isEmpty()) {
                        try {
                            Uri tree = Uri.parse(folder);
                            Intent intent = new Intent(Intent.ACTION_VIEW);
                            intent.setDataAndType(tree, "vnd.android.document/root");
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                                    | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(intent);
                            return;
                        } catch (Exception ignored) {
                        }
                    }
                    toast("下载目录：" + getDownloadDir());
                }
            });
        }

        @JavascriptInterface
        public String renameImage(String url, String newName) {
            try {
                File old = resolveImage(url);
                if (old == null || !old.isFile()) return imageResult(false, "", "", "", "图片不存在");
                String ext = extensionOf(old.getName());
                String safe = sanitizeFileName(newName, ext);
                if (!safe.toLowerCase(Locale.US).matches(".*\\.(jpg|jpeg|png|webp|gif|bmp)$")) {
                    safe = safe + ext;
                }
                File target = new File(old.getParentFile(), safe);
                if (target.exists() && !target.getCanonicalPath().equals(old.getCanonicalPath())) {
                    return imageResult(false, "", "", "", "同名文件已存在");
                }
                if (!old.renameTo(target)) return imageResult(false, "", "", "", "重命名失败");
                return imageResult(true, mediaUrl(relativeToMedia(target)), target.getName(),
                        target.getAbsolutePath(), "");
            } catch (Exception e) {
                return imageResult(false, "", "", "", e.getMessage());
            }
        }

        @JavascriptInterface
        public String moveImage(String url, String folder) {
            try {
                File old = resolveImage(url);
                if (old == null || !old.isFile()) return imageResult(false, "", "", "", "图片不存在");
                String safeFolder = sanitizeFolder(folder);
                File dir = safeFolder.isEmpty() ? imagesDir : new File(imagesDir, safeFolder);
                String root = imagesDir.getCanonicalPath();
                if (!dir.getCanonicalPath().equals(root)
                        && !dir.getCanonicalPath().startsWith(root + File.separator)) {
                    return imageResult(false, "", "", "", "目录不合法");
                }
                if (!dir.exists() && !dir.mkdirs()) return imageResult(false, "", "", "", "无法创建目录");
                File target = new File(dir, old.getName());
                if (target.exists() && !target.getCanonicalPath().equals(old.getCanonicalPath())) {
                    return imageResult(false, "", "", "", "目标目录已有同名文件");
                }
                if (!old.renameTo(target)) return imageResult(false, "", "", "", "移动失败");
                return imageResult(true, mediaUrl(relativeToMedia(target)), target.getName(),
                        target.getAbsolutePath(), "");
            } catch (Exception e) {
                return imageResult(false, "", "", "", e.getMessage());
            }
        }

        @JavascriptInterface
        public void deleteImage(String url) {
            try {
                File file = resolveImage(url);
                if (file != null && file.isFile()) file.delete();
            } catch (Exception ignored) {
            }
        }

        /**
         * 旧版 base64 图片迁移：写入磁盘后回调 JS 替换成 URL。
         */
        @JavascriptInterface
        public void importImageData(final String dishId, final int index, final String dataUrl) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        int comma = dataUrl.indexOf(',');
                        if (comma < 0) throw new IllegalArgumentException("无效图片");
                        String meta = dataUrl.substring(5, comma).toLowerCase(Locale.US);
                        String ext = meta.contains("png") ? ".png"
                                : meta.contains("webp") ? ".webp"
                                : meta.contains("gif") ? ".gif" : ".jpg";
                        byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                        String stored = "img_" + System.currentTimeMillis() + "_" +
                                UUID.randomUUID().toString().substring(0, 6) + ext;
                        File out = new File(imagesDir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes);
                        fos.close();
                        final String url = mediaUrl("images/" + stored);
                        final String name = stored;
                        final String size = String.valueOf(bytes.length);
                        runOnUiThread(new Runnable() {
                            public void run() {
                                notifyJs("onNativeImageMigrated", dishId, String.valueOf(index), url, name, size);
                            }
                        });
                    } catch (final Exception e) {
                        runOnUiThread(new Runnable() {
                            public void run() {
                                toast("旧图片迁移失败：" + e.getMessage());
                            }
                        });
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void clearFolder(String kind) {
            prefs.edit()
                    .remove("folder_" + kind)
                    .remove("folder_name_" + kind)
                    .apply();
        }

        /**
         * 保存 JSON 到用户选择的 SAF 文件夹；没选文件夹时回退到系统下载目录。
         * 这样导出菜品库、自动备份都能真正写进用户选择的目录。
         */
        @JavascriptInterface
        public void saveFileEx(final String name, final String base64, final String kind) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        String safe = sanitizeFileName(name, ".json");
                        if ("books".equals(kind)) {
                            try {
                                java.util.Set<String> tracked = new java.util.HashSet<>(
                                        prefs.getStringSet("book_files", new java.util.HashSet<String>()));
                                tracked.add(safe);
                                prefs.edit().putStringSet("book_files", tracked).apply();
                            } catch (Throwable ignored) { }
                        }
                        String folderUri = prefs.getString("folder_" + kind, "");
                        if (folderUri.isEmpty()) {
                            // 未选择目录：沿用原来的系统下载实现
                            saveFile(safe, base64);
                            return;
                        }
                        byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                        writeToTree(Uri.parse(folderUri), safe, bytes);
                        final String display = prefs.getString("folder_name_" + kind, "文件夹");
                        runOnUiThread(new Runnable() {
                            public void run() {
                                toast("已保存到 " + display + "/" + safe);
                            }
                        });
                    } catch (final Exception e) {
                        runOnUiThread(new Runnable() {
                            public void run() {
                                toast("保存失败：" + e.getMessage());
                            }
                        });
                    }
                }
            }).start();
        }

        /* ---------- 视频文件导入（不占 localStorage） ---------- */

        @JavascriptInterface
        public void cancelVideoImport() {
            videoImportCancelled = true;
        }

        @JavascriptInterface
        public String getVideoStorageInfo() {
            JSONObject o = new JSONObject();
            try {
                File dir = mediaDir;
                if (dir == null) dir = getFilesDir();
                StatFs stat = new StatFs(dir.getAbsolutePath());
                o.put("ok", true);
                o.put("free", stat.getAvailableBytes());
                o.put("total", stat.getTotalBytes());
                o.put("dir", dir.getAbsolutePath());
            } catch (Throwable e) {
                try { o.put("ok", false); o.put("message", String.valueOf(e.getMessage())); } catch (Throwable ignored) { }
            }
            return o.toString();
        }

        private final java.util.concurrent.atomic.AtomicInteger storageBreakdownSeq = new java.util.concurrent.atomic.AtomicInteger(0);

        @JavascriptInterface
        public void requestStorageBreakdown(final String requestId) {
            // v3.127: 新请求会使旧扫描尽快停止；只有最新一次扫描结果会回传前端，并带回 requestId 供前端丢弃过时结果
            final int seq = storageBreakdownSeq.incrementAndGet();
            new Thread(new Runnable() {
                public void run() {
                    String json = buildStorageBreakdownJson(seq, requestId);
                    if (json != null && seq == storageBreakdownSeq.get()) {
                        notifyJsOnUi("onStorageBreakdown", json);
                    }
                }
            }, "menu-storage-breakdown").start();
        }

        private void addStorageStat(Map<String, long[]> map, String key, long files, long bytes) {
            if (key == null) return;
            long[] v = map.get(key);
            if (v == null) { v = new long[]{0L, 0L}; map.put(key, v); }
            v[0] += Math.max(0L, files);
            v[1] += Math.max(0L, bytes);
        }

        private String classifyStorageRel(String rel) {
            String r = rel == null ? "" : rel.replace('\\', '/').toLowerCase(Locale.ROOT);
            if (r.startsWith("images/")) return "images";
            if (r.startsWith("videos/")) return "videos";
            if (r.startsWith("pdfbooks/")) return "books";
            if (r.startsWith("fonts/")) return "fonts";
            if (r.startsWith("imported-music/")) return "audio";
            if (r.startsWith("migrated-folders/")) return "migrated";
            String ext = "";
            int slash = r.lastIndexOf('/');
            int dot = r.lastIndexOf('.');
            if (dot > slash) ext = r.substring(dot);
            if (ext.equals(".jpg") || ext.equals(".jpeg") || ext.equals(".png") || ext.equals(".webp")
                    || ext.equals(".gif") || ext.equals(".bmp") || ext.equals(".avif") || ext.equals(".svg") || ext.equals(".heic")) return "images";
            if (ext.equals(".mp4") || ext.equals(".mov") || ext.equals(".mkv") || ext.equals(".avi") || ext.equals(".webm")
                    || ext.equals(".m4v") || ext.equals(".3gp") || ext.equals(".ts") || ext.equals(".flv")) return "videos";
            if (ext.equals(".mp3") || ext.equals(".wav") || ext.equals(".flac") || ext.equals(".aac") || ext.equals(".ogg")
                    || ext.equals(".m4a") || ext.equals(".opus") || ext.equals(".wma")) return "audio";
            if (ext.equals(".ttf") || ext.equals(".otf") || ext.equals(".woff") || ext.equals(".woff2")) return "fonts";
            if (ext.equals(".pdf") || ext.equals(".epub") || ext.equals(".mobi") || ext.equals(".azw3")) return "books";
            if (ext.equals(".doc") || ext.equals(".docx") || ext.equals(".xls") || ext.equals(".xlsx") || ext.equals(".ppt")
                    || ext.equals(".pptx") || ext.equals(".txt") || ext.equals(".md") || ext.equals(".csv") || ext.equals(".json")
                    || ext.equals(".rtf") || ext.equals(".odt")) return "documents";
            return "other";
        }

        private void scanStorageDir(File dir, String relPrefix, String fixedKey, Map<String, long[]> map,
                                    int[] budget, boolean[] truncated, int depth, Set<String> excludeDirs, int seq) {
            if (dir == null || depth > 16) return;
            if (seq != storageBreakdownSeq.get()) return;
            if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; return; }
            File[] list = dir.listFiles();
            if (list == null) return;
            for (File f : list) {
                if (seq != storageBreakdownSeq.get()) return;
                if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; return; }
                String name = f.getName();
                String rel = relPrefix.isEmpty() ? name : relPrefix + "/" + name;
                if (f.isDirectory()) {
                    if (excludeDirs != null && excludeDirs.contains(f.getAbsolutePath())) continue;
                    budget[1]--;
                    scanStorageDir(f, rel, fixedKey, map, budget, truncated, depth + 1, excludeDirs, seq);
                } else if (f.isFile()) {
                    budget[0]--;
                    budget[1]--;
                    long len = 0;
                    try { len = f.length(); } catch (Throwable ignored) { }
                    String key = fixedKey != null ? fixedKey : classifyStorageRel(rel);
                    addStorageStat(map, key, 1L, len);
                }
            }
        }

        private void measureSavTreeStorage(Uri tree, String authority, String parentId, int depth, int[] budget,
                                           long[] fc, boolean[] truncated, Set<String> scannedDirs,
                                           Set<String> countedDocs, int seq) {
            if (seq != storageBreakdownSeq.get()) return;
            if (depth > 8 || parentId == null) return;
            String dirKey = authority + "|" + parentId;
            // v3.127: 跨自定义文件夹共享已扫描目录与已统计文件，避免同一个 SAF 文件夹被选到多个类型时重复计数
            if (scannedDirs.contains(dirKey)) return;
            if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; return; }
            budget[1]--;
            scannedDirs.add(dirKey);
            Cursor c = null;
            try {
                Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
                c = getContentResolver().query(children, new String[]{
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        DocumentsContract.Document.COLUMN_MIME_TYPE,
                        DocumentsContract.Document.COLUMN_SIZE
                }, null, null, null);
                if (c == null) return;
                while (c.moveToNext()) {
                    if (seq != storageBreakdownSeq.get()) return;
                    if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; break; }
                    String docId = c.getString(0);
                    String mime = c.getString(1);
                    long size = c.isNull(2) ? -1 : c.getLong(2);
                    if (docId == null) continue;
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        measureSavTreeStorage(tree, authority, docId, depth + 1, budget, fc, truncated, scannedDirs, countedDocs, seq);
                    } else {
                        String docKey = authority + "|" + docId;
                        if (!countedDocs.add(docKey)) continue;
                        budget[0]--;
                        budget[1]--;
                        fc[0]++;
                        if (size > 0) fc[1] += size;
                    }
                }
            } catch (Throwable ignored) {
            } finally {
                if (c != null) { try { c.close(); } catch (Throwable ignored) { } }
            }
        }

        private String buildStorageBreakdownJson(int seq, String requestId) {
            JSONObject out = new JSONObject();
            try {
                File mediaRoot = (mediaDir != null) ? mediaDir : getFilesDir();
                File memoRoot = memoDir;
                Map<String, long[]> map = new LinkedHashMap<String, long[]>();
                int[] budget = new int[]{200000, 400000};
                boolean[] truncated = new boolean[]{false};
                String mediaPath = mediaRoot.getAbsolutePath();
                String memoPath = memoRoot != null ? memoRoot.getAbsolutePath() : "";
                boolean memoInsideMedia = !memoPath.isEmpty() && (memoPath.equals(mediaPath) || memoPath.startsWith(mediaPath + File.separator));
                boolean mediaInsideMemo = !memoPath.isEmpty() && !memoInsideMedia && mediaPath.startsWith(memoPath + File.separator);
                if (memoInsideMedia) {
                    // 默认备忘目录落在媒体目录内时：先按备忘录归类，再扫媒体并跳过该子目录
                    scanStorageDir(memoRoot, "", "memos", map, budget, truncated, 0, null, seq);
                    Set<String> ex = new HashSet<String>();
                    ex.add(memoPath);
                    scanStorageDir(mediaRoot, "", null, map, budget, truncated, 0, ex, seq);
                } else {
                    scanStorageDir(mediaRoot, "", null, map, budget, truncated, 0, null, seq);
                    if (memoRoot != null && !mediaInsideMemo) {
                        scanStorageDir(memoRoot, "", "memos", map, budget, truncated, 0, null, seq);
                    }
                }
                if (seq != storageBreakdownSeq.get()) return null;
                Set<String> scannedDirs = new HashSet<String>();
                Set<String> countedDocs = new HashSet<String>();
                for (String kind : MIGRATION_FOLDER_KINDS) {
                    if (seq != storageBreakdownSeq.get()) return null;
                    if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; break; }
                    String uriStr = "";
                    try { uriStr = prefs.getString("folder_" + kind, ""); } catch (Throwable ignored) { }
                    if (uriStr == null || uriStr.isEmpty()) continue;
                    try {
                        Uri tree = Uri.parse(uriStr);
                        String authority = tree.getAuthority() == null ? "" : tree.getAuthority();
                        String rootId = DocumentsContract.getTreeDocumentId(tree);
                        long[] fc = new long[]{0L, 0L};
                        boolean[] t2 = new boolean[]{false};
                        measureSavTreeStorage(tree, authority, rootId, 0, budget, fc, t2, scannedDirs, countedDocs, seq);
                        if (t2[0]) truncated[0] = true;
                        if (fc[0] > 0) addStorageStat(map, "folder:" + kind, fc[0], fc[1]);
                    } catch (Throwable ignored) { }
                }
                if (seq != storageBreakdownSeq.get()) return null;
                JSONArray arr = new JSONArray();
                for (Map.Entry<String, long[]> e : map.entrySet()) {
                    if (e.getValue()[0] <= 0) continue;
                    JSONObject c = new JSONObject();
                    c.put("key", e.getKey());
                    c.put("files", e.getValue()[0]);
                    c.put("bytes", e.getValue()[1]);
                    arr.put(c);
                }
                long total = 0, free = 0;
                try {
                    StatFs stat = new StatFs(mediaRoot.getAbsolutePath());
                    total = stat.getTotalBytes();
                    free = stat.getAvailableBytes();
                } catch (Throwable ignored) { }
                out.put("ok", true);
                out.put("source", "android");
                out.put("total", total);
                out.put("free", free);
                out.put("truncated", truncated[0]);
                if (requestId != null && !requestId.isEmpty()) out.put("requestId", requestId);
                out.put("categories", arr);
            } catch (Throwable e) {
                try { out.put("ok", false); out.put("message", String.valueOf(e.getMessage())); } catch (Throwable ignored) { }
            }
            return out.toString();
        }

        @JavascriptInterface
        public void pickVideo() {
            runOnUiThread(new Runnable() {
                public void run() {
                    startVideoPicker();
                }
            });
        }

        /**
         * 把旧版 localStorage 里的 data:video 迁移成磁盘文件，随后回调 JS 替换为 URL。
         */
        @JavascriptInterface
        public void importVideoData(final String dishId, final String name, final String dataUrl) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        int comma = dataUrl.indexOf(',');
                        if (comma < 0) throw new IllegalArgumentException("无效视频");
                        String meta = dataUrl.substring(5, comma);
                        String ext = meta.contains("webm") ? ".webm"
                                : meta.contains("quicktime") ? ".mov" : ".mp4";
                        byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                        String stored = "v_" + System.currentTimeMillis() + "_" +
                                UUID.randomUUID().toString().substring(0, 6) + ext;
                        File out = new File(mediaDir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes);
                        fos.close();
                        String archive = prefs.getString("folder_video", "");
                        if (!archive.isEmpty()) {
                            try {
                                copyFileToTree(Uri.parse(archive), stored, out);
                            } catch (Exception ignored) {
                            }
                        }
                        String url = mediaUrl(stored);
                        final String vUrl = url;
                        final String vName = name == null || name.isEmpty() ? stored : name;
                        final String vSize = String.valueOf(bytes.length);
                        runOnUiThread(new Runnable() {
                            public void run() {
                                notifyJs("onNativeVideoMigrated", dishId, vUrl, vName, vSize);
                            }
                        });
                    } catch (final Exception e) {
                        runOnUiThread(new Runnable() {
                            public void run() {
                                toast("旧视频迁移失败：" + e.getMessage());
                            }
                        });
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void deleteVideo(String url) {
            try {
                int idx = url == null ? -1 : url.indexOf("/media/");
                if (idx < 0) return;
                String name = url.substring(idx + 7);
                if (name.startsWith("videos/")) name = name.substring("videos/".length());
                if (!name.matches("[A-Za-z0-9._-]+")) return;
                File f = new File(mediaDir, name);
                if (!f.exists()) f = new File(new File(mediaDir, "videos"), name);
                f.delete();
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void openVideoDir() {
            final String dir = mediaDir == null ? "" : mediaDir.getAbsolutePath();
            runOnUiThread(new Runnable() {
                public void run() {
                    toast("视频目录：" + dir);
                }
            });
        }

        /* ---------- 首次安装 / 更新同意 ---------- */

        @JavascriptInterface
        public String getLocaleState() {
            try {
                JSONObject o = new JSONObject();
                o.put("saved", prefs.getString("selected_locale", ""));
                o.put("chosen", prefs.getBoolean("locale_chosen", false));
                o.put("followSystem", prefs.getBoolean("locale_follow_system", false));
                org.json.JSONArray system = new org.json.JSONArray();
                LocaleList list = LocaleList.getDefault();
                for (int i = 0; i < list.size(); i++) {
                    Locale locale = list.get(i);
                    if (locale != null) system.put(locale.toLanguageTag());
                }
                o.put("system", system);
                if (Build.VERSION.SDK_INT >= 33) {
                    try {
                        LocaleManager lm = (LocaleManager) getSystemService("locale");
                        if (lm != null) {
                            LocaleList app = lm.getApplicationLocales();
                            org.json.JSONArray appList = new org.json.JSONArray();
                            for (int i = 0; i < app.size(); i++) {
                                Locale locale = app.get(i);
                                if (locale != null) appList.put(locale.toLanguageTag());
                            }
                            o.put("appLocales", appList);
                        }
                    } catch (Throwable ignored) { }
                }
                return o.toString();
            } catch (Throwable e) {
                return "{\"saved\":\"\",\"chosen\":false,\"system\":[]}";
            }
        }

        @JavascriptInterface
        public void setAppLocale(final String tag, final boolean followSystem) {
            try {
                prefs.edit()
                        .putString("selected_locale", tag == null ? "" : tag)
                        .putBoolean("locale_chosen", true)
                        .putBoolean("locale_follow_system", followSystem)
                        .commit();
                if (Build.VERSION.SDK_INT >= 33 && tag != null && !tag.isEmpty()) {
                    runOnUiThread(new Runnable() {
                        public void run() {
                            try {
                                LocaleManager lm = (LocaleManager) getSystemService("locale");
                                if (lm != null) {
                                    LocaleList locales = followSystem
                                            ? LocaleList.getEmptyLocaleList()
                                            : new LocaleList(Locale.forLanguageTag(tag));
                                    lm.setApplicationLocales(locales);
                                }
                            } catch (Throwable ignored) { }
                        }
                    });
                }
            } catch (Throwable ignored) { }
        }

        private int getMediaVolumePercent() {
            return mediaVolumePercent();
        }

        @JavascriptInterface
        public int getMediaVolume() { return getMediaVolumePercent(); }

        @JavascriptInterface
        public void setMediaVolume(final int percent) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        if (audioManager == null) audioManager = (android.media.AudioManager) getSystemService(AUDIO_SERVICE);
                        int max = audioManager.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC);
                        int v = Math.round(Math.max(0, Math.min(100, percent)) * max / 100f);
                        audioManager.setStreamVolume(android.media.AudioManager.STREAM_MUSIC, v, 0);
                        notifyJs("onNativeVolumeChanged", String.valueOf(getMediaVolumePercent()));
                    } catch (Throwable ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void adjustMediaVolume(final int delta) {
            setMediaVolume(getMediaVolumePercent() + delta);
        }

        @JavascriptInterface
        public String getDeviceAbi() {
            try { return android.os.Build.SUPPORTED_ABIS.length > 0 ? android.os.Build.SUPPORTED_ABIS[0] : ""; }
            catch (Throwable e) { return ""; }
        }

        private boolean updateHostAllowed(String host) {
            if (host == null) return false;
            String h = host.toLowerCase(java.util.Locale.US);
            return h.equals("api.github.com") || h.equals("github.com") || h.equals("objects.githubusercontent.com")
                    || h.equals("release-assets.githubusercontent.com")
                    || h.equals("gh-proxy.com") || h.equals("ghproxy.net") || h.equals("gh-proxy.net")
                    || h.equals("ghfast.top") || h.equals("github.moeyy.xyz");
        }

        /**
         * 打开 HTTPS 连接并手动跟随重定向（最多 5 跳）。
         * 每一跳都重新校验协议与主机白名单，防止 302 跳转到白名单外的地址；
         * 浏览器/HttpURLConnection 自带的 setInstanceFollowRedirects(true) 不会复验跳转目标。
         */
        private java.net.HttpURLConnection openChecked(String url, boolean updater, int connectMs, int readMs, String ua, String accept, String denyMsg) throws Exception {
            String current = String.valueOf(url == null ? "" : url).trim();
            for (int hop = 0; hop < 6; hop++) {
                java.net.URL u = new java.net.URL(current);
                if (!"https".equalsIgnoreCase(u.getProtocol())) throw new Exception(denyMsg);
                String host = u.getHost();
                boolean allowed = updater ? updateHostAllowed(host) : externalHostAllowed(host);
                if (!allowed) throw new Exception(denyMsg);
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) u.openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(connectMs);
                c.setReadTimeout(readMs);
                c.setRequestProperty("User-Agent", ua);
                if (accept != null) c.setRequestProperty("Accept", accept);
                int code = c.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    if (loc == null || loc.trim().isEmpty()) throw new Exception("重定向缺少目标地址");
                    current = new java.net.URL(u, loc.trim()).toString();
                    continue;
                }
                return c;
            }
            throw new Exception("重定向次数过多");
        }

        @JavascriptInterface
        public void fetchUpdateJson(final String url) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        java.net.HttpURLConnection c = openChecked(url, true, 8000, 8000, "MenuApp-Updater", "application/vnd.github+json", "不允许的更新地址");
                        int code = c.getResponseCode();
                        java.io.InputStream is = code >= 200 && code < 300 ? c.getInputStream() : c.getErrorStream();
                        java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                        boolean tooLarge = false;
                        if (is != null) { byte[] b = new byte[8192]; int n; while ((n = is.read(b)) > 0) { if (bos.size() + n > 2 * 1024 * 1024) { tooLarge = true; break; } bos.write(b, 0, n); } is.close(); }
                        c.disconnect();
                        if (tooLarge) throw new Exception("更新信息响应过大");
                        String body = new String(bos.toByteArray(), "UTF-8");
                        final String result = code >= 200 && code < 300 ? body : "";
                        runOnUiThread(new Runnable() { public void run() { notifyJs("onNativeUpdateJson", url, code >= 200 && code < 300 ? "1" : "0", result); } });
                    } catch (final Throwable e) {
                        runOnUiThread(new Runnable() { public void run() { notifyJs("onNativeUpdateJson", url, "0", e.getMessage() == null ? "网络失败" : e.getMessage()); } });
                    }
                }
            }).start();
        }


        private boolean externalHostAllowed(String host) {
            if (host == null) return false;
            String h = host.toLowerCase(java.util.Locale.US);
            return h.equals("world.openfoodfacts.org") || h.equals("api.openfoodfacts.org")
                    || h.equals("www.themealdb.com") || h.equals("themealdb.com")
                    || h.equals("api.github.com");
        }

        @JavascriptInterface
        public void fetchExternalJson(final String url) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        java.net.HttpURLConnection c = openChecked(url, false, 9000, 12000, "MenuApp/3.114 (Android)", "application/json", "不允许的外部服务地址");
                        int code = c.getResponseCode();
                        java.io.InputStream is = code >= 200 && code < 300 ? c.getInputStream() : c.getErrorStream();
                        java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                        if (is != null) { byte[] b = new byte[8192]; int n; while ((n = is.read(b)) > 0 && bos.size() < 2 * 1024 * 1024) bos.write(b, 0, n); is.close(); }
                        c.disconnect();
                        String body = new String(bos.toByteArray(), "UTF-8");
                        final String result = code >= 200 && code < 300 ? body : "";
                        runOnUiThread(new Runnable() { public void run() { notifyJs("onNativeExternalJson", url, code >= 200 && code < 300 ? "1" : "0", result); } });
                    } catch (final Throwable e) {
                        runOnUiThread(new Runnable() { public void run() { notifyJs("onNativeExternalJson", url, "0", e.getMessage() == null ? "网络失败" : e.getMessage()); } });
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void downloadUpdate(final String url, final String name, final String expectedSha) {
            new Thread(new Runnable() {
                public void run() {
                    File out = null;
                    java.io.FileOutputStream fos = null;
                    java.io.InputStream is = null;
                    java.net.HttpURLConnection c = null;
                    try {
                        String expected = expectedSha == null ? "" : expectedSha.trim().toLowerCase(java.util.Locale.US);
                        if (!expected.matches("[0-9a-f]{64}")) throw new Exception("缺少有效的安装包 SHA-256，已拒绝下载安装");
                        DownloadService.start(MainActivity.this, "安装包");
                        c = openChecked(url, true, 15000, 60000, "MenuApp-Updater", null, "不允许的下载地址");
                        int code = c.getResponseCode();
                        if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
                        long total = c.getContentLengthLong();
                        is = c.getInputStream();
                        out = UpdateFileProvider.file(MainActivity.this);
                        fos = new java.io.FileOutputStream(out);
                        java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
                        byte[] b = new byte[16384]; long done = 0; long last = 0; int n;
                        while ((n = is.read(b)) > 0) {
                            fos.write(b, 0, n); md.update(b, 0, n); done += n;
                            long now = System.currentTimeMillis();
                            if (now - last > 250) { last = now; final int pct = total > 0 ? (int)(done*100/total) : -1; final long d = done, t = total; runOnUiThread(new Runnable(){public void run(){notifyJs("onNativeUpdateProgress", String.valueOf(pct), String.valueOf(d), String.valueOf(t));}}); }
                        }
                        fos.flush();
                        fos.close(); fos = null;
                        is.close(); is = null;
                        c.disconnect(); c = null;
                        StringBuilder hex = new StringBuilder();
                        for (byte x : md.digest()) hex.append(String.format("%02x", x & 0xff));
                        String actual = hex.toString();
                        if (!expected.equals(actual)) {
                            throw new Exception("安装包 SHA-256 校验失败，已删除下载文件");
                        }
                        String sigErr = verifyUpdateApkSignature(out);
                        if (sigErr != null) {
                            throw new Exception(sigErr);
                        }
                        final File doneFile = out;
                        runOnUiThread(new Runnable(){public void run(){notifyJs("onNativeUpdateProgress","100",String.valueOf(doneFile.length()),String.valueOf(doneFile.length()));}});
                        installUpdateApk();
                    } catch (final Throwable e) {
                        // 下载中断/校验失败：关闭流并删除半截 APK，避免残留损坏文件与文件描述符泄漏
                        try { if (fos != null) fos.close(); } catch (Throwable ignored) { }
                        try { if (is != null) is.close(); } catch (Throwable ignored) { }
                        try { if (c != null) c.disconnect(); } catch (Throwable ignored) { }
                        if (out != null) { try { out.delete(); } catch (Throwable ignored) { } }
                        DownloadService.stop(MainActivity.this);
                        runOnUiThread(new Runnable(){public void run(){notifyJs("onNativeUpdateError", e.getMessage() == null ? "下载失败" : e.getMessage());}});
                    }
                }
            }).start();
        }

        private String verifyUpdateApkSignature(File apk) {
            try {
                android.content.pm.PackageManager pm = getPackageManager();
                android.content.pm.PackageInfo archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(), android.content.pm.PackageManager.GET_SIGNATURES);
                if (archive == null) return "安装包无法解析";
                if (!getPackageName().equals(archive.packageName)) return "安装包包名与当前应用不一致";
                android.content.pm.PackageInfo own = pm.getPackageInfo(getPackageName(), android.content.pm.PackageManager.GET_SIGNATURES);
                if (archive.signatures == null || archive.signatures.length == 0 || own.signatures == null || own.signatures.length == 0) return "无法读取安装包签名";
                java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
                String a = hexOf(md.digest(archive.signatures[0].toByteArray()));
                String o = hexOf(md.digest(own.signatures[0].toByteArray()));
                if (!a.equals(o)) return "安装包签名与当前应用不一致，已拒绝安装";
                long newCode = android.os.Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode;
                long oldCode = android.os.Build.VERSION.SDK_INT >= 28 ? own.getLongVersionCode() : own.versionCode;
                if (newCode <= oldCode) return "安装包版本未高于当前版本，已拒绝安装";
                return null;
            } catch (Throwable e) {
                return "安装包签名校验失败：" + (e.getMessage() == null ? "未知错误" : e.getMessage());
            }
        }

        private String hexOf(byte[] bytes) {
            StringBuilder sb = new StringBuilder();
            for (byte x : bytes) sb.append(String.format("%02x", x & 0xff));
            return sb.toString();
        }

        @JavascriptInterface
        public void installUpdateApk() {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        File f = UpdateFileProvider.file(MainActivity.this);
                        if (!f.isFile() || f.length() < 1024) { toast("安装包不存在"); return; }
                        if (android.os.Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                            toast("请允许本应用安装未知应用后重试");
                            try {
                                Intent i = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                        Uri.parse("package:" + getPackageName()));
                                pendingUpdateInstall = true;
                                startActivity(i);
                            } catch (Throwable ignored) { pendingUpdateInstall = false; }
                            return;
                        }
                        Uri uri = Uri.parse("content://" + UpdateFileProvider.AUTHORITY + "/" + UpdateFileProvider.FILE_NAME);
                        Intent i = new Intent(Intent.ACTION_VIEW);
                        i.setDataAndType(uri, "application/vnd.android.package-archive");
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                        DownloadService.stop(MainActivity.this);
                    } catch (Throwable e) { toast("安装失败：" + e.getMessage()); }
                }
            });
        }

        @JavascriptInterface
        public void vibrate(final int ms) {
            try {
                android.os.Vibrator v = (android.os.Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                if (android.os.Build.VERSION.SDK_INT >= 26) {
                    v.vibrate(android.os.VibrationEffect.createOneShot(Math.max(10, Math.min(300, ms)), android.os.VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(Math.max(10, Math.min(300, ms)));
                }
            } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void speakText(final String text) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        if (tts == null) {
                            tts = new android.speech.tts.TextToSpeech(MainActivity.this, new android.speech.tts.TextToSpeech.OnInitListener() {
                                public void onInit(int status) {
                                    try {
                                        if (status == android.speech.tts.TextToSpeech.SUCCESS) {
                                            tts.setLanguage(java.util.Locale.CHINA);
                                            tts.speak(text == null ? "" : text, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "menu-cook");
                                        }
                                    } catch (Throwable ignored) { }
                                }
                            });
                        } else {
                            tts.speak(text == null ? "" : text, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "menu-cook");
                        }
                    } catch (Throwable e) { toast("语音朗读不可用"); }
                }
            });
        }

        @JavascriptInterface
        public void stopSpeakText() {
            try { if (tts != null) tts.stop(); } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public boolean hasTtsEngine() {
            try {
                android.content.Intent i = new android.content.Intent(android.speech.tts.TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE);
                return !getPackageManager().queryIntentServices(i, 0).isEmpty();
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean isVoiceInputAvailable() {
            try {
                return android.os.Build.VERSION.SDK_INT >= 8
                        && android.speech.SpeechRecognizer.isRecognitionAvailable(MainActivity.this);
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public void startVoiceCommand() {
            runOnUiThread(new Runnable() { public void run() { startVoiceInternal(); } });
        }

        @JavascriptInterface
        public void stopVoiceCommand() {
            runOnUiThread(new Runnable() { public void run() { stopVoiceInternal(); } });
        }

        @JavascriptInterface
        public String ocrImage(final String dataUrl) {
            // 本地 OCR 插件位：如后续接入 ML Kit 动态模块/系统 OCR，可提供 com.dsh.menu.OcrEngineImpl.recognize(String) 返回同格式 JSON
            try {
                Class<?> c = Class.forName("com.dsh.menu.OcrEngineImpl");
                java.lang.reflect.Method m = c.getMethod("recognize", String.class);
                Object r = m.invoke(null, dataUrl == null ? "" : dataUrl);
                if (r != null) return String.valueOf(r);
            } catch (Throwable ignored) { }
            return "{\"ok\":false,\"reason\":\"engine_missing\"}";
        }


        @JavascriptInterface
        public void saveBackupToDocument(final String json, final String name) {
            try {
                pendingCloudBackupBytes = (json == null ? "{}" : json).getBytes("UTF-8");
                pendingCloudBackupName = name == null ? "menu-backup.json" : name;
                runOnUiThread(new Runnable() { public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        i.addCategory(Intent.CATEGORY_OPENABLE);
                        i.setType("application/json");
                        i.putExtra(Intent.EXTRA_TITLE, pendingCloudBackupName);
                        startActivityForResult(i, REQ_CLOUD_BACKUP);
                    } catch (Throwable e) { notifyJs("onCloudBackupError", "无法打开文件选择器"); }
                }});
            } catch (Throwable e) { notifyJs("onCloudBackupError", "备份编码失败"); }
        }

        @JavascriptInterface
        public void shareBackupToCloud(final String json, final String name, final String target) {
            new Thread(new Runnable() { public void run() {
                try {
                    File f = BackupFileProvider.file(MainActivity.this);
                    java.io.FileOutputStream fos = new java.io.FileOutputStream(f);
                    fos.write((json == null ? "{}" : json).getBytes("UTF-8"));
                    fos.close();
                    Uri uri = Uri.parse("content://" + BackupFileProvider.AUTHORITY + "/" + BackupFileProvider.FILE_NAME);
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("application/json");
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.putExtra(Intent.EXTRA_SUBJECT, name == null ? "菜单备份" : name);
                    send.putExtra(Intent.EXTRA_TEXT, "菜单 App 完整备份");
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    final Intent finalSend = send;
                    runOnUiThread(new Runnable() { public void run() {
                        try {
                            String[] candidates;
                            if ("baidu".equals(target)) candidates = new String[]{"com.baidu.netdisk", "com.baidu.netdisk.lite"};
                            else if ("quark".equals(target)) candidates = new String[]{"com.quark.browser", "com.quark.quark", "com.quark.browser.lite"};
                            else candidates = new String[]{};
                            for (String pkg : candidates) {
                                try {
                                    Intent direct = new Intent(finalSend);
                                    direct.setPackage(pkg);
                                    startActivity(direct);
                                    notifyJs("onCloudBackupShared", target);
                                    return;
                                } catch (Throwable ignored) { }
                            }
                            Intent chooser = Intent.createChooser(finalSend, "选择网盘或应用保存备份");
                            startActivity(chooser);
                            notifyJs("onCloudBackupShared", "chooser");
                        } catch (Throwable e) { notifyJs("onCloudBackupError", "没有可用的分享应用"); }
                    }});
                } catch (Throwable e) { notifyJs("onCloudBackupError", "生成备份文件失败"); }
            }}).start();
        }


        @JavascriptInterface
        public void chooseRestoreTree() {
            runOnUiThread(new Runnable() { public void run() {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    startActivityForResult(i, REQ_RESTORE_TREE);
                } catch (Throwable e) { notifyJs("onRestoreTreePicked", ""); }
            }});
        }

        @JavascriptInterface
        public String getRestoreTreeName() {
            return prefs.getString("restore_tree_name", "");
        }

        @JavascriptInterface
        public String getRestoreTreeUri() {
            return prefs.getString("restore_tree_uri", "");
        }

        @JavascriptInterface
        public void clearRestoreTree() {
            String uri = prefs.getString("restore_tree_uri", "");
            try {
                if (!uri.isEmpty()) getContentResolver().releasePersistableUriPermission(Uri.parse(uri),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (Throwable ignored) { }
            prefs.edit().remove("restore_tree_uri").remove("restore_tree_name").apply();
        }

        private String findChildDoc(Uri tree, String parentDocId, String name, boolean wantDir) {
            try {
                Uri children = android.provider.DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentDocId);
                android.database.Cursor c = getContentResolver().query(children, new String[]{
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
            } catch (Throwable ignored) { }
            return null;
        }

        private boolean writeToRestoreTree(String relativePath, String base64) {
            try {
                String treeStr = prefs.getString("restore_tree_uri", "");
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
                        Uri created = android.provider.DocumentsContract.createDocument(getContentResolver(), parent,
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
                    try { android.provider.DocumentsContract.deleteDocument(getContentResolver(),
                            android.provider.DocumentsContract.buildDocumentUriUsingTree(tree, old)); } catch (Throwable ignored) { }
                }
                byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                if (bytes.length <= 0 || bytes.length > 20 * 1024 * 1024) return false;
                String mime = safeName.toLowerCase().endsWith(".png") ? "image/png" : safeName.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
                Uri file = android.provider.DocumentsContract.createDocument(getContentResolver(), parentUri, mime, safeName);
                if (file == null) return false;
                java.io.OutputStream os = getContentResolver().openOutputStream(file);
                if (os == null) return false;
                os.write(bytes); os.flush(); os.close();
                return true;
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean saveRestoreFile(final String relativePath, final String base64) {
            return writeToRestoreTree(relativePath, base64);
        }


        @JavascriptInterface
        public boolean restoreMediaFile(final String folder, final String name, final String base64) {
            try {
                if (mediaRestore == null) mediaRestore = new NativeMediaRestore(mediaDir);
                return mediaRestore.restoreMedia(folder, name, base64, false);
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean restoreImageFile(final String name, final String base64) {
            try {
                if (mediaRestore == null) mediaRestore = new NativeMediaRestore(mediaDir);
                return mediaRestore.restoreMedia("images", name, base64, true);
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean beginMediaRestore() {
            try {
                if (mediaRestore == null) mediaRestore = new NativeMediaRestore(mediaDir);
                return mediaRestore.begin();
            } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean commitMediaRestore() {
            try { return mediaRestore != null && mediaRestore.commit(); } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean rollbackMediaRestore() {
            try { return mediaRestore != null && mediaRestore.rollback(); } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public String getMediaRestoreStatus() {
            try {
                JSONObject o = new JSONObject();
                o.put("active", mediaRestore != null && mediaRestore.isActive());
                o.put("committing", mediaRestore != null && mediaRestore.isCommitting());
                return o.toString();
            } catch (Throwable e) { return "{}"; }
        }

        @JavascriptInterface
        public String createNativeTask(String type, long timeoutMs) {
            try { return taskManager == null ? "" : taskManager.startTask(type, timeoutMs); } catch (Throwable e) { return ""; }
        }

        @JavascriptInterface
        public boolean completeNativeTask(String id, boolean ok, String payload) {
            try { return taskManager != null && taskManager.complete(id, ok, payload); } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean failNativeTask(String id, String message) {
            try { return taskManager != null && taskManager.complete(id, false, message); } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public boolean cancelNativeTask(String id) {
            try { return taskManager != null && taskManager.cancel(id); } catch (Throwable e) { return false; }
        }

        @JavascriptInterface
        public String getNativeTask(String id) {
            try { return taskManager == null ? "{}" : taskManager.getTaskJson(id); } catch (Throwable e) { return "{}"; }
        }

        @JavascriptInterface
        public String getNativeTaskStats() {
            try { return taskManager == null ? "{}" : taskManager.snapshotJson(); } catch (Throwable e) { return "{}"; }
        }

        @JavascriptInterface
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
                        if (imagesDir == null || (!imagesDir.exists() && !imagesDir.mkdirs())) throw new IllegalArgumentException("图片目录不可用");
                        String stored = "wall_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6) + ".jpg";
                        File out = new File(imagesDir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes); fos.close();
                        url = mediaUrl("images/" + stored);
                        ok = true;
                    } catch (Throwable e) { url = String.valueOf(e.getMessage()); }
                    if (taskManager != null) taskManager.complete(taskId, ok, url);
                }
            }).start();
        }

        @JavascriptInterface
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
                        if (imagesDir == null || (!imagesDir.exists() && !imagesDir.mkdirs())) throw new IllegalArgumentException("图片目录不可用");
                        String stored = "diary_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6) + ".jpg";
                        File out = new File(imagesDir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes); fos.close();
                        url = mediaUrl("images/" + stored);
                        ok = true;
                    } catch (Throwable e) { url = String.valueOf(e.getMessage()); }
                    if (taskManager != null) taskManager.complete(taskId, ok, url);
                }
            }).start();
        }

        @JavascriptInterface
        public String baiduNetdiskUpload(String token, String remotePath, String base64Data) {
            return BaiduNetdiskClient.upload(token, remotePath, base64Data);
        }

        @JavascriptInterface
        public String baiduNetdiskDownload(String token, String remotePath) {
            return BaiduNetdiskClient.download(token, remotePath);
        }

        @JavascriptInterface
        public void saveWallPhoto(final String dataUrl) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        int comma = dataUrl == null ? -1 : dataUrl.indexOf(',');
                        if (comma < 0) throw new IllegalArgumentException("无效图片");
                        byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                        if (bytes.length > 8 * 1024 * 1024) throw new IllegalArgumentException("图片太大");
                        if (imagesDir == null || (!imagesDir.exists() && !imagesDir.mkdirs())) throw new IllegalArgumentException("图片目录不可用");
                        String stored = "wall_" + System.currentTimeMillis() + "_" +
                                UUID.randomUUID().toString().substring(0, 6) + ".jpg";
                        File out = new File(imagesDir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes); fos.close();
                        final String url = mediaUrl("images/" + stored);
                        runOnUiThread(new Runnable() { public void run() { notifyJs("onNativeWallPhoto", url); } });
                    } catch (Throwable e) {
                        runOnUiThread(new Runnable() { public void run() { notifyJs("onNativeWallPhoto", ""); } });
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void saveDiaryPhoto(final String dataUrl) {
            new Thread(new Runnable() {
                public void run() {
                    try {
                        int comma = dataUrl == null ? -1 : dataUrl.indexOf(',');
                        if (comma < 0) throw new IllegalArgumentException("无效照片");
                        byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                        if (bytes.length > 8 * 1024 * 1024) throw new IllegalArgumentException("照片太大");
                        if (imagesDir == null || (!imagesDir.exists() && !imagesDir.mkdirs())) throw new IllegalArgumentException("图片目录不可用");
                        String stored = "diary_" + System.currentTimeMillis() + "_" +
                                UUID.randomUUID().toString().substring(0, 6) + ".jpg";
                        File out = new File(imagesDir, stored);
                        FileOutputStream fos = new FileOutputStream(out);
                        fos.write(bytes); fos.close();
                        final String url = mediaUrl("images/" + stored);
                        runOnUiThread(new Runnable() {
                            public void run() { notifyJs("onNativeDiaryPhoto", url); }
                        });
                    } catch (final Exception e) {
                        runOnUiThread(new Runnable() {
                            public void run() { notifyJs("onNativeDiaryPhoto", ""); }
                        });
                    }
                }
            }).start();
        }

        @JavascriptInterface
        public void exportMigrationArchive(final String backupJson, final String metaJson) {
            new Thread(new Runnable() {
                public void run() {
                    String out;
                    try { out = exportMigrationArchiveInternal(backupJson, metaJson); }
                    catch (Throwable e) { out = migrationErrorJson(false, e.getMessage() == null ? "打包失败" : e.getMessage()); }
                    notifyJsOnUi("onMigrationArchiveExported", out);
                }
            }, "migration-export").start();
        }

        @JavascriptInterface
        public void pickMigrationArchive() {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        i.addCategory(Intent.CATEGORY_OPENABLE);
                        i.setType("*/*");
                        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip", "application/x-zip-compressed", "application/octet-stream"});
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivityForResult(i, REQ_MIGRATION_IMPORT);
                    } catch (Throwable e) {
                        notifyJs("onMigrationArchivePicked", migrationErrorJson(false, "无法打开文件选择器"), "");
                    }
                }
            });
        }

        @JavascriptInterface
        public void commitMigrationArchive(final String token) {
            new Thread(new Runnable() {
                public void run() {
                    String out = commitMigrationArchiveInternal(token);
                    notifyJsOnUi("onMigrationArchiveCommitted", out);
                }
            }, "migration-commit").start();
        }

        @JavascriptInterface
        public void cancelMigrationArchive(final String token) {
            new Thread(new Runnable() {
                public void run() { cleanupMigrationStaging(token); }
            }, "migration-cancel").start();
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean on) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        if (on) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                        else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } catch (Throwable ignored) { }
                }
            });
        }

        @JavascriptInterface
        public String startLanSync() {
            try { return LanSyncServer.get().start().toString(); }
            catch (Throwable e) { return "{\"ok\":false,\"error\":\"" + e.getMessage() + "\"}"; }
        }

        @JavascriptInterface
        public void stopLanSync() {
            try { LanSyncServer.get().stop(); } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void updateLanSyncData(final String json) {
            try { LanSyncServer.get().setHostData(json); } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public String getLanSyncPending() {
            try { return LanSyncServer.get().getPending(); } catch (Throwable ignored) { return ""; }
        }

        @JavascriptInterface
        public void startCookingAlarm(final String json) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        requestNotificationPermissionIfNeeded();
                        Intent intent = new Intent(MainActivity.this, CookingTimerService.class);
                        intent.setAction(CookingTimerService.ACTION_START);
                        intent.putExtra(CookingTimerService.EXTRA_JSON, json == null ? "{}" : json);
                        if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent);
                        else startService(intent);
                    } catch (Throwable e) {
                        android.util.Log.w("MenuApp", "startCookingAlarm failed: " + e);
                    }
                }
            });
        }

        @JavascriptInterface
        public void stopCookingAlarm() {
            try { stopService(new Intent(MainActivity.this, CookingTimerService.class)); }
            catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void startSimpleTimers(final String json) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        requestNotificationPermissionIfNeeded();
                        Intent intent = new Intent(MainActivity.this, SimpleTimerService.class);
                        intent.setAction(SimpleTimerService.ACTION_START);
                        intent.putExtra(SimpleTimerService.EXTRA_JSON, json == null ? "{}" : json);
                        if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent);
                        else startService(intent);
                    } catch (Throwable e) {
                        Log.w("MenuApp", "startSimpleTimers failed: " + e);
                    }
                }
            });
        }

        @JavascriptInterface
        public void stopSimpleTimers() {
            try {
                Intent intent = new Intent(MainActivity.this, SimpleTimerService.class);
                intent.setAction(SimpleTimerService.ACTION_STOP);
                stopService(intent);
            } catch (Throwable ignored) { /* 无服务可停时忽略 */ }
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
                long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? info.getLongVersionCode() : info.versionCode;
                String name = info.versionName == null ? "unknown" : info.versionName;
                return name + " (" + code + ")";
            } catch (Exception e) {
                return "unknown";
            }
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() {
                public void run() {
                    stopAlarmInternal();
                    finishAffinity();
                }
            });
        }

        /* ---------- 计时器铃声 ---------- */

        @JavascriptInterface
        public void pickAlarmSound() {
            runOnUiThread(new Runnable() {
                public void run() {
                    pickSystemAlarm();
                }
            });
        }

        @JavascriptInterface
        public void pickAlarmFile() {
            runOnUiThread(new Runnable() {
                public void run() {
                    pickAlarmFileInternal();
                }
            });
        }

        @JavascriptInterface
        public void playAlarmSound() {
            playAlarmInternal();
        }

        @JavascriptInterface
        public void stopAlarmSound() {
            stopAlarmInternal();
        }

        @JavascriptInterface
        public String getAlarmSoundName() {
            return alarmName();
        }

        @JavascriptInterface
        public void clearAlarmSound() {
            stopAlarmInternal();
            prefs.edit()
                    .remove("alarm_uri")
                    .remove("alarm_name")
                    .remove("alarm_file")
                    .apply();
            notifyJs("onAlarmSoundPicked", "系统默认闹钟");
        }
    }

    /* ---------------------------------------------------------------
       SAF 文件夹 / 视频文件辅助
       --------------------------------------------------------------- */

    private void pickFolderInternal(String kind) {
        pendingFolderKind = kind;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        try {
            startActivityForResult(intent, REQ_DIR);
        } catch (Exception e) {
            pendingFolderKind = null;
            toast("无法打开文件夹选择器：" + e.getMessage());
        }
    }

    private void startVideoPicker() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("video/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivityForResult(intent, REQ_VIDEO);
        } catch (Exception e) {
            toast("无法打开视频选择器：" + e.getMessage());
        }
    }

    private void importPickedVideo(final Uri uri) {
        videoImportCancelled = false;
        videoImportTotalBytes = 0;
        importDialog = ProgressDialog.show(this, "导入视频", "正在检查文件与存储空间…", true, true);
        importDialog.setOnCancelListener(new DialogInterface.OnCancelListener() {
            public void onCancel(DialogInterface dialog) {
                videoImportCancelled = true;
            }
        });
        new Thread(new Runnable() {
            public void run() {
                InputStream in = null;
                FileOutputStream out = null;
                File file = null;
                boolean cancelled = false;
                try {
                    String display = queryDisplayName(uri);
                    String mime = getContentResolver().getType(uri);
                    String ext = extensionFor(display, mime);
                    long sourceSize = -1;
                    Cursor sizeCursor = null;
                    try {
                        sizeCursor = getContentResolver().query(uri,
                                new String[]{OpenableColumns.SIZE}, null, null, null);
                        if (sizeCursor != null && sizeCursor.moveToFirst()) {
                            int idx = sizeCursor.getColumnIndex(OpenableColumns.SIZE);
                            if (idx >= 0 && !sizeCursor.isNull(idx)) sourceSize = sizeCursor.getLong(idx);
                        }
                    } catch (Throwable ignored) {
                    } finally {
                        if (sizeCursor != null) sizeCursor.close();
                    }
                    if (sourceSize > 0) {
                        long free = new StatFs(mediaDir.getAbsolutePath()).getAvailableBytes();
                        if (free < sourceSize + 300L * 1024 * 1024) {
                            throw new IOException("存储空间不足：视频 " + formatBytes(sourceSize)
                                    + "，可用 " + formatBytes(free));
                        }
                    }
                    final long expectedSize = sourceSize;
                    String stored = "v_" + System.currentTimeMillis() + "_" +
                            UUID.randomUUID().toString().substring(0, 6) + ext;
                    file = new File(mediaDir, stored);
                    in = getContentResolver().openInputStream(uri);
                    if (in == null) throw new IOException("无法读取视频");
                    out = new FileOutputStream(file);
                    byte[] buf = new byte[1024 * 1024];
                    int n;
                    long total = 0;
                    long nextNotify = 0;
                    long notifyStep = expectedSize > 0 ? Math.max(16L * 1024 * 1024, expectedSize / 100) : 16L * 1024 * 1024;
                    while ((n = in.read(buf)) > 0) {
                        if (videoImportCancelled) {
                            cancelled = true;
                            break;
                        }
                        out.write(buf, 0, n);
                        total += n;
                        videoImportTotalBytes = total;
                        if (total >= nextNotify) {
                            int percent = expectedSize > 0 ? (int) Math.min(99, total * 100 / expectedSize) : -1;
                            notifyJsOnUi("onNativeVideoImportProgress", String.valueOf(percent),
                                    String.valueOf(total), String.valueOf(expectedSize));
                            nextNotify = total + notifyStep;
                        }
                    }
                    out.close();
                    out = null;
                    in.close();
                    in = null;
                    if (cancelled) {
                        file.delete();
                        notifyJsOnUi("onNativeVideoImportCancelled", "");
                        return;
                    }
                    if (expectedSize > 0 && total != expectedSize) {
                        file.delete();
                        throw new IOException("复制不完整：应为 " + formatBytes(expectedSize)
                                + "，实际 " + formatBytes(total));
                    }
                    String archive = prefs.getString("folder_video", "");
                    if (!archive.isEmpty()) {
                        long afterFree = new StatFs(mediaDir.getAbsolutePath()).getAvailableBytes();
                        if (total > 1024L * 1024 * 1024) {
                            notifyJsOnUi("onNativeVideoImportNotice", "视频超过 1GB，已跳过额外备份目录，避免重复占用空间");
                        } else if (afterFree > total + 200L * 1024 * 1024) {
                            try {
                                copyFileToTree(Uri.parse(archive), stored, file);
                            } catch (Exception ignored) {
                            }
                        }
                    }
                    final String url = mediaUrl(stored);
                    final String vName = display == null || display.isEmpty() ? stored : display;
                    final String vSize = String.valueOf(total);
                    final long finalTotal = total;
                    runOnUiThread(new Runnable() {
                        public void run() {
                            dismissImportDialog();
                            notifyJs("onNativeVideoPicked", vName, url, vSize);
                            toast("视频已保存到手机：" + vName + " · " + formatBytes(finalTotal));
                        }
                    });
                } catch (final Exception e) {
                    if (file != null) file.delete();
                    runOnUiThread(new Runnable() {
                        public void run() {
                            dismissImportDialog();
                            toast("导入视频失败：" + e.getMessage());
                        }
                    });
                } finally {
                    try { if (in != null) in.close(); } catch (Exception ignored) { }
                    try { if (out != null) out.close(); } catch (Exception ignored) { }
                }
            }
        }).start();
    }

    /* ---------------------------------------------------------------
       计时器铃声
       --------------------------------------------------------------- */

    /** v3.138 Android 13+ 优先系统 Photo Picker（无需存储权限），旧系统回退 SAF/GET_CONTENT。 */
    private boolean launchImagePicker(int requestCode, String chooserTitle) {
        if (Build.VERSION.SDK_INT >= 33) {
            try {
                Intent pick = new Intent(MediaStore.ACTION_PICK_IMAGES);
                pick.setType("image/*");
                pick.putExtra("android.provider.extra.PICK_IMAGES_MAX", 20);
                pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(pick, requestCode);
                return true;
            } catch (Exception e) {
                Log.w("MenuApp", "系统 Photo Picker 不可用，回退文档选择器", e);
            }
        }
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(intent, requestCode);
            return true;
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
                fallback.addCategory(Intent.CATEGORY_OPENABLE);
                fallback.setType("image/*");
                fallback.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivityForResult(Intent.createChooser(fallback, chooserTitle), requestCode);
                return true;
            } catch (Exception e2) {
                Log.e("MenuApp", "图片选择器不可用", e2);
                return false;
            }
        }
    }

    private void pickImageInternal() {
        // v3.138: API 33+ 优先系统 Photo Picker；任何失败都明确回传，避免前端停在“选择图片中…”。
        if (launchImagePicker(REQ_IMAGE, "选择图片")) return;
        toast("无法打开图片选择器：未找到可用的相册/文件管理器");
        notifyJs("onNativeImagePickDone", "0", "1", "未找到可用的相册/文件管理器");
    }

    private void importPickedImages(Intent data) {
        final List<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) {
            ClipData clip = data.getClipData();
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) uris.add(uri);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        if (uris.isEmpty()) {
            notifyJs("onNativeImagePickDone", "0", "0", "empty");
            return;
        }
        new Thread(new Runnable() {
            public void run() {
                int okCount = 0, failCount = 0;
                String lastError = "";
                try {
                    if (imagesDir != null && !imagesDir.exists()) imagesDir.mkdirs();
                } catch (Exception ignored) { }
                for (Uri uri : uris) {
                    InputStream in = null;
                    FileOutputStream out = null;
                    File part = null;
                    try {
                        if (imagesDir == null) throw new java.io.IOException("应用图片目录不可用");
                        String display = queryDisplayName(uri);
                        String mime = getContentResolver().getType(uri);
                        String ext = imageExtension(display, mime);
                        String stored = "img_" + System.currentTimeMillis() + "_" +
                                UUID.randomUUID().toString().substring(0, 6) + ext;
                        File file = new File(imagesDir, stored);
                        // v3.131: 先写 .part 临时文件再原子改名，复制中断不会留下半张损坏图片
                        part = new File(imagesDir, stored + ".part");
                        in = getContentResolver().openInputStream(uri);
                        if (in == null) throw new java.io.IOException("无法读取所选图片");
                        out = new FileOutputStream(part);
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        long total = 0;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            total += n;
                        }
                        out.flush();
                        out.close();
                        out = null;
                        in.close();
                        in = null;
                        if (!part.renameTo(file)) throw new java.io.IOException("图片写入存储失败");
                        part = null;
                        okCount++;
                        final String vName = display == null || display.isEmpty() ? stored : display;
                        final String vUrl = mediaUrl("images/" + stored);
                        final String vSize = String.valueOf(total);
                        runOnUiThread(new Runnable() {
                            public void run() {
                                notifyJs("onNativeImagePicked", vName, vUrl, vSize);
                            }
                        });
                    } catch (Throwable e) {
                        failCount++;
                        String em = e.getMessage();
                        lastError = (em == null || em.trim().isEmpty()) ? "图片保存失败" : em;
                    } finally {
                        try { if (out != null) out.close(); } catch (Exception ignored) { }
                        try { if (in != null) in.close(); } catch (Exception ignored) { }
                        if (part != null) { try { if (part.exists()) part.delete(); } catch (Exception ignored) { } }
                    }
                }
                notifyJsOnUi("onNativeImagePickDone", String.valueOf(okCount), String.valueOf(failCount),
                        failCount > 0 ? lastError : "");
            }
        }, "import-images").start();
    }

    /* v3.132: 菜品成果墙专用原生选图/导入链路（独立请求码、独立回调、压缩+原子写入） */

    private void pickWallImagesInternal() {
        // v3.138: 成果墙同样走系统 Photo Picker（API 33+），旧系统回退 SAF/GET_CONTENT。
        if (launchImagePicker(REQ_WALL_IMAGE, "选择菜品成果图片")) return;
        toast("无法打开图片选择器：未找到可用的相册/文件管理器");
        notifyJs("onNativeWallImagePickDone", "error", "0", "1", "未找到可用的相册/文件管理器");
    }

    private void importWallImages(Intent data) {
        final List<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) {
            ClipData clip = data.getClipData();
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) uris.add(uri);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        if (uris.isEmpty()) {
            notifyJs("onNativeWallImagePickDone", "empty", "0", "0", "未返回图片");
            return;
        }
        new Thread(new Runnable() {
            public void run() {
                int okCount = 0, failCount = 0;
                String lastError = "";
                try {
                    if (imagesDir != null && !imagesDir.exists()) imagesDir.mkdirs();
                } catch (Exception ignored) { }
                for (Uri uri : uris) {
                    try {
                        if (imagesDir == null || (!imagesDir.exists() && !imagesDir.mkdirs()))
                            throw new IOException("应用图片目录不可用");
                        String display = queryDisplayName(uri);
                        String[] saved = importSingleWallImage(uri, display);
                        okCount++;
                        final String vName = display == null || display.isEmpty() ? saved[0] : display;
                        final String vUrl = mediaUrl("images/" + saved[0]);
                        final String vSize = saved[1];
                        runOnUiThread(new Runnable() {
                            public void run() {
                                notifyJs("onNativeWallImagePicked", vName, vUrl, vSize);
                            }
                        });
                    } catch (Throwable e) {
                        failCount++;
                        String em = e.getMessage();
                        lastError = (em == null || em.trim().isEmpty()) ? "图片保存失败" : em;
                        Log.e("MenuApp", "成果墙图片导入失败 uri=" + uri, e);
                    }
                }
                notifyJsOnUi("onNativeWallImagePickDone", "done", String.valueOf(okCount),
                        String.valueOf(failCount), failCount > 0 ? lastError : "");
            }
        }, "import-wall-images").start();
    }

    /**
     * 导入单张成果墙图片：优先缩放/压缩为最长边 ≤1200 的 JPEG（质量 82），
     * 解码或压缩失败则回退原图原子复制；两种路径都先写 .part 再 renameTo，避免半截文件。
     * @return [保存后的文件名, 字节数]
     */
    private String[] importSingleWallImage(Uri uri, String display) throws IOException {
        String mime = getContentResolver().getType(uri);
        String ext = imageExtension(display, mime);
        String base = "wall_" + System.currentTimeMillis() + "_" +
                UUID.randomUUID().toString().substring(0, 6);
        try {
            String stored = saveCompressedWallImage(uri, base);
            File f = new File(imagesDir, stored);
            if (!f.exists() || f.length() <= 0) throw new IOException("图片文件未写入");
            Log.i("MenuApp", "成果墙图片已压缩保存: " + stored + " (" + f.length() + " bytes)");
            return new String[]{stored, String.valueOf(f.length())};
        } catch (Throwable e) {
            Log.w("MenuApp", "成果墙图片压缩失败，回退原图保存: " +
                    (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
        }

        String storedRaw = base + "_raw" + ext;
        File dest = new File(imagesDir, storedRaw);
        File part = new File(imagesDir, storedRaw + ".part");
        InputStream in = null;
        FileOutputStream out = null;
        try {
            in = getContentResolver().openInputStream(uri);
            if (in == null) throw new IOException("无法读取所选图片");
            out = new FileOutputStream(part);
            byte[] buf = new byte[64 * 1024];
            int n;
            long total = 0;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                total += n;
            }
            out.flush();
            out.close();
            out = null;
            in.close();
            in = null;
            if (total <= 0) throw new IOException("所选图片为空文件");
            if (!part.renameTo(dest)) throw new IOException("图片写入存储失败");
            part = null;
            Log.i("MenuApp", "成果墙图片按原图保存: " + storedRaw + " (" + total + " bytes)");
            return new String[]{storedRaw, String.valueOf(total)};
        } catch (Throwable e) {
            if (e instanceof IOException) throw (IOException) e;
            throw new IOException(e.getMessage() == null ? "图片读取失败" : e.getMessage());
        } finally {
            try { if (out != null) out.close(); } catch (Exception ignored) { }
            try { if (in != null) in.close(); } catch (Exception ignored) { }
            if (part != null) { try { if (part.exists()) part.delete(); } catch (Exception ignored) { } }
        }
    }

    private String saveCompressedWallImage(Uri uri, String base) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        InputStream in = getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("无法读取所选图片");
        try { BitmapFactory.decodeStream(in, null, bounds); }
        finally { try { in.close(); } catch (Exception ignored) { } }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("图片解码失败");

        int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (maxDim / sample > 1200) sample *= 2;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;

        InputStream in2 = getContentResolver().openInputStream(uri);
        if (in2 == null) throw new IOException("无法读取所选图片");
        Bitmap bmp;
        try { bmp = BitmapFactory.decodeStream(in2, null, opts); }
        finally { try { in2.close(); } catch (Exception ignored) { } }
        if (bmp == null) throw new IOException("图片解码失败");

        Bitmap outBmp = bmp;
        File part = new File(imagesDir, base + ".jpg.part");
        File dest = new File(imagesDir, base + ".jpg");
        try {
            int w = bmp.getWidth(), h = bmp.getHeight();
            int m = Math.max(w, h);
            if (m > 1200) {
                float scale = 1200f / m;
                outBmp = Bitmap.createScaledBitmap(bmp,
                        Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), true);
            }
            FileOutputStream out = null;
            boolean wrote;
            try {
                out = new FileOutputStream(part);
                wrote = outBmp.compress(Bitmap.CompressFormat.JPEG, 82, out);
                out.flush();
            } finally {
                try { if (out != null) out.close(); } catch (Exception ignored) { }
            }
            if (!wrote || !part.exists() || part.length() <= 0) throw new IOException("图片压缩失败");
            if (!part.renameTo(dest)) throw new IOException("图片写入存储失败");
            return dest.getName();
        } catch (Throwable e) {
            try { if (part.exists()) part.delete(); } catch (Exception ignored) { }
            if (e instanceof IOException) throw (IOException) e;
            throw new IOException(e.getMessage() == null ? "图片压缩失败" : e.getMessage());
        } finally {
            if (outBmp != bmp) { try { outBmp.recycle(); } catch (Exception ignored) { } }
            try { bmp.recycle(); } catch (Exception ignored) { }
        }
    }

    private String imageExtension(String name, String mime) {
        if (name != null) {
            String lower = name.toLowerCase(Locale.US);
            for (String ext : new String[]{".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}) {
                if (lower.endsWith(ext)) return ext.equals(".jpeg") ? ".jpg" : ext;
            }
        }
        if (mime != null) {
            if (mime.contains("png")) return ".png";
            if (mime.contains("webp")) return ".webp";
            if (mime.contains("gif")) return ".gif";
            if (mime.contains("bmp")) return ".bmp";
        }
        return ".jpg";
    }

    private String extensionOf(String name) {
        if (name == null) return ".jpg";
        int dot = name.lastIndexOf('.');
        return dot >= 0 ? name.substring(dot).toLowerCase(Locale.US) : ".jpg";
    }

    private String sanitizeFolder(String folder) {
        String safe = folder == null ? "" : folder.trim()
                .replaceAll("[\\\\/:*?\"<>|]", "_")
                .replace("..", "_");
        if (safe.length() > 60) safe = safe.substring(0, 60);
        return safe;
    }

    private File resolveImage(String url) throws IOException {
        if (url == null || mediaDir == null || imagesDir == null) return null;
        int idx = url.indexOf("/media/");
        if (idx < 0) return null;
        String rel = URLDecoder.decode(url.substring(idx + "/media/".length()), "UTF-8");
        if (!rel.startsWith("images/")) return null;
        File file = new File(mediaDir, rel).getCanonicalFile();
        String root = imagesDir.getCanonicalPath();
        if (!file.getPath().equals(root) && !file.getPath().startsWith(root + File.separator)) return null;
        return file;
    }

    private String relativeToMedia(File file) throws IOException {
        String root = mediaDir.getCanonicalPath();
        String path = file.getCanonicalPath();
        if (!path.startsWith(root + File.separator)) return "";
        return path.substring(root.length() + 1).replace(File.separatorChar, '/');
    }

    private String imageResult(boolean ok, String url, String name, String path, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", ok);
            o.put("url", url == null ? "" : url);
            o.put("name", name == null ? "" : name);
            o.put("path", path == null ? "" : path);
            o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"json\"}";
        }
    }

    private String saveMemoInternal(String name, String content) {
        try {
            String safe = sanitizeMemoName(name);
            byte[] bytes = (content == null ? "" : content).getBytes("UTF-8");
            String folderUri = prefs.getString("folder_memo", "");
            if (!folderUri.isEmpty()) {
                Uri savedUri = writeToTree(Uri.parse(folderUri), safe, bytes);
                String location = prefs.getString("folder_name_memo", "所选文件夹");
                return memoResult(true, safe, location + "/" + safe, location, savedUri.toString(), "");
            }
            File out = new File(memoDir, safe);
            FileOutputStream fos = new FileOutputStream(out);
            fos.write(bytes);
            fos.close();
            return memoResult(true, safe, out.getAbsolutePath(), "App 备忘录目录", "", "");
        } catch (Exception e) {
            return memoResult(false, "", "", "", "", e.getMessage());
        }
    }

    private String sanitizeMemoName(String name) {
        String safe = sanitizeFileName(name, ".txt");
        String lower = safe.toLowerCase(Locale.US);
        if (!lower.endsWith(".txt") && !lower.endsWith(".md")) safe += ".txt";
        return safe;
    }

    private String memoResult(boolean ok, String name, String path, String location, String uri, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", ok);
            o.put("name", name == null ? "" : name);
            o.put("path", path == null ? "" : path);
            o.put("location", location == null ? "" : location);
            o.put("uri", uri == null ? "" : uri);
            o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"json\"}";
        }
    }

    private String deleteMemoInternal(String uri, String path, String name) {
        try {
            String safeName = name == null ? "" : name;
            if (safeName.isEmpty() && path != null && path.contains("/")) {
                safeName = path.substring(path.lastIndexOf('/') + 1);
            }
            if (uri != null && uri.startsWith("content://")) {
                try {
                    if (DocumentsContract.deleteDocument(getContentResolver(), Uri.parse(uri))) {
                        return memoDeleteResult(true, true, "");
                    }
                } catch (Exception ignored) {
                }
            }
            if (path != null && path.startsWith("/")) {
                File file = new File(path).getCanonicalFile();
                String root = memoDir.getCanonicalPath();
                if (!file.getPath().equals(root) && !file.getPath().startsWith(root + File.separator)) {
                    return memoDeleteResult(false, false, "文件路径不合法");
                }
                if (!file.exists()) return memoDeleteResult(true, false, "");
                return memoDeleteResult(file.delete(), true, file.exists() ? "删除文件失败" : "");
            }
            String folderUri = prefs.getString("folder_memo", "");
            if (!folderUri.isEmpty() && !safeName.isEmpty()) {
                if (deleteChildByName(Uri.parse(folderUri), safeName)) {
                    return memoDeleteResult(true, true, "");
                }
            }
            return memoDeleteResult(true, false, "");
        } catch (Exception e) {
            return memoDeleteResult(false, false, e.getMessage());
        }
    }

    private boolean deleteChildByName(Uri tree, String name) {
        Cursor c = null;
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
            c = getContentResolver().query(children,
                    new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                            DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                    null, null, null);
            if (c != null) {
                while (c.moveToNext()) {
                    if (name.equals(c.getString(1))) {
                        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                        return DocumentsContract.deleteDocument(getContentResolver(), doc);
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        return false;
    }

    private String memoDeleteResult(boolean ok, boolean deleted, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", ok);
            o.put("deleted", deleted);
            o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"deleted\":false,\"error\":\"json\"}";
        }
    }

    private String memoryInfoJson() {
        try {
            ActivityManager am = (ActivityManager) getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            if (am != null) am.getMemoryInfo(mi);
            int pssKb = 0;
            if (am != null) {
                Debug.MemoryInfo[] mems = am.getProcessMemoryInfo(new int[]{Process.myPid()});
                if (mems != null && mems.length > 0) pssKb = mems[0].getTotalPss();
            }
            long cache = dirSize(getCacheDir()) + dirSize(getExternalCacheDir());
            StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
            Runtime rt = Runtime.getRuntime();
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("total", mi.totalMem);
            o.put("avail", mi.availMem);
            o.put("used", Math.max(0, mi.totalMem - mi.availMem));
            o.put("threshold", mi.threshold);
            o.put("low", mi.lowMemory);
            o.put("pss", pssKb * 1024L);
            o.put("heapUsed", rt.totalMemory() - rt.freeMemory());
            o.put("heapMax", rt.maxMemory());
            o.put("cache", cache);
            o.put("storageTotal", stat.getTotalBytes());
            o.put("storageFree", stat.getAvailableBytes());
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"" + e.getMessage() + "\"}";
        }
    }

    private long dirSize(File dir) {
        if (dir == null || !dir.exists()) return 0;
        if (dir.isFile()) return dir.length();
        long size = 0;
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (f.isDirectory()) size += dirSize(f);
                else size += f.length();
            }
        }
        return size;
    }

    private void deleteContents(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isDirectory()) {
                deleteContents(f);
                f.delete();
            } else {
                f.delete();
            }
        }
    }

    private void clearCacheInternal() {
        final String before = memoryInfoJson();
        runOnUiThread(new Runnable() {
            public void run() {
                try {
                    web.clearCache(true);
                    web.clearHistory();
                    web.clearFormData();
                } catch (Exception ignored) {
                }
            }
        });
        new Thread(new Runnable() {
            public void run() {
                deleteContents(getCacheDir());
                deleteContents(getExternalCacheDir());
                Runtime.getRuntime().gc();
                System.gc();
                final String after = memoryInfoJson();
                runOnUiThread(new Runnable() {
                    public void run() {
                        notifyJs("onNativeCacheCleared", before, after);
                    }
                });
            }
        }).start();
    }


    private DownloadProbe probeDownload(String url) {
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
        } catch (Exception ignored) {
        } finally {
            if (conn != null) { conn.disconnect(); activeDownloads.remove(conn); }
        }
        return probe;
    }

    private void downloadFileInternal(final String url, final String name, final int threads) {
        if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
            notifyDownload(false, "", "", "只支持 http/https 地址");
            return;
        }
        downloadCancelled = false;
        lastDownloadNotify = 0;
        try { DownloadService.start(this, name == null ? "文件" : name); } catch (Throwable ignored) { }
        final int count = Math.max(1, Math.min(8, threads));
        final String safe = sanitizeFileName(
                (name == null || name.trim().isEmpty()) ? downloadNameFromUrl(url) : name,
                ".bin");
        new Thread(new Runnable() {
            public void run() {
                File temp = null;
                try {
                    DownloadProbe probe = probeDownload(url);
                    temp = new File(getCacheDir(), "download_" + UUID.randomUUID().toString() + ".tmp");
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
                    String message = downloadCancelled ? "已取消" : (e.getMessage() == null ? "下载失败" : e.getMessage());
                    notifyDownload(false, "", safe, message);
                } finally {
                    if (temp != null) temp.delete();
                    try { DownloadService.stop(MainActivity.this); } catch (Throwable ignored) { }
                }
            }
        }).start();
    }

    private void downloadSingle(String url, File temp, long expectedSize) throws IOException {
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

    private void downloadSegmented(final String url, final File temp, final long size, final int count) throws Exception {
        RandomAccessFile raf = new RandomAccessFile(temp, "rw");
        raf.setLength(size);
        raf.close();

        final AtomicLong done = new AtomicLong(0);
        final AtomicReference<String> error = new AtomicReference<>();
        List<Thread> workers = new ArrayList<>();
        long part = Math.max(1, size / count);

        for (int i = 0; i < count; i++) {
            final long start = i * part;
            final long end = (i == count - 1) ? size - 1 : Math.min(size - 1, (i + 1) * part - 1);
            if (start >= size) break;
            Thread worker = new Thread(new Runnable() {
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
            worker.start();
        }

        for (Thread worker : workers) worker.join();
        if (downloadCancelled) throw new IOException("已取消");
        if (error.get() != null) throw new IOException(error.get());
        if (done.get() < size) throw new IOException("分段下载不完整");
        notifyDownloadProgress(size, size);
    }

    private String saveDownloadedFile(File temp, String safe) throws IOException {
        String folderUri = prefs.getString("folder_download", "");
        if (!folderUri.isEmpty()) {
            copyFileToTree(Uri.parse(folderUri), safe, temp);
            return prefs.getString("folder_name_download", "所选文件夹") + "/" + safe;
        }
        File base = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (base == null) base = getFilesDir();
        File dir = new File(base, "menu-downloads");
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

    private void notifyDownloadProgress(long done, long total) {
        long now = System.currentTimeMillis();
        if (now - lastDownloadNotify < 350 && done < total) return;
        lastDownloadNotify = now;
        final String d = String.valueOf(done);
        final String t = String.valueOf(total);
        final String p = String.valueOf(total > 0 ? Math.min(100, done * 100 / total) : 0);
        runOnUiThread(new Runnable() {
            public void run() {
                notifyJs("onNativeDownloadProgress", d, t, p);
            }
        });
    }

    private String downloadNameFromUrl(String url) {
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

    private void notifyDownload(final boolean ok, final String path, final String name, final String error) {
        runOnUiThread(new Runnable() {
            public void run() {
                notifyJs("onNativeDownloadDone",
                        ok ? "1" : "0", path == null ? "" : path,
                        name == null ? "" : name, error == null ? "" : error);
            }
        });
    }

    private void pickSystemAlarm() {
        Intent intent = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false);
        intent.putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI,
                RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
        String existing = prefs.getString("alarm_uri", "");
        if (!existing.isEmpty()) {
            try {
                intent.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(existing));
            } catch (Exception ignored) {
            }
        }
        try {
            startActivityForResult(intent, REQ_RINGTONE);
        } catch (Exception e) {
            toast("无法打开系统铃声选择器：" + e.getMessage());
        }
    }

    private void pickAlarmFileInternal() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivityForResult(intent, REQ_ALARM_FILE);
        } catch (Exception e) {
            toast("无法打开音频选择器：" + e.getMessage());
        }
    }

    private void importAlarmFile(final Uri uri) {
        importDialog = ProgressDialog.show(this, "导入铃声", "正在复制音频文件…", true, false);
        new Thread(new Runnable() {
            public void run() {
                InputStream in = null;
                FileOutputStream out = null;
                try {
                    String display = queryDisplayName(uri);
                    String mime = getContentResolver().getType(uri);
                    String ext = audioExtension(display, mime);
                    File dest = new File(getFilesDir(), "alarm-sound" + ext);
                    in = getContentResolver().openInputStream(uri);
                    if (in == null) throw new IOException("无法读取音频");
                    out = new FileOutputStream(dest);
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    out.close();
                    out = null;
                    in.close();
                    in = null;
                    prefs.edit()
                            .putString("alarm_file", dest.getAbsolutePath())
                            .putString("alarm_name", display)
                            .remove("alarm_uri")
                            .apply();
                    final String name = display;
                    runOnUiThread(new Runnable() {
                        public void run() {
                            dismissImportDialog();
                            notifyJs("onAlarmSoundPicked", name);
                            toast("铃声已设置：" + name);
                        }
                    });
                } catch (final Exception e) {
                    runOnUiThread(new Runnable() {
                        public void run() {
                            dismissImportDialog();
                            toast("导入铃声失败：" + e.getMessage());
                        }
                    });
                } finally {
                    try { if (in != null) in.close(); } catch (Exception ignored) { }
                    try { if (out != null) out.close(); } catch (Exception ignored) { }
                }
            }
        }).start();
    }

    private String alarmTitle(Uri uri) {
        try {
            Ringtone ringtone = RingtoneManager.getRingtone(this, uri);
            if (ringtone != null) {
                String title = ringtone.getTitle(this);
                if (title != null && !title.isEmpty()) return title;
            }
        } catch (Exception ignored) {
        }
        return "系统铃声";
    }

    private String alarmName() {
        String name = prefs.getString("alarm_name", "");
        return name == null || name.isEmpty() ? "系统默认闹钟" : name;
    }

    private String audioExtension(String name, String mime) {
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

    private void playAlarmInternal() {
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
                    String file = prefs.getString("alarm_file", "");
                    String uri = prefs.getString("alarm_uri", "");
                    if (!file.isEmpty() && new File(file).isFile()) {
                        mp.setDataSource(file);
                    } else if (!uri.isEmpty()) {
                        mp.setDataSource(MainActivity.this, Uri.parse(uri));
                    } else {
                        mp.setDataSource(MainActivity.this,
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
                    runOnUiThread(new Runnable() {
                        public void run() {
                            toast("播放铃声失败：" + e.getMessage());
                        }
                    });
                }
            }
        }).start();
    }

    private void stopAlarmInternal() {
        alarmToken++;
        alarmHandler.removeCallbacks(alarmStopRunnable);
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

    private void clearAlarmInternal() {
        stopAlarmInternal();
        prefs.edit()
                .remove("alarm_uri")
                .remove("alarm_name")
                .remove("alarm_file")
                .apply();
    }

    private void dismissImportDialog() {
        if (importDialog != null) {
            try { importDialog.dismiss(); } catch (Exception ignored) { }
            importDialog = null;
        }
    }

/* ---------------- 数据迁移 ZIP（手机/电脑通用，v3.125 起支持 100GB 级内容与 ZIP64） ---------------- */

    private static final String MIGRATION_FORMAT = "MENU_MIGRATION_ARCHIVE";
    private static final String[] MIGRATION_FOLDER_KINDS = new String[]{
            "backup", "export", "video", "image", "memo", "download", "books", "music", "font", "body", "restore"
    };
    private static final int MIGRATION_MAX_FILES = 50000;
    private static final long MIGRATION_MAX_TOTAL = 120L * 1024L * 1024L * 1024L;
    private static final long MIGRATION_MAX_FILE = 100L * 1024L * 1024L * 1024L;


    private long migrationScanLastNotify = 0;
    private void notifyMigrationScanProgress(String label) {
        long now = System.currentTimeMillis();
        if (now - migrationScanLastNotify >= 500) {
            migrationScanLastNotify = now;
            sendMigrationProgress("export", 0, 0, label == null ? "正在扫描文件…" : label);
        }
    }


    private String migrationErrorJson(boolean cancelled, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", false);
            if (cancelled) o.put("cancelled", true);
            else o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Throwable e) { return "{\"ok\":false,\"error\":\"json\"}"; }
    }

    private String isoNowUtc() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date());
    }

    private void sendMigrationProgress(String phase, long done, long total, String current) {
        try {
            JSONObject o = new JSONObject();
            o.put("phase", phase);
            o.put("done", Math.max(0, done));
            o.put("total", Math.max(0, total));
            o.put("current", current == null ? "" : current);
            notifyJsOnUi("onMigrationArchiveProgress", o.toString());
        } catch (Throwable ignored) { }
    }

    private boolean isMigrationArchiveName(String name) {
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.US);
        return lower.startsWith("菜单数据迁移_") && lower.endsWith(".zip")
                || lower.startsWith("menu-migration-") && lower.endsWith(".zip")
                || lower.endsWith(".tmp") || lower.endsWith(".part");
    }

    private Uri migrationFolderUri(String kind) {
        if ("restore".equals(kind)) {
            String u = prefs.getString("restore_tree_uri", "");
            return u.isEmpty() ? null : Uri.parse(u);
        }
        String u = prefs.getString("folder_" + kind, "");
        return u.isEmpty() ? null : Uri.parse(u);
    }

    private String migrationFolderName(String kind) {
        if ("restore".equals(kind)) {
            String n = prefs.getString("restore_tree_name", "");
            return n.isEmpty() ? "恢复目录" : n;
        }
        String n = prefs.getString("folder_name_" + kind, "");
        return n.isEmpty() ? kind : n;
    }

    private boolean isSafeMigrationRel(String rel) {
        if (rel == null || rel.isEmpty() || rel.length() > 4096) return false;
        if (rel.indexOf('\\') >= 0) return false;
        String[] parts = rel.split("/");
        if (parts.length == 0 || parts.length > 9) return false;
        for (String part : parts) {
            if (part.isEmpty() || part.equals(".") || part.equals("..") || part.indexOf('\0') >= 0) return false;
        }
        return true;
    }

    private void addMigrationSkipped(JSONArray skippedArr, int[] skippedCount, String path, String reason) throws Exception {
        skippedCount[0]++;
        if (skippedArr.length() < 300) {
            JSONObject o = new JSONObject();
            o.put("path", path == null ? "" : path);
            o.put("reason", reason == null ? "" : reason);
            skippedArr.put(o);
        }
    }

    private void collectDiskFilesForMigration(File dir, int depth, List<File> out) {
        if (dir == null || depth > 8 || out.size() >= MIGRATION_MAX_FILES) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        Arrays.sort(files, new Comparator<File>() {
            public int compare(File a, File b) { return a.getName().compareTo(b.getName()); }
        });
        for (File f : files) {
            if (f == null || f.getName().startsWith(".menu-migration-tmp")) continue;
            if (f.isDirectory()) collectDiskFilesForMigration(f, depth + 1, out);
            else if (f.isFile()) out.add(f);
            if (out.size() >= MIGRATION_MAX_FILES) return;
        }
    }

    private void collectTreeFilesForMigration(Uri tree, String parentId, String relPrefix, int depth,
                                              List<MigrationTreeFile> out, JSONArray skippedArr, int[] skippedCount,
                                              Set<String> seen) {
        if (depth > 8 || out.size() >= MIGRATION_MAX_FILES || parentId == null || seen.contains(parentId)) return;
        seen.add(parentId);
        Cursor c = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
            c = getContentResolver().query(children, new String[]{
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
                if (out.size() >= MIGRATION_MAX_FILES) {
                    addMigrationSkipped(skippedArr, skippedCount, relPrefix.isEmpty() ? "." : relPrefix, "文件数量超过 " + MIGRATION_MAX_FILES + " 个上限");
                    break;
                }
            }
        } catch (Throwable e) {
            try { addMigrationSkipped(skippedArr, skippedCount, relPrefix.isEmpty() ? "." : relPrefix, "无法读取文件夹：" + (e.getMessage() == null ? "" : e.getMessage())); } catch (Throwable ignored) { }
        } finally {
            if (c != null) c.close();
        }
    }

    private String findTreeChildDoc(Uri tree, String parentDocId, String name, boolean wantDir) {
        Cursor c = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentDocId);
            c = getContentResolver().query(children, new String[]{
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

    /** 直接打开自定义文件夹内目标文档的输出流（不落临时文件，100GB 级别也不会双倍占空间）。 */
    private OutputStream openTreeFileStream(Uri tree, String rel) throws Exception {
        if (!isSafeMigrationRel(rel)) throw new IOException("路径不合法");
        String[] parts = rel.split("/");
        String parentId = DocumentsContract.getTreeDocumentId(tree);
        for (int i = 0; i < parts.length - 1; i++) {
            String dir = parts[i];
            String found = findTreeChildDoc(tree, parentId, dir, true);
            if (found == null) {
                Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
                Uri created = DocumentsContract.createDocument(getContentResolver(), parent,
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
                OutputStream os = getContentResolver().openOutputStream(existingUri, "wt");
                if (os != null) return os;
            } catch (Throwable ignored) { }
            try { DocumentsContract.deleteDocument(getContentResolver(), existingUri); } catch (Throwable ignored) { }
        }
        Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
        Uri doc = DocumentsContract.createDocument(getContentResolver(), parentUri, mimeFor(safeName), safeName);
        if (doc == null) throw new IOException("无法创建文件：" + safeName);
        OutputStream os = getContentResolver().openOutputStream(doc, "w");
        if (os == null) throw new IOException("无法写入文件：" + safeName);
        return os;
    }

    private void writeFileToTreeRel(Uri tree, String rel, File src) throws Exception {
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

    private String saveMigrationZipToDownloads(File src, String fileName) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            cv.put(MediaStore.MediaColumns.MIME_TYPE, "application/zip");
            cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MenuMigration");
            cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new IOException("无法在下载目录创建文件");
            OutputStream os = null;
            try {
                os = getContentResolver().openOutputStream(uri);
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
            getContentResolver().update(uri, done, null, null);
            return uri.toString();
        }
        File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = new File(getFilesDir(), "downloads");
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

    private File spoolUnknownSizeDocument(Uri docUri, List<File> cleanup) throws Exception {
        File tmp = new File(getCacheDir(), "migration-unknown-" + System.currentTimeMillis() + "-" + UUID.randomUUID().toString().substring(0, 6) + ".tmp");
        InputStream in = getContentResolver().openInputStream(docUri);
        if (in == null) throw new IOException("无法打开文件");
        FileOutputStream fos = new FileOutputStream(tmp);
        long total = 0;
        try {
            byte[] buf = new byte[256 * 1024]; int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MIGRATION_MAX_FILE) throw new IOException("单文件超过 100GB 上限");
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

    private String exportMigrationArchiveInternal(String backupJson, String metaJson) throws Exception {
        migrationScanLastNotify = 0;
        if (backupJson == null || !backupJson.contains("\"menu-full-backup\"")) throw new IOException("迁移备份数据格式无效");
        JSONObject meta = new JSONObject();
        try { if (metaJson != null && metaJson.trim().startsWith("{")) meta = new JSONObject(metaJson); } catch (Throwable ignored) { }
        String fileName = meta.optString("fileName", "");
        fileName = (fileName == null ? "" : fileName).replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").trim();
        if (fileName.isEmpty()) fileName = "菜单数据迁移_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".zip";
        if (!fileName.toLowerCase(Locale.US).endsWith(".zip")) fileName += ".zip";
        if (fileName.length() > 120) fileName = fileName.substring(0, 116) + ".zip";

        File cacheFile = new File(getCacheDir(), "migration-export-" + System.currentTimeMillis() + "-" + UUID.randomUUID().toString().substring(0, 6) + ".zip");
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
            collectDiskFilesForMigration(mediaDir, 0, mediaList);
            for (File f : mediaList) {
                if (isMigrationArchiveName(f.getName())) continue;
                String fullPath = f.getCanonicalPath();
                String rootPath = mediaDir.getCanonicalPath();
                if (!fullPath.startsWith(rootPath + File.separator)) continue;
                String rel = fullPath.substring(rootPath.length() + 1).replace(File.separatorChar, '/');
                String display = "应用媒体/" + rel;
                long size = f.length();
                String skip = null;
                if (tasks.size() >= MIGRATION_MAX_FILES) skip = "文件数量超过 " + MIGRATION_MAX_FILES + " 个";
                else if (size > MIGRATION_MAX_FILE) skip = "单文件超过 100GB 上限";
                else if (totalBytes[0] + size > MIGRATION_MAX_TOTAL) skip = "打包总大小超过 120GB 上限";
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
            collectDiskFilesForMigration(memoDir, 0, memoList);
            for (File f : memoList) {
                if (isMigrationArchiveName(f.getName())) continue;
                String fullPath = f.getCanonicalPath();
                String rootPath = memoDir.getCanonicalPath();
                if (!fullPath.startsWith(rootPath + File.separator)) continue;
                String rel = fullPath.substring(rootPath.length() + 1).replace(File.separatorChar, '/');
                String display = "默认备忘录/" + rel;
                long size = f.length();
                String skip = null;
                if (tasks.size() >= MIGRATION_MAX_FILES) skip = "文件数量超过 " + MIGRATION_MAX_FILES + " 个";
                else if (size > MIGRATION_MAX_FILE) skip = "单文件超过 100GB 上限";
                else if (totalBytes[0] + size > MIGRATION_MAX_TOTAL) skip = "打包总大小超过 120GB 上限";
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
            for (String kind : MIGRATION_FOLDER_KINDS) {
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
                    if (tasks.size() >= MIGRATION_MAX_FILES) skip = "文件数量超过 " + MIGRATION_MAX_FILES + " 个";
                    else if (tf.size > MIGRATION_MAX_FILE) skip = "单文件超过 100GB 上限";
                    else if (tf.size >= 0 && totalBytes[0] + tf.size > MIGRATION_MAX_TOTAL) skip = "打包总大小超过 120GB 上限";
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
                            if (totalBytes[0] + t.size > MIGRATION_MAX_TOTAL) {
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
                long free = getCacheDir().getUsableSpace();
                long margin = 256L * 1024L * 1024L;
                if (free > 0 && free < totalBytes[0] + margin) {
                    throw new IOException("手机可用空间不足：生成迁移包至少需要 " + formatBytes(totalBytes[0] + margin)
                            + " 空闲空间，当前可用 " + formatBytes(free) + "。请清理空间后重试，或在电脑端完成打包");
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
                    else if (t.docUri != null) in = getContentResolver().openInputStream(t.docUri);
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
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                appVer = pi.versionName == null ? "unknown" : pi.versionName;
                code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? pi.getLongVersionCode() : pi.versionCode;
            } catch (Throwable ignored) { }
            JSONObject manifest = new JSONObject();
            manifest.put("magic", MIGRATION_FORMAT);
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

    private void cleanupMigrationSession(MigrationSession sess) {
        if (sess == null) return;
        try { if (sess.source != null) sess.source.close(); } catch (Throwable ignored) { }
        try { if (sess.fis != null) sess.fis.close(); } catch (Throwable ignored) { }
        try { if (sess.dupPfd != null) sess.dupPfd.close(); } catch (Throwable ignored) { }
        try { if (sess.pfd != null) sess.pfd.close(); } catch (Throwable ignored) { }
        try { if (sess.tempFile != null && sess.tempFile.exists()) sess.tempFile.delete(); } catch (Throwable ignored) { }
    }

    private void cleanupMigrationStaging(String token) {
        try {
            if (token == null || token.isEmpty()) return;
            MigrationSession sess = null;
            synchronized (migrationSessions) { sess = migrationSessions.remove(token); }
            if (sess != null) cleanupMigrationSession(sess);
            File dir = migrationStaging.remove(token);
            if (dir != null) deleteRecursive(dir);
            File alt = new File(getCacheDir(), "migration-import-" + token);
            if (alt.exists()) deleteRecursive(alt);
            File zipTmp = new File(getCacheDir(), "migration-import-" + token + ".zip");
            if (zipTmp.exists()) zipTmp.delete();
        } catch (Throwable ignored) { }
    }

    private void cleanupOldMigrationStagingDirs() {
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
            File[] files = getCacheDir().listFiles();
            if (files == null) return;
            for (File f : files) {
                if (f == null) continue;
                String n = f.getName();
                if (!(n.startsWith("migration-import-") || n.startsWith("migration-export-") || n.startsWith("migration-unknown-"))) continue;
                if (activeFiles.contains(n)) continue;
                if (f.lastModified() < cutoff) deleteRecursive(f);
            }
        } catch (Throwable ignored) { }
    }

    private void pickAndStageMigrationArchive(Uri uri) {
        String token = UUID.randomUUID().toString().replace("-", "");
        MigrationSession sess = new MigrationSession();
        sess.token = token;
        ParcelFileDescriptor pfd = null;
        FileInputStream fis = null;
        MigrationZip.RandomSource source = null;
        try {
            cleanupOldMigrationStagingDirs();
            pfd = getContentResolver().openFileDescriptor(uri, "r");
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
                File tmp = new File(getCacheDir(), "migration-import-" + token + ".zip");
                InputStream bin = getContentResolver().openInputStream(uri);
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
            if (!MIGRATION_FORMAT.equals(manifest.optString("magic", "")) || manifest.optInt("formatVersion", 0) != 1) {
                throw new IOException("迁移包格式版本不受支持");
            }
            String backupStr = new String(MigrationZip.readEntryBytes(source, be, 256L * 1024L * 1024L), StandardCharsets.UTF_8);
            JSONObject backupData = new JSONObject(backupStr);
            if (!"menu-full-backup".equals(backupData.optString("type", "")) || backupData.optJSONArray("dishes") == null) {
                throw new IOException("迁移包内备份数据无效");
            }
            JSONArray mfiles = manifest.optJSONArray("files");
            if (mfiles == null) throw new IOException("迁移包清单缺少文件列表");
            if (mfiles.length() > MIGRATION_MAX_FILES) throw new IOException("迁移包文件数量过多（超过 " + MIGRATION_MAX_FILES + " 个）");

            Map<String, Long> listedSize = new LinkedHashMap<String, Long>();
            Map<String, String> listedSha = new HashMap<String, String>();
            Set<String> kinds = new HashSet<String>(Arrays.asList(MIGRATION_FOLDER_KINDS));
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
                if (listedTotal > MIGRATION_MAX_TOTAL) throw new IOException("迁移包解压大小超过 120GB 上限");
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
            long usableTarget = mediaDir != null ? mediaDir.getUsableSpace() : 0;
            long precheckNeed = listedTotal + 64L * 1024L * 1024L;
            if (usableTarget > 0 && usableTarget < precheckNeed) {
                throw new IOException("目标存储空间不足：迁移需要约 " + formatBytes(precheckNeed) + "，当前可用 " + formatBytes(usableTarget));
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
            notifyJsOnUi("onMigrationArchivePicked", out.toString(), backupStr);
        } catch (Throwable e) {
            try { if (source != null) source.close(); } catch (Throwable ignored) { }
            if (fis != null) try { fis.close(); } catch (Throwable ignored) { }
            try { if (sess.dupPfd != null) sess.dupPfd.close(); } catch (Throwable ignored) { }
            if (pfd != null) try { pfd.close(); } catch (Throwable ignored) { }
            if (sess.tempFile != null) { try { sess.tempFile.delete(); } catch (Throwable ignored) { } }
            notifyJsOnUi("onMigrationArchivePicked", migrationErrorJson(false, e.getMessage() == null ? "读取迁移包失败" : e.getMessage()), "");
        }
    }

    private void copyFileReplace(File src, File dest) throws Exception {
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

    private void restoreEntryToFile(MigrationSession sess, MigrationZip.EntryInfo ei, long expected, String expectedSha,
                                    File dest, MigrationZip.Progress progress) throws Exception {
        File parent = dest.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("无法创建目录");
        if (parent != null) {
            long usable = parent.getUsableSpace();
            long need = expected + 32L * 1024L * 1024L;
            if (usable > 0 && usable < need) throw new IOException("存储空间不足：需要 " + formatBytes(need) + "，可用 " + formatBytes(usable));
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

    private void restoreEntryToTree(MigrationSession sess, MigrationZip.EntryInfo ei, long expected, String expectedSha,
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

    private String commitMigrationArchiveInternal(String token) {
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
                        File dest = new File(mediaDir, sub.replace('/', File.separatorChar));
                        if (!dest.getCanonicalPath().startsWith(mediaDir.getCanonicalPath() + File.separator)) throw new IOException("目标路径越界");
                        restoreEntryToFile(sess, ei, expected, expectedSha, dest, prog);
                        restoredMedia++;
                    } else if (rel.startsWith("files/memos/")) {
                        String sub = rel.substring("files/memos/".length());
                        if (!isSafeMigrationRel(sub)) throw new IOException("路径不合法");
                        File dest = new File(memoDir, sub.replace('/', File.separatorChar));
                        if (!dest.getCanonicalPath().startsWith(memoDir.getCanonicalPath() + File.separator)) throw new IOException("目标路径越界");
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
                            File root = "memo".equals(kind) ? memoDir : new File(mediaDir, "migrated-folders/" + kind);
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

    private String queryTreeName(Uri tree) {
        Cursor c = null;
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
            c = getContentResolver().query(doc,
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

    private Uri writeToTree(Uri tree, String name, byte[] bytes) throws IOException {
        String docId = DocumentsContract.getTreeDocumentId(tree);
        Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);

        String existing = null;
        Cursor c = null;
        try {
            c = getContentResolver().query(children,
                    new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                            DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                    null, null, null);
            if (c != null) {
                while (c.moveToNext()) {
                    if (name.equals(c.getString(1))) {
                        existing = c.getString(0);
                        break;
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        if (existing != null) {
            try {
                DocumentsContract.deleteDocument(getContentResolver(),
                        DocumentsContract.buildDocumentUriUsingTree(tree, existing));
            } catch (Exception ignored) {
            }
        }

        Uri doc = DocumentsContract.createDocument(getContentResolver(), parent, mimeFor(name), name);
        if (doc == null) throw new IOException("无法创建文件");
        OutputStream os = getContentResolver().openOutputStream(doc, "w");
        if (os == null) throw new IOException("无法写入文件");
        try {
            os.write(bytes);
            os.flush();
        } finally {
            os.close();
        }
        return doc;
    }

    private void copyFileToTree(Uri tree, String name, File src) throws IOException {
        String docId = DocumentsContract.getTreeDocumentId(tree);
        Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);

        String existing = null;
        Cursor c = null;
        try {
            c = getContentResolver().query(children,
                    new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                            DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                    null, null, null);
            if (c != null) {
                while (c.moveToNext()) {
                    if (name.equals(c.getString(1))) {
                        existing = c.getString(0);
                        break;
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        if (existing != null) {
            try {
                DocumentsContract.deleteDocument(getContentResolver(),
                        DocumentsContract.buildDocumentUriUsingTree(tree, existing));
            } catch (Exception ignored) {
            }
        }

        Uri doc = DocumentsContract.createDocument(getContentResolver(), parent, mimeFor(name), name);
        if (doc == null) throw new IOException("无法创建视频文件");
        InputStream in = new FileInputStream(src);
        OutputStream os = getContentResolver().openOutputStream(doc, "w");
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
            try { in.close(); } catch (Exception ignored) { }
            try { os.close(); } catch (Exception ignored) { }
        }
    }

    private String queryDisplayName(Uri uri) {
        Cursor c = null;
        try {
            c = getContentResolver().query(uri,
                    new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null);
            if (c != null && c.moveToFirst()) {
                String name = c.getString(0);
                if (name != null && !name.isEmpty()) return name;
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        String last = uri.getLastPathSegment();
        return last == null ? "video.mp4" : last;
    }

    private String extensionFor(String name, String mime) {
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

    private void decodeBase64ToFile(String base64, File out, long maxBytes) throws IOException {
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
            if (fos != null) try { fos.close(); } catch (Throwable ignored) { }
        }
    }

    private void pruneVideoCache(File dir, long maxAgeMs, long maxTotalBytes) {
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
        } catch (Throwable ignored) { }
    }

    private String formatBytes(long bytes) {
        if (bytes < 1024) return bytes + " B";
        double kb = bytes / 1024.0;
        if (kb < 1024) return String.format(Locale.US, "%.1f KB", kb);
        double mb = kb / 1024.0;
        if (mb < 1024) return String.format(Locale.US, "%.1f MB", mb);
        return String.format(Locale.US, "%.2f GB", mb / 1024.0);
    }

    private String sanitizeFileName(String name, String fallbackExt) {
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

    private String mimeFor(String name) {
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

    private String mediaUrl(String stored) {
        int port = server == null ? 18765 : server.getPort();
        return "http://127.0.0.1:" + port + "/media/" + Uri.encode(stored, "/");
    }

    private void startVoiceInternal() {
        try {
            if (android.os.Build.VERSION.SDK_INT < 8
                    || !android.speech.SpeechRecognizer.isRecognitionAvailable(this)) {
                notifyJs("onVoiceError", "unavailable");
                return;
            }
            if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                if (voicePermissionAsked) {
                    notifyJs("onVoiceError", "denied");
                    return;
                }
                voicePermissionAsked = true;
                requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
                return;
            }
            stopVoiceInternal();
            speechRecognizer = android.speech.SpeechRecognizer.createSpeechRecognizer(this);
            speechRecognizer.setRecognitionListener(new android.speech.RecognitionListener() {
                public void onReadyForSpeech(android.os.Bundle params) { }
                public void onBeginningOfSpeech() { }
                public void onRmsChanged(float rmsdB) { }
                public void onBufferReceived(byte[] buffer) { }
                public void onEndOfSpeech() { }
                public void onEvent(int eventType, android.os.Bundle params) { }
                public void onPartialResults(android.os.Bundle partialResults) { }
                public void onResults(android.os.Bundle results) {
                    String text = "";
                    try {
                        java.util.ArrayList<String> list = results == null ? null
                                : results.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
                        if (list != null && !list.isEmpty() && list.get(0) != null) text = list.get(0);
                    } catch (Throwable ignored) { }
                    notifyJs("onVoiceResult", text);
                }
                public void onError(int error) {
                    String reason = (error == android.speech.SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS)
                            ? "denied" : ("error_" + error);
                    notifyJs("onVoiceError", reason);
                }
            });
            android.content.Intent intent = new android.content.Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "zh-CN");
            intent.putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            speechRecognizer.startListening(intent);
        } catch (Throwable e) {
            notifyJs("onVoiceError", "unavailable");
        }
    }

    private void stopVoiceInternal() {
        try {
            if (speechRecognizer != null) {
                speechRecognizer.stopListening();
                speechRecognizer.destroy();
            }
        } catch (Throwable ignored) { }
        speechRecognizer = null;
    }

    private void notifyJs(String function, String... args) {
        if (web == null) return;
        StringBuilder js = new StringBuilder("window.")
                .append(function)
                .append("&&window.")
                .append(function)
                .append("(");
        for (int i = 0; i < args.length; i++) {
            if (i > 0) js.append(',');
            js.append(JSONObject.quote(args[i] == null ? "" : args[i]));
        }
        js.append(");");
        web.evaluateJavascript(js.toString(), null);
    }

    /** 删除「下载」目录里匹配 namePattern 的旧导出，避免出现 xxx (1).json */
    private void removeExisting(String namePattern) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Uri col = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                String sel = MediaStore.MediaColumns.DISPLAY_NAME + " LIKE ?";
                Cursor c = getContentResolver().query(col, new String[]{"_id"}, sel,
                        new String[]{namePattern + "%"}, null);
                if (c != null) {
                    while (c.moveToNext()) {
                        long id = c.getLong(0);
                        Uri item = ContentUris.withAppendedId(col, id);
                        try {
                            getContentResolver().delete(item, null, null);
                        } catch (Exception ignored) {
                        }
                    }
                    c.close();
                }
            } else {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir != null && dir.exists()) {
                    String prefix = namePattern.replace("%", "");
                    File[] files = dir.listFiles();
                    if (files != null) {
                        for (File f : files) {
                            if (f.getName().startsWith(prefix)) f.delete();
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }
}
