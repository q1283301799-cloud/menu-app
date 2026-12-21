package com.dsh.menu;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.webkit.WebSettings;

import java.io.File;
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
            String text = sw.toString();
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