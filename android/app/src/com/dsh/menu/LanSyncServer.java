package com.dsh.menu;

import org.json.JSONArray;
import android.util.Log;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Enumeration;

/**
 * 局域网直连同步服务：只暴露 /sync 与 /pending，全部请求必须带随机 token。
 * 不做文件访问，只转发经过 JS 生成的同步 JSON。
 */
public class LanSyncServer {
    private static LanSyncServer instance;
    private ServerSocket server;
    private Thread thread;
    private String token = "";
    private int port = 0;
    private volatile String hostData = "{}";
    private volatile String pending = "";
    private volatile String lastBatchId = "";
    private volatile boolean running = false;
    private final java.util.concurrent.atomic.AtomicInteger active = new java.util.concurrent.atomic.AtomicInteger();

    public static synchronized LanSyncServer get() {
        if (instance == null) instance = new LanSyncServer();
        return instance;
    }

    public synchronized JSONObject start() throws Exception {
        stop();
        token = java.util.UUID.randomUUID().toString().replace("-", "");
        server = new ServerSocket(0);
        port = server.getLocalPort();
        running = true;
        thread = new Thread(new Runnable() {
            public void run() { acceptLoop(); }
        }, "menu-lan-sync");
        thread.setDaemon(true);
        thread.start();
        JSONObject out = new JSONObject();
        out.put("ok", true);
        out.put("ip", localIp());
        out.put("port", port);
        out.put("token", token);
        return out;
    }

    public synchronized void stop() {
        running = false;
        try { if (server != null) server.close(); } catch (Throwable ignored) { }
        server = null;
        thread = null;
    }

    public void setHostData(String json) { if (json != null) hostData = json; }
    public String getPending() { String p = pending; pending = ""; return p == null ? "" : p; }
    public boolean isRunning() { return running; }

    private void acceptLoop() {
        while (running) {
            try {
                final Socket client = server.accept();
                client.setSoTimeout(8000);
                if(active.incrementAndGet() > 8){
                    active.decrementAndGet();
                    try { client.close(); } catch (Throwable ignored) { }
                    continue;
                }
                new Thread(new Runnable() {
                    public void run() { try { handle(client); } finally { active.decrementAndGet(); } }
                }).start();
            } catch (Throwable e) {
                if (!running) return;
            }
        }
    }

    private void handle(Socket client) {
        try {
            InputStream in = client.getInputStream();
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int b;
            while ((b = in.read()) >= 0) {
                head.write(b);
                byte[] hb = head.toByteArray();
                int n = hb.length;
                if (n >= 4 && hb[n-4] == '\r' && hb[n-3] == '\n' && hb[n-2] == '\r' && hb[n-1] == '\n') break;
                if (n > 16384) break;
            }
            String headers = new String(head.toByteArray(), StandardCharsets.ISO_8859_1);
            String[] lines = headers.split("\r\n");
            if (lines.length == 0) return;
            String[] req = lines[0].split(" ");
            if (req.length < 2) return;
            String method = req[0], path = req[1];
            int contentLength = 0;
            String headerToken = "";
            for (String line : lines) {
                int c = line.indexOf(':');
                if (c <= 0) continue;
                String hn = line.substring(0, c).trim();
                String hv = line.substring(c + 1).trim();
                if (hn.equalsIgnoreCase("Content-Length")) {
                    try { contentLength = Integer.parseInt(hv); } catch (Throwable ignored) { Log.w("MenuLanSync", "bad Content-Length: " + hv, ignored); }
                } else if (hn.equalsIgnoreCase("X-Menu-Token")) {
                    headerToken = hv;
                }
            }
            byte[] body = new byte[0];
            if (contentLength > 0) {
                if (contentLength > 24 * 1024 * 1024) { respond(client, 413, "{\"ok\":false,\"error\":\"too large\"}"); return; }
                body = new byte[contentLength];
                int off = 0;
                while (off < contentLength) {
                    int n = in.read(body, off, contentLength - off);
                    if (n < 0) break;
                    off += n;
                }
            }
            String qToken = query(path, "token");
            // 新协议仅从请求头读取 token；保留 query 兼容旧版本客户端
            if (!token.equals(headerToken) && !token.equals(qToken)) { respond(client, 403, "{\"ok\":false,\"error\":\"bad token\"}"); return; }
            String route = path.contains("?") ? path.substring(0, path.indexOf('?')) : path;
            if ("OPTIONS".equals(method)) { respond(client, 200, "{}"); return; }
            if ("/info".equals(route)) {
                respond(client, 200, new JSONObject().put("ok", true).put("port", port).toString());
            } else if ("/sync".equals(route) && "GET".equals(method)) {
                long since = 0;
                try { since = Long.parseLong(query(path, "since")); } catch (Throwable ignored) { Log.w("MenuLanSync", "bad since param", ignored); }
                respond(client, 200, filterSince(hostData, since));
            } else if ("/sync".equals(route) && "POST".equals(method)) {
                String bodyStr = new String(body, StandardCharsets.UTF_8);
                JSONObject pkg;
                try { pkg = new JSONObject(bodyStr); } catch (Throwable e) { respond(client, 400, "{\"ok\":false,\"error\":\"bad json\"}"); return; }
                if (!"menu-lan-sync".equals(pkg.optString("type"))) { respond(client, 400, "{\"ok\":false,\"error\":\"bad type\"}"); return; }
                String batchId = pkg.optString("batchId", "");
                if (!batchId.isEmpty() && batchId.equals(lastBatchId)) {
                    respond(client, 200, new JSONObject().put("ok", true).put("duplicate", true).put("batchId", batchId).toString());
                    return;
                }
                pending = bodyStr;
                lastBatchId = batchId;
                respond(client, 200, new JSONObject().put("ok", true).put("committed", true).put("batchId", batchId).toString());
            } else if ("/pending".equals(route) && "GET".equals(method)) {
                String p = getPending();
                respond(client, 200, p.isEmpty() ? "{\"ok\":true,\"empty\":true}" : p);
            } else {
                respond(client, 404, "{\"ok\":false,\"error\":\"not found\"}");
            }
        } catch (Throwable e) { Log.w("MenuLanSync", "handle request failed", e);
        } finally {
            try { client.close(); } catch (Throwable ignored) { }
        }
    }

