package com.dsh.menu;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.webkit.WebSettings;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * v3.145 从 MainActivity 拆出的崩溃日志写入器。
 * last-crash.txt 现在同时记录设备型号、Android 版本、WebView UA 与 App 版本，便于用户反馈定位。
 */
public final class CrashReporter {
    private static final int MAX_CHARS = 24000;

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

    public static String readArchive(Context context) {
        if (context == null) return "";
        try {
            File f = archiveFile(context);
            if (!f.isFile()) return "";
            int len = (int) Math.min(f.length(), 16000);
            byte[] data = new byte[len];
            FileInputStream in = new FileInputStream(f);
            int read;
            try { read = in.read(data); } finally { in.close(); }
            if (read <= 0) return "";
            return sanitize(new String(data, 0, read, StandardCharsets.UTF_8));
        } catch (Throwable ignored) { return ""; }
    }

    /** v3.151 崩溃日志与导出诊断包脱敏：移除 token/密码/Bearer 与内部文件路径。 */
    public static String sanitize(String input) {
        if (input == null) return "";
        String s = input;
        s = s.replaceAll("(?i)((?:access_)?token|password|passwd|pwd|secret|authorization)(\\s*[=:]\\s*)(\"?)([^\\s&\"',;]+)", "$1$2$3***");
        s = s.replaceAll("(?i)(Bearer\\s+)[A-Za-z0-9._\\-]+", "$1***");
        s = s.replaceAll("/data/(user|data|media|storage)/[^\\s\"')]+", "/data/$1/***");
        s = s.replaceAll("/storage/emulated/0/[^\\s\"')]+", "/storage/emulated/0/***");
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
            pw.println("time=" + new Date().toString());
            pw.println("timezone=" + TimeZone.getDefault().getID() + " locale=" + Locale.getDefault().toString());
            pw.println("device=" + safe(Build.MANUFACTURER) + " " + safe(Build.MODEL) + " (" + safe(Build.BRAND) + ", " + safe(Build.DEVICE) + ")");
            pw.println("android=" + safe(Build.VERSION.RELEASE) + " sdk=" + Build.VERSION.SDK_INT);
            pw.println("abi=" + safe(join(Build.SUPPORTED_ABIS, ",")));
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
            pw.println("thread=" + (thread == null ? "?" : thread.getName()));
            if (error != null) error.printStackTrace(pw);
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
        } catch (Throwable ignored) { /* 崩溃处理绝不能再抛异常 */ }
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