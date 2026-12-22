package com.dsh.menu;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** v3.143 从 MainActivity 拆出的 WebDAV 原生网络客户端；v3.145 增加远端备份列表与删除（轮转清理）；v3.146 错误分类/retryable。 */
public final class WebDavClient {
    private static String category(int code) {
        if (code == 401) return "auth";
        if (code == 403) return "forbidden";
        if (code == 404) return "not_found";
        if (code == 409) return "conflict";
        if (code == 429) return "rate_limit";
        if (code >= 500) return "server";
        if (code >= 400) return "client";
        return "ok";
    }
    private static boolean retryable(int code) {
        return code == 408 || code == 429 || code >= 500;
    }
    private static String friendlyHttp(int code) {
        if (code == 401) return "认证失败（HTTP 401）：用户名或密码错误，已停止重试";
        if (code == 403) return "无权限（HTTP 403）：服务器拒绝访问，已停止重试";
        if (code == 404) return "地址或文件不存在（HTTP 404）：请检查 WebDAV 目录地址，已停止重试";
        if (code == 409) return "目录不存在或冲突（HTTP 409）：请检查远端目录是否已创建";
        if (code == 429) return "请求过于频繁（HTTP 429）：可稍后重试";
        if (code >= 500) return "服务器错误（HTTP " + code + "）：可稍后重试";
        return "HTTP " + code;
    }
    private static void putFailureMeta(JSONObject r, int code) {
        try {
            r.put("errorCategory", category(code));
            r.put("retryable", retryable(code));
        } catch (Throwable ignored) { /* ignore */ }
    }
    private static final int MAX_BYTES = 100 * 1024 * 1024;
    private static final int MAX_LIST_BYTES = 2 * 1024 * 1024;
    private static final Pattern RESPONSE_RE = Pattern.compile("(?is)<(?:d|D):response[^>]*>(.*?)</(?:d|D):response>");
    private static final Pattern HREF_RE = Pattern.compile("(?is)<(?:d|D):href[^>]*>(.*?)</(?:d|D):href>");
    private static final Pattern MODIFIED_RE = Pattern.compile("(?is)<(?:d|D):getlastmodified[^>]*>(.*?)</(?:d|D):getlastmodified>");
    private static final Pattern LENGTH_RE = Pattern.compile("(?is)<(?:d|D):getcontentlength[^>]*>(.*?)</(?:d|D):getcontentlength>");

    private WebDavClient() { }