    private String filterSince(String data, long since) {
        try {
            JSONObject pkg = new JSONObject(data);
            if (since <= 0) return pkg.toString();
            JSONArray names = new JSONArray();
            names.put("dishes").put("memos").put("diary").put("pantry").put("profiles")
                    .put("tagGroups").put("graphEdges").put("cookHistory").put("dietEvents");
            for (int i = 0; i < names.length(); i++) {
                String key = names.getString(i);
                JSONArray src = pkg.optJSONArray(key);
                if (src == null) continue;
                JSONArray dst = new JSONArray();
                for (int j = 0; j < src.length(); j++) {
                    JSONObject o = src.optJSONObject(j);
                    if (o != null && o.optLong("syncAt", 0) > since) dst.put(o);
                }
                pkg.put(key, dst);
            }
            JSONArray tombs = pkg.optJSONArray("tombstones");
            if (tombs != null) {
                JSONArray dst = new JSONArray();
                for (int i = 0; i < tombs.length(); i++) {
                    JSONObject o = tombs.optJSONObject(i);
                    if (o != null && o.optLong("at", 0) > since) dst.put(o);
                }
                pkg.put("tombstones", dst);
            }
            pkg.put("ok", true);
            pkg.put("since", since);
            return pkg.toString();
        } catch (Throwable e) {
            return "{\"ok\":false,\"error\":\"bad package\"}";
        }
    }

    private void respond(Socket s, int code, String json) {
        try {
            OutputStream out = s.getOutputStream();
            byte[] body = json.getBytes(StandardCharsets.UTF_8);
            String head = "HTTP/1.1 " + code + " OK\r\nContent-Type: application/json; charset=utf-8\r\n" +
                    "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: Content-Type, X-Menu-Token\r\n" +
                    "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\nContent-Length: " + body.length + "\r\nConnection: close\r\n\r\n";
            out.write(head.getBytes(StandardCharsets.ISO_8859_1));
            out.write(body);
            out.flush();
        } catch (Throwable e) { Log.w("MenuLanSync", "respond failed", e); }
    }

    private String query(String path, String key) {
        int q = path.indexOf('?');
        if (q < 0) return "";
        for (String part : path.substring(q + 1).split("&")) {
            int eq = part.indexOf('=');
            if (eq > 0 && part.substring(0, eq).equals(key)) {
                try { return java.net.URLDecoder.decode(part.substring(eq + 1), "UTF-8"); } catch (Throwable ignored) { return part.substring(eq + 1); }
            }
        }
        return "";
    }

    private String localIp() {
        try {
            Enumeration<NetworkInterface> nets = NetworkInterface.getNetworkInterfaces();
            for (NetworkInterface net : Collections.list(nets)) {
                if (!net.isUp() || net.isLoopback()) continue;
                for (InetAddress addr : Collections.list(net.getInetAddresses())) {
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress()) return addr.getHostAddress();
                }
            }
        } catch (Throwable e) { Log.w("MenuLanSync", "detect local IP failed", e); }
        return "127.0.0.1";
    }
}
