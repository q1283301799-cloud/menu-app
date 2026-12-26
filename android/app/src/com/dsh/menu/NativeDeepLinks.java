package com.dsh.menu;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;

import java.net.URI;
import java.net.URLDecoder;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * v3.166 应用深链解析与系统分享辅助。
 * 仅允许本机路由与本地 ID：menuapp://settings/<tab>[/<settingId>]、
 * menuapp://recipe/<id>、menuapp://draft/<id>、menuapp://trash；拒绝查询参数、片段与非法路径。
 */
public final class NativeDeepLinks {
    private static final Set<String> TABS = new HashSet<>(Arrays.asList("general", "appearance", "data", "api", "about"));

    private NativeDeepLinks() { }

    private static boolean validId(String id) {
        return id != null && id.matches("[A-Za-z0-9._-]{1,80}")
                && !id.contains("..") && !id.startsWith(".");
    }

    private static URI parseStrict(String raw) throws Exception {
        if (raw == null) return null;
        String s = raw.trim();
        if (!s.regionMatches(true, 0, "menuapp://", 0, 10)) return null;
        URI uri = new URI(s);
        if (!"menuapp".equalsIgnoreCase(uri.getScheme())) return null;
        if (uri.getRawQuery() != null || uri.getRawFragment() != null) return null;
        if (uri.getRawUserInfo() != null) return null;
        return uri;
    }

    public static String settingsHashFromUri(String raw) {
        try {
            URI uri = parseStrict(raw);
            if (uri == null || !"settings".equalsIgnoreCase(uri.getHost())) return "";
            String path = uri.getPath();
            if (path == null) return "";
            String[] segments = path.split("/");
            String tab = "";
            String target = "";
            for (String seg : segments) {
                if (seg == null || seg.isEmpty()) continue;
                String decoded = URLDecoder.decode(seg, "UTF-8");
                if (tab.isEmpty()) tab = decoded;
                else if (target.isEmpty()) target = decoded;
                else return "";
            }
            if (tab.isEmpty()) tab = "general";
            if (!TABS.contains(tab)) return "";
            if (!target.isEmpty() && !validId(target)) return "";
            return "#settings/" + tab + (target.isEmpty() ? "" : "/" + target);
        } catch (Throwable ignored) {
            return "";
        }
    }

    public static String contentHashFromUri(String raw) {
        try {
            URI uri = parseStrict(raw);
            if (uri == null) return "";
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            String path = uri.getPath();
            if (path == null) path = "";
            String[] segments = path.split("/");
            String id = "";
            for (String seg : segments) {
                if (seg == null || seg.isEmpty()) continue;
                if (!id.isEmpty()) return "";
                id = URLDecoder.decode(seg, "UTF-8");
            }
            if ("trash".equals(host)) {
                return id.isEmpty() ? "#trash" : "";
            }
            if (!"recipe".equals(host) && !"draft".equals(host)) return "";
            if (!validId(id)) return "";
            return "#" + host + "/" + id;
        } catch (Throwable ignored) {
            return "";
        }
    }

    public static String hashFromUri(String raw) {
        String settings = settingsHashFromUri(raw);
        if (!settings.isEmpty()) return settings;
        return contentHashFromUri(raw);
    }

    public static String settingsHashFromIntent(Intent intent) {
        if (intent == null) return "";
        try {
            return settingsHashFromUri(intent.getDataString());
        } catch (Throwable ignored) {
            return "";
        }
    }

    public static String contentHashFromIntent(Intent intent) {
        if (intent == null) return "";
        try {
            return contentHashFromUri(intent.getDataString());
        } catch (Throwable ignored) {
            return "";
        }
    }

    public static String appHashFromIntent(Intent intent) {
        if (intent == null) return "";
        try {
            return hashFromUri(intent.getDataString());
        } catch (Throwable ignored) {
            return "";
        }
    }

    public static void shareText(Context ctx, String text) {
        if (ctx == null) return;
        try {
            String value = text == null ? "" : text.trim();
            if (value.isEmpty()) return;
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("text/plain");
            send.putExtra(Intent.EXTRA_TEXT, value);
            Intent chooser = Intent.createChooser(send, null);
            if (!(ctx instanceof Activity)) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(chooser);
        } catch (Throwable ignored) { /* ignore */ }
    }
}