package com.dsh.menu;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * v3.143 百度网盘开放平台 PCS 适配器的 Android 原生传输层。
 * 使用用户自行提供的 access_token（不在应用内保存/伪造授权），
 * v3.145 增加远端备份列表与删除（轮转清理）；所有结果以 JSON {ok,status,message,...} 返回。
 */
public final class BaiduNetdiskClient {
    private static final int MAX_BYTES = 100 * 1024 * 1024;
    private static final String PCS = "https://d.pcs.baidu.com/rest/2.0/pcs/file";
    private static final String XPAN = "https://pan.baidu.com/rest/2.0/xpan/file";

    /** v3.146 错误分类：认证/权限/不存在不重试，限流与 5xx/网络可重试。 */
    private static String friendly(int code, int errno, String raw) {
        String detail = raw == null || raw.isEmpty() ? "" : "：" + raw;
        if (code == 401 || errno == -6) return "认证失败（access_token 无效或已过期，errno " + errno + "）" + detail + "，请重新获取并保存 token";
        if (code == 403 || errno == -7 || errno == -9) return "无权限或目录不可访问（HTTP " + code + " / errno " + errno + "）" + detail;
        if (code == 404 || errno == 31066 || errno == -9) return "远端文件或目录不存在（HTTP " + code + " / errno " + errno + "）";
        if (code == 429 || errno == -62) return "请求过于频繁被限流（HTTP " + code + " / errno " + errno + "），可稍后重试";
        if (code >= 500) return "百度网盘服务暂时不可用（HTTP " + code + " errno " + errno + "），可稍后重试";
        return "HTTP " + code + (errno != 0 ? " errno " + errno : "") + detail;
    }
    private static String category(int code, int errno) {
        if (code == 401 || errno == -6) return "auth";
        if (code == 403 || errno == -7) return "forbidden";
        if (code == 404 || errno == -9 || errno == 31066) return "not_found";
        if (code == 429 || errno == -62) return "rate_limit";
        if (code >= 500) return "server";
        return "client";
    }
    private static boolean retryable(int code, int errno) {
        return code == 429 || errno == -62 || code >= 500;
    }
    private static void failMeta(JSONObject r, int code, int errno, String raw) {
        try {
            r.put("errorCategory", category(code, errno));
            r.put("retryable", retryable(code, errno));
            r.put("message", friendly(code, errno, raw));
        } catch (Throwable ignored) { /* ignore */ }
    }

    private BaiduNetdiskClient() { }

