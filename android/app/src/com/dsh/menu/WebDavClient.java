package com.dsh.menu;

import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** v3.143 从 MainActivity 拆出的 WebDAV 原生网络客户端（保持原有 100MB 限制与 Basic Auth 行为）。 */
public final class WebDavClient {
    private static final int MAX_BYTES = 100 * 1024 * 1024;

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
            result.put("message", code >= 200 && code < 300 ? "上传成功" : "HTTP " + code);
            return result.toString();
        } catch (Throwable e) {
            try { result.put("ok", false); result.put("message", String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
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
                result.put("ok", false); result.put("status", code); result.put("message", "HTTP " + code);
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
            try { result.put("ok", false); result.put("message", String.valueOf(e.getMessage())); } catch(Throwable ignored){ /* ignore */ }
            return result.toString();
        } finally {
            if (conn != null) conn.disconnect();
        }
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