    public static String upload(String url, String user, String password, String base64Data) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
                result.put("ok", false); result.put("message", "只支持 http/https WebDAV 地址"); return result.toString();
            }
            byte[] data = Base64.decode(base64Data == null ? "" : base64Data, Base64.DEFAULT);
            if (data.length > MAX_BYTES) {
                result.put("ok", false); result.put("message", "备份超过 100MB"); return result.toString();
            }
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("PUT");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(data.length);
            conn.setRequestProperty("Content-Type", "application/octet-stream");
            conn.setRequestProperty("Authorization", basicAuth(user, password));
            OutputStream os = conn.getOutputStream();
            os.write(data);
            os.flush();
            os.close();
            int code = conn.getResponseCode();
            drain(conn, code);
            result.put("ok", code >= 200 && code < 300);
            result.put("status", code);
            result.put("message", code >= 200 && code < 300 ? "上传成功" : friendlyHttp(code));
            if (code < 200 || code >= 300) putFailureMeta(result, code);
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("errorCategory", "network"); result.put("retryable", true); result.put("message", "网络异常：" + String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    public static String download(String url, String user, String password) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
                result.put("ok", false); result.put("message", "只支持 http/https WebDAV 地址"); return result.toString();
            }
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("Authorization", basicAuth(user, password));
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                drain(conn, code);
                result.put("ok", false); result.put("status", code); result.put("message", friendlyHttp(code)); putFailureMeta(result, code);
                return result.toString();
            }
            InputStream is = conn.getInputStream();
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[32768];
            int n, total = 0;
            while ((n = is.read(buf)) > 0) {
                total += n;
                if (total > MAX_BYTES) throw new IOException("文件超过 100MB");
                bos.write(buf, 0, n);
            }
            is.close();
            result.put("ok", true);
            result.put("status", code);
            result.put("data", Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP));
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("errorCategory", "network"); result.put("retryable", true); result.put("message", "网络异常：" + String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** PROPFIND 列目录（Depth:1），返回 {ok,status,items:[{name,size,mtime,href}]}。 */
    public static String list(String dirUrl, String user, String password) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (dirUrl == null || !(dirUrl.startsWith("http://") || dirUrl.startsWith("https://"))) {
                result.put("ok", false); result.put("message", "只支持 http/https WebDAV 地址"); return result.toString();
            }
            String base = dirUrl.endsWith("/") ? dirUrl : dirUrl + "/";
            conn = (HttpURLConnection) new URL(base).openConnection();
            conn.setRequestMethod("PROPFIND");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Depth", "1");
            conn.setRequestProperty("Content-Type", "application/xml; charset=utf-8");
            conn.setRequestProperty("Authorization", basicAuth(user, password));
            conn.setDoOutput(true);
            byte[] body = "<?xml version=\"1.0\" encoding=\"utf-8\"?><d:propfind xmlns:d=\"DAV:\"><d:prop><d:getlastmodified/><d:getcontentlength/><d:resourcetype/></d:prop></d:propfind>".getBytes(StandardCharsets.UTF_8);
            OutputStream os = conn.getOutputStream();
            os.write(body);
            os.flush();
            os.close();
            int code = conn.getResponseCode();
            if (code != 207 && code != 200) {
                drain(conn, code);
                result.put("ok", false); result.put("status", code); result.put("message", friendlyHttp(code)); putFailureMeta(result, code);
                return result.toString();
            }
            String xml = readLimited(conn.getInputStream(), MAX_LIST_BYTES);
            JSONArray items = new JSONArray();
            Matcher rm = RESPONSE_RE.matcher(xml);
            while (rm.find()) {
                String block = rm.group(1);
                Matcher hm = HREF_RE.matcher(block);
                if (!hm.find()) continue;
                String href = xmlDecode(hm.group(1).trim());
                if (href.endsWith("/")) continue;
                String name = href;
                int slash = name.lastIndexOf('/');
                if (slash >= 0) name = name.substring(slash + 1);
                try { name = URLDecoder.decode(name, "UTF-8"); } catch (Throwable ignored){ /* keep raw */ }
                if (name.isEmpty()) continue;
                JSONObject item = new JSONObject();
                item.put("name", name);
                item.put("href", href);
                Matcher lm = LENGTH_RE.matcher(block);
                item.put("size", lm.find() ? parseLong(lm.group(1).trim()) : 0L);
                Matcher mm = MODIFIED_RE.matcher(block);
                item.put("mtime", mm.find() ? mm.group(1).trim() : "");
                items.put(item);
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

    /** DELETE 远端单个文件；404 视为已不存在（ok=true,missing=true）。 */
    public static String delete(String url, String user, String password) {
        JSONObject result = new JSONObject();
        HttpURLConnection conn = null;
        try {
            if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) {
                result.put("ok", false); result.put("message", "只支持 http/https WebDAV 地址"); return result.toString();
            }
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("DELETE");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Authorization", basicAuth(user, password));
            int code = conn.getResponseCode();
            drain(conn, code);
            boolean missing = code == 404;
            result.put("ok", (code >= 200 && code < 300) || missing);
            result.put("status", code);
            result.put("missing", missing);
            if (!(code >= 200 && code < 300) && !missing) { result.put("message", friendlyHttp(code)); putFailureMeta(result, code); } else { result.put("message", missing ? "文件不存在（已视为清理成功）" : "已删除"); }
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("errorCategory", "network"); result.put("retryable", true); result.put("message", "网络异常：" + String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String readLimited(InputStream is, int max) throws IOException {
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n, total = 0;
            while ((n = is.read(buf)) > 0) {
                total += n;
                if (total > max) throw new IOException("目录列表过大");
                bos.write(buf, 0, n);
            }
            return bos.toString("UTF-8");
        } finally { try { is.close(); } catch(Throwable ignored){ /* ignore */ } }
    }

    private static String xmlDecode(String s) {
        return s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'");
    }

    private static long parseLong(String s) {
        try { return Long.parseLong(s); } catch(Throwable e){ return 0L; }
    }

    private static String basicAuth(String user, String password) {
        String raw = (user == null ? "" : user) + ":" + (password == null ? "" : password);
        return "Basic " + Base64.encodeToString(raw.getBytes(), Base64.NO_WRAP);
    }

    private static void drain(HttpURLConnection conn, int code) {
        try {
            InputStream es = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (es != null) {
                byte[] buf = new byte[4096];
                while (es.read(buf) > 0) { }
                es.close();
            }
        } catch(Throwable ignored){ /* ignore */ }
    }
}