    public static String upload(String token, String remotePath, String base64Data) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (token == null || token.trim().isEmpty()) {
                result.put("ok", false); result.put("message", "缺少百度网盘 access_token"); return result.toString();
            }
            String path = normalizePath(remotePath);
            if (path == null) {
                result.put("ok", false); result.put("message", "网盘目录不合法（需以 / 开头且不含 ..）"); return result.toString();
            }
            byte[] data = Base64.decode(base64Data == null ? "" : base64Data, Base64.DEFAULT);
            if (data.length <= 0 || data.length > MAX_BYTES) {
                result.put("ok", false); result.put("message", "备份大小需在 1B-100MB 之间"); return result.toString();
            }
            String boundary = "----MenuAppBoundary" + System.currentTimeMillis();
            String query = PCS + "?method=upload&access_token=" + enc(token) + "&path=" + enc(path) + "&ondup=overwrite";
            conn = (HttpURLConnection) new URL(query).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(120000);
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(contentLength(boundary, data.length));
            conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
            OutputStream os = conn.getOutputStream();
            String head = "--" + boundary + "\r\n"
                    + "Content-Disposition: form-data; name=\"file\"; filename=\"menu-backup.json\"\r\n"
                    + "Content-Type: application/json\r\n\r\n";
            os.write(head.getBytes(StandardCharsets.UTF_8));
            os.write(data);
            String tail = "\r\n--" + boundary + "--\r\n";
            os.write(tail.getBytes(StandardCharsets.UTF_8));
            os.flush();
            os.close();
            int code = conn.getResponseCode();
            String body = readBody(conn, code);
            JSONObject parsed = null;
            try { parsed = new JSONObject(body); } catch(Throwable ignored){ /* ignore */ }
            boolean ok = code >= 200 && code < 300 && parsed != null && !parsed.has("error_code");
            result.put("ok", ok);
            result.put("status", code);
            if (ok) {
                result.put("path", parsed.optString("path", path));
                result.put("size", parsed.optLong("size", data.length));
                result.put("message", "上传成功");
            } else {
                int ec = parsed != null ? parsed.optInt("error_code", 0) : 0;
                if (parsed != null && parsed.has("error_code")) result.put("errorCode", ec);
                failMeta(result, code, ec, parsed != null ? parsed.optString("error_msg", "") : "");
            }
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("errorCategory", "network"); result.put("retryable", true); result.put("message", "网络异常：" + String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    public static String download(String token, String remotePath) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (token == null || token.trim().isEmpty()) {
                result.put("ok", false); result.put("message", "缺少百度网盘 access_token"); return result.toString();
            }
            String path = normalizePath(remotePath);
            if (path == null) {
                result.put("ok", false); result.put("message", "网盘路径不合法"); return result.toString();
            }
            String query = PCS + "?method=download&access_token=" + enc(token) + "&path=" + enc(path);
            conn = (HttpURLConnection) new URL(query).openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(120000);
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                String body = readBody(conn, code);
                String msg = "HTTP " + code;
                try { JSONObject j = new JSONObject(body); msg = j.optString("error_msg", msg); } catch(Throwable ignored){ /* ignore */ }
                result.put("ok", false); result.put("status", code);
                failMeta(result, code, 0, msg);
                return result.toString();
            }
            byte[] bytes = readAll(conn.getInputStream());
            if (bytes.length <= 0 || bytes.length > MAX_BYTES) {
                result.put("ok", false); result.put("message", "备份大小异常"); return result.toString();
            }
            result.put("ok", true);
            result.put("status", code);
            result.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("errorCategory", "network"); result.put("retryable", true); result.put("message", "网络异常：" + String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** 列目录（xpan list），返回 {ok,status,items:[{name,size,mtime,path}]}。 */
    public static String list(String token, String remoteDir) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (token == null || token.trim().isEmpty()) {
                result.put("ok", false); result.put("message", "缺少百度网盘 access_token"); return result.toString();
            }
            String dir = normalizePath(remoteDir);
            if (dir == null) { result.put("ok", false); result.put("message", "网盘目录不合法"); return result.toString(); }
            String query = XPAN + "?method=list&access_token=" + enc(token) + "&dir=" + enc(dir) + "&order=time&start=0&limit=100";
            conn = (HttpURLConnection) new URL(query).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            int code = conn.getResponseCode();
            String body = readBody(conn, code);
            JSONObject parsed = new JSONObject(body);
            int errno = parsed.optInt("errno", 0);
            if (code < 200 || code >= 300 || errno != 0) {
                result.put("ok", false); result.put("status", code); result.put("errno", errno);
                failMeta(result, code, errno, parsed.optString("errmsg", ""));
                return result.toString();
            }
            JSONArray list = parsed.optJSONArray("list");
            JSONArray items = new JSONArray();
            if (list != null) {
                for (int i = 0; i < list.length(); i++) {
                    JSONObject f = list.optJSONObject(i);
                    if (f == null) continue;
                    JSONObject item = new JSONObject();
                    String name = f.optString("server_filename", "");
                    if (name.isEmpty() || f.optInt("isdir", 0) == 1) continue;
                    item.put("name", name);
                    item.put("size", f.optLong("size", 0L));
                    item.put("mtime", f.optLong("server_mtime", 0L) * 1000L);
                    item.put("path", f.optString("path", dir + "/" + name));
                    items.put(item);
                }
            }
            result.put("ok", true); result.put("status", code); result.put("items", items);
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("errorCategory", "network"); result.put("retryable", true); result.put("message", "网络异常：" + String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** 删除远端文件（xpan delete），404/不存在视为已清理。 */
    public static String delete(String token, String remotePath) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (token == null || token.trim().isEmpty()) {
                result.put("ok", false); result.put("message", "缺少百度网盘 access_token"); return result.toString();
            }
            String path = normalizePath(remotePath);
            if (path == null) { result.put("ok", false); result.put("message", "网盘路径不合法"); return result.toString(); }
            String query = XPAN + "?method=delete&access_token=" + enc(token);
            conn = (HttpURLConnection) new URL(query).openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setDoOutput(true);
            byte[] body = ("path=" + enc(path)).getBytes(StandardCharsets.UTF_8);
            conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=utf-8");
            conn.setFixedLengthStreamingMode(body.length);
            OutputStream os = conn.getOutputStream();
            os.write(body);
            os.flush();
            os.close();
            int code = conn.getResponseCode();
            String text = readBody(conn, code);
            JSONObject parsed = null;
            try { parsed = new JSONObject(text); } catch(Throwable ignored){ /* ignore */ }
            int errno = parsed == null ? 0 : parsed.optInt("errno", 0);
            boolean ok = code >= 200 && code < 300 && (parsed == null || errno == 0 || errno == -9 || errno == 31066);
            result.put("ok", ok); result.put("status", code); result.put("errno", errno);
            if (ok) { result.put("message", errno == -9 || errno == 31066 ? "文件不存在（已视为清理成功）" : "已删除"); } else { failMeta(result, code, errno, parsed != null ? parsed.optString("errmsg", "") : ""); }
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("errorCategory", "network"); result.put("retryable", true); result.put("message", "网络异常：" + String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String normalizePath(String raw) {
        if (raw == null) return null;
        String path = raw.trim();
        if (path.isEmpty() || !path.startsWith("/") || path.contains("..") || path.contains("\\")) return null;
        if (!path.matches("/[A-Za-z0-9._\\-/\\u4e00-\\u9fa5]{1,200}")) return null;
        return path;
    }

    private static String enc(String s) throws Exception {
        return URLEncoder.encode(s == null ? "" : s, "UTF-8");
    }

    private static long contentLength(String boundary, int dataLen) throws Exception {
        String head = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"file\"; filename=\"menu-backup.json\"\r\n"
                + "Content-Type: application/json\r\n\r\n";
        String tail = "\r\n--" + boundary + "--\r\n";
        return head.getBytes(StandardCharsets.UTF_8).length + (long) dataLen + tail.getBytes(StandardCharsets.UTF_8).length;
    }

    private static String readBody(HttpURLConnection conn, int code) {
        try {
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (is == null) return "";
            return new String(readAll(is), StandardCharsets.UTF_8);
        } catch (Throwable e) { return ""; }
    }

    private static byte[] readAll(InputStream is) throws Exception {
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[32768];
            int n, total = 0;
            while ((n = is.read(buf)) > 0) {
                total += n;
                if (total > MAX_BYTES) throw new Exception("文件超过 100MB");
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        } finally {
            if (is != null) is.close();
        }
    }
}