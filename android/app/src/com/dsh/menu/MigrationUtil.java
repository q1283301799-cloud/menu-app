package com.dsh.menu;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/** 数据迁移包命名、路径安全与结果 JSON 工具（从 NativeMigrationManager 拆出）。 */
final class MigrationUtil {
    private MigrationUtil() {}

    static String migrationErrorJson(boolean cancelled, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", false);
            if (cancelled) o.put("cancelled", true);
            else o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Throwable e) { return "{\"ok\":false,\"error\":\"json\"}"; }
    }

    static String isoNowUtc() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date());
    }

    static boolean isMigrationArchiveName(String name) {
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.US);
        return lower.startsWith("\u83dc\u5355\u6570\u636e\u8fc1\u79fb_") && lower.endsWith(".zip")
                || lower.startsWith("menu-migration-") && lower.endsWith(".zip")
                || lower.endsWith(".tmp") || lower.endsWith(".part");
    }

    static boolean isSafeMigrationRel(String rel) {
        if (rel == null || rel.isEmpty() || rel.length() > 4096) return false;
        if (rel.indexOf('\\') >= 0) return false;
        String[] parts = rel.split("/");
        if (parts.length == 0 || parts.length > 9) return false;
        for (String part : parts) {
            if (part.isEmpty() || part.equals(".") || part.equals("..") || part.indexOf('\0') >= 0) return false;
        }
        return true;
    }

}
