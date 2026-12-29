package com.dsh.menu;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.util.DisplayMetrics;
import android.webkit.WebSettings;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * v3.145 从 MainActivity 拆出的崩溃日志写入器。
 * last-crash.txt 现在同时记录设备型号、Android 版本、WebView UA 与 App 版本，便于用户反馈定位。
 */
public final class CrashReporter {
    private static final int MAX_CHARS = 32000;
    private static final int MAX_HISTORY_CHARS = 12000;
    private static final int MAX_ARCHIVE_READ = 20000;

    private CrashReporter() { }

    private static boolean installed = false;

    /** v3.149 从 MainActivity 迁出的安装入口：写入带设备/系统/WebView/版本信息的 last-crash.txt。 */
    public static synchronized void install(final Context context) {
        if (installed || context == null) return;
        installed = true;
        final Context app = context.getApplicationContext() == null ? context : context.getApplicationContext();
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            public void uncaughtException(Thread thread, Throwable error) {
                write(crashFile(app), app, thread, error);
                if (previous != null) previous.uncaughtException(thread, error);
                else System.exit(2);
            }
        });
    }

    public static File crashFile(Context context) {
        return new File(context.getFilesDir(), "last-crash.txt");
    }

    /** v3.151 在弹窗读取后保留一份脱敏归档，供用户主动导出诊断包时附带（不接入任何统计 SDK）。 */
    public static File archiveFile(Context context) {
        return new File(context.getFilesDir(), "last-crash-archive.txt");
    }

    /** v3.179 多次崩溃的轻量历史（保留最近 3 次摘要），用于导出诊断时观察复发情况。 */
    public static File historyFile(Context context) {
        return new File(context.getFilesDir(), "crash-history.txt");
    }

    public static String readArchive(Context context) {
        if (context == null) return "";
        try {
            String archive = readTextFile(archiveFile(context), 16000);
            String history = readTextFile(historyFile(context), 6000);
            StringBuilder out = new StringBuilder();
            if (archive.length() > 0) out.append(archive);
            if (history.length() > 0) {
                if (out.length() > 0) out.append("\n\n--- crash-history ---\n");
                out.append(history);
            }
            String text = sanitize(out.toString());
            return text.length() > MAX_ARCHIVE_READ ? text.substring(0, MAX_ARCHIVE_READ) : text;
        } catch (Throwable ignored) { return ""; }
    }

    private static String readTextFile(File f, int maxChars) {
        if (f == null || !f.isFile()) return "";
        try {
            int len = (int) Math.min(f.length(), maxChars);
            byte[] data = new byte[len];
            FileInputStream in = new FileInputStream(f);
            int read;
            try { read = in.read(data); } finally { in.close(); }
            if (read <= 0) return "";
            return new String(data, 0, read, StandardCharsets.UTF_8);
        } catch (Throwable ignored) { return ""; }
    }

    /** v3.151 崩溃日志与导出诊断包脱敏：移除 token/密码/Bearer 与内部文件路径。 */
    public static String sanitize(String input) {
        if (input == null) return "";
        String s = input;
        s = s.replaceAll("(?i)((?:access_?|refresh_?)?token|password|passwd|pwd|secret|authorization|cookie|credential|api[_-]?key|apikey|access[_-]?key|secret[_-]?key|private[_-]?key)(\\s*[=:]\\s*)(\"?)([^\\s&\"',;]+)", "$1$2$3***");
        s = s.replaceAll("(?i)(Bearer\\s+)[A-Za-z0-9._\\-]+", "$1***");
        s = s.replaceAll("(?i)(Basic\\s+)[A-Za-z0-9+/=._\\-]+", "$1***");
        s = s.replaceAll("\\bsk-[A-Za-z0-9._\\-]{8,}\\b", "sk-***");
        s = s.replaceAll("(?i)magnet:\\?[^\\s\"')]+", "magnet:?***");
        s = s.replaceAll("(?i)([A-Za-z]:\\\\Users\\\\[^\\\\\\s\"']+\\\\)[^\\s\"']*", "$1***");
        s = s.replaceAll("/data/(user|data|media|storage)/[^\\s\"')]+", "/data/$1/***");
        s = s.replaceAll("/data/data/[^\\s\"')]+", "/data/data/***");
        s = s.replaceAll("/storage/emulated/0/[^\\s\"')]+", "/storage/emulated/0/***");
        s = s.replaceAll("/(?:home|Users|root)/[^\\s\"')]+", "/***");
        return s;
    }

    /** v3.149 从 MainActivity 迁出的崩溃弹窗：读取后删除文件，支持一键复制完整日志。 */
    public static void showLastCrashIfAny(final Activity activity, final Runnable onCopied) {
        if (activity == null) return;
        try {
            final File file = crashFile(activity);
            if (!file.isFile()) return;
            byte[] data = new byte[(int) Math.min(file.length(), 40000)];
            FileInputStream in = new FileInputStream(file);
            int read = in.read(data);
            in.close();
            file.delete();
            if (read <= 0) return;
            final String rawText = new String(data, 0, read, StandardCharsets.UTF_8);
            final String text = sanitize(rawText);
            String preview = text.length() > 3500 ? text.substring(0, 3500) + "\n…" : text;
            try {
                FileOutputStream af = new FileOutputStream(archiveFile(activity));
                try { af.write(text.getBytes(StandardCharsets.UTF_8)); af.flush(); } finally { af.close(); }
            } catch (Throwable ignored) { /* 归档失败不影响弹窗 */ }
            new AlertDialog.Builder(activity)
                    .setTitle(activity.getString(R.string.native_crash_title))
                    .setMessage(preview)
                    .setPositiveButton(activity.getString(R.string.native_crash_copy_log), new DialogInterface.OnClickListener() {
                        public void onClick(DialogInterface dialog, int which) {
                            try {
                                ClipboardManager cm = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
                                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText(activity.getString(R.string.native_crash_log_label), text));
                                if (onCopied != null) onCopied.run();
                                else Toast.makeText(activity, activity.getString(R.string.native_crash_copied), Toast.LENGTH_SHORT).show();
                            } catch (Throwable ignored) { /* ignore */ }
                        }
                    })
                    .setNegativeButton(activity.getString(R.string.native_close), null)
                    .show();
        } catch (Throwable ignored) { /* ignore */ }
    }

    public static void write(File target, Context context, Thread thread, Throwable error) {
        if (target == null || context == null) return;
        try {
            StringWriter sw = new StringWriter();
            PrintWriter pw = new PrintWriter(sw);
            Date now = new Date();
            pw.println("reportSchema=3");
            pw.println("time=" + now.toString());
            pw.println("timeIso=" + new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).format(now));
            pw.println("timezone=" + TimeZone.getDefault().getID() + " locale=" + Locale.getDefault().toString());
            pw.println("device=" + safe(Build.MANUFACTURER) + " " + safe(Build.MODEL) + " (" + safe(Build.BRAND) + ", " + safe(Build.DEVICE) + ")");
            pw.println("android=" + safe(Build.VERSION.RELEASE) + " sdk=" + Build.VERSION.SDK_INT);
            pw.println("abi=" + safe(join(Build.SUPPORTED_ABIS, ",")));
            pw.println("package=" + safe(context.getPackageName()));
            try {
                PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
                pw.println("app=" + safe(pi.versionName) + " (" + (Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode) + ")");
            } catch (Throwable ignored) { pw.println("app=unknown"); }
            try {
                String ua = WebSettings.getDefaultUserAgent(context);
                pw.println("webview=" + safe(ua));
                int idx = ua == null ? -1 : ua.indexOf("Chrome/");
                if (idx >= 0) {
                    int end = ua.indexOf(' ', idx);
                    pw.println("webviewVersion=" + ua.substring(idx, end > idx ? end : ua.length()));
                }
            } catch (Throwable ignored) { pw.println("webview=unknown"); }
            try {
                String[] packages = { "com.google.android.webview", "com.android.webview" };
                for (String pkg : packages) {
                    try {
                        PackageInfo wpi = context.getPackageManager().getPackageInfo(pkg, 0);
                        pw.println("webviewPackage=" + pkg + " " + safe(wpi.versionName));
                        break;
                    } catch (Throwable ignored) { /* try next package */ }
                }
            } catch (Throwable ignored) { /* optional */ }
            try {
                Runtime rt = Runtime.getRuntime();
                pw.println("heapMb=max=" + (rt.maxMemory() / 1048576) + " total=" + (rt.totalMemory() / 1048576) + " free=" + (rt.freeMemory() / 1048576));
            } catch (Throwable ignored) { /* optional */ }
            try {
                ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
                if (am != null) {
                    ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                    am.getMemoryInfo(mi);
                    pw.println("systemMemMb=total=" + (mi.totalMem / 1048576) + " avail=" + (mi.availMem / 1048576) + " threshold=" + (mi.threshold / 1048576) + " low=" + mi.lowMemory);
                    pw.println("memoryClassMb=" + am.getMemoryClass() + " largeMemoryClassMb=" + am.getLargeMemoryClass());
                }
            } catch (Throwable ignored) { /* optional */ }
            try {
                DisplayMetrics dm = context.getResources().getDisplayMetrics();
                pw.println("display=" + dm.widthPixels + "x" + dm.heightPixels + "@" + dm.density + " dpi=" + dm.densityDpi);
            } catch (Throwable ignored) { /* optional */ }
            pw.println("thread=" + (thread == null ? "?" : thread.getName()) + " id=" + (thread == null ? -1 : thread.getId()) + " priority=" + (thread == null ? -1 : thread.getPriority()));
            if (error != null) {
                pw.println("exception=" + error.getClass().getName() + ": " + safe(error.getMessage()));
                Throwable root = error; int depth = 0;
                while (root.getCause() != null && root.getCause() != root && depth++ < 8) root = root.getCause();
                pw.println("rootCause=" + root.getClass().getName() + ": " + safe(root.getMessage()));
                Throwable cur = error.getCause(); int chain = 1;
                while (cur != null && cur != cur.getCause() && chain <= 6) {
                    pw.println("cause[" + chain + "]=" + cur.getClass().getName() + ": " + safe(cur.getMessage()));
                    cur = cur.getCause(); chain++;
                }
                Throwable[] sup = error.getSuppressed();
                for (int i = 0; i < sup.length && i < 3; i++) {
                    pw.println("suppressed[" + (i + 1) + "]=" + sup[i].getClass().getName() + ": " + safe(sup[i].getMessage()));
                }
                error.printStackTrace(pw);
            }
            pw.flush();
            String text = sanitize(sw.toString());
            if (text.length() > MAX_CHARS) text = text.substring(0, MAX_CHARS);
            FileOutputStream fos = new FileOutputStream(target);
            try {
                fos.write(text.getBytes(StandardCharsets.UTF_8));
                fos.flush();
            } finally {
                fos.close();
            }
            appendHistory(context, now, thread, error);
        } catch (Throwable ignored) { /* 崩溃处理绝不能再抛异常 */ }
    }

    /** v3.179 WebView 渲染进程崩溃也写入归档与历史，供导出诊断包时与 Java 崩溃一起分析。 */
    public static void recordRendererCrash(Context context, boolean didCrash, int count) {
        if (context == null) return;
        try {
            Date now = new Date();
            StringWriter sw = new StringWriter();
            PrintWriter pw = new PrintWriter(sw);
            pw.println("reportSchema=3");
            pw.println("kind=webview_renderer_crash");
            pw.println("time=" + now.toString());
            pw.println("timeIso=" + new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", Locale.US).format(now));
            pw.println("timezone=" + TimeZone.getDefault().getID() + " locale=" + Locale.getDefault().toString());
            pw.println("device=" + safe(Build.MANUFACTURER) + " " + safe(Build.MODEL) + " (" + safe(Build.BRAND) + ", " + safe(Build.DEVICE) + ")");
            pw.println("android=" + safe(Build.VERSION.RELEASE) + " sdk=" + Build.VERSION.SDK_INT);
            pw.println("abi=" + safe(join(Build.SUPPORTED_ABIS, ",")));
            pw.println("package=" + safe(context.getPackageName()));
            try {
                PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
                pw.println("app=" + safe(pi.versionName) + " (" + (Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode) + ")");
            } catch (Throwable ignored) { pw.println("app=unknown"); }
            pw.println("didCrash=" + didCrash + " count60s=" + count);
            pw.flush();
            String text = sanitize(sw.toString());
            FileOutputStream out = new FileOutputStream(archiveFile(context));
            try { out.write(text.getBytes(StandardCharsets.UTF_8)); out.flush(); } finally { out.close(); }
            appendHistory(context, now, Thread.currentThread(), new IllegalStateException("WebView renderer gone didCrash=" + didCrash));
        } catch (Throwable ignored) { /* 渲染崩溃记录失败不影响恢复流程 */ }
    }

    private static void appendHistory(Context context, Date now, Thread thread, Throwable error) {
        try {
            StringBuilder line = new StringBuilder();
            line.append("[").append(new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(now)).append("] ");
            line.append("thread=").append(thread == null ? "?" : thread.getName()).append(" ");
            if (error != null) {
                line.append(error.getClass().getName()).append(": ").append(safe(error.getMessage())).append("\n");
                StackTraceElement[] st = error.getStackTrace();
                for (int i = 0; i < st.length && i < 4; i++) line.append("    at ").append(st[i].toString()).append("\n");
            }
            File f = historyFile(context);
            String old = readTextFile(f, MAX_HISTORY_CHARS);
            String merged = old + line;
            if (merged.length() > MAX_HISTORY_CHARS) merged = merged.substring(merged.length() - MAX_HISTORY_CHARS);
            FileOutputStream out = new FileOutputStream(f);
            try {
                out.write(sanitize(merged).getBytes(StandardCharsets.UTF_8));
                out.flush();
            } finally {
                out.close();
            }
        } catch (Throwable ignored) { /* 历史追加失败不影响主日志 */ }
    }

    private static String safe(String s) { return s == null ? "" : s.replace('\n', ' ').replace('\r', ' '); }

    private static String join(String[] arr, String sep) {
        if (arr == null || arr.length == 0) return "";
        StringBuilder sb = new StringBuilder();
        for (String s : arr) {
            if (sb.length() > 0) sb.append(sep);
            sb.append(s);
        }
        return sb.toString();
    }
}