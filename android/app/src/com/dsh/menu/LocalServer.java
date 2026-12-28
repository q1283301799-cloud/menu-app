package com.dsh.menu;

import android.content.Context;
import android.util.Log;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.Arrays;
import java.util.Comparator;

/**
 * Serves the bundled web assets on 127.0.0.1 so the page runs on a real http origin.
 * Also serves user video files from the app's media directory, with HTTP Range support
 * so <video> and MediaPlayer can seek.
 */
final class LocalServer implements Runnable {

    /**
     * 固定端口非常重要：WebView 的 localStorage / IndexedDB 按 origin 隔离，
     * 而 origin 包含端口。以前用 new ServerSocket(0) 每次启动端口都变，
     * 结果就是每次打开 App 都像新安装一样，之前的数据全部看不到。
     */
    private static final int LOOPBACK_PORT = 18765;

    private final Context appContext;
    private final AssetManager assets;
    /** v3.176：打包器写入 assets/__brotli__ 时，文本资源按 Brotli 预压缩存储；首次请求后缓存结果。 */
    private int brotliAssetsState = 0;
    private final String entry;
    private final File mediaDir;
    private final String apkPath;
    private ServerSocket socket;
    private Thread thread;
    private volatile boolean running = true;
    private final ExecutorService workers = Executors.newFixedThreadPool(6);

    LocalServer(Context context, AssetManager assets, String entry, File mediaDir, String apkPath) {
        this.appContext = context == null ? null : context.getApplicationContext();
        this.assets = assets;
        this.entry = entry;
        this.mediaDir = mediaDir;
        this.apkPath = apkPath;
    }

    void start() throws IOException {
        IOException last = null;
        // 端口固定（origin 依赖端口，不能换号）；偶发被上一次进程/其他应用占用时短暂重试几次
        for (int attempt = 0; attempt < 5; attempt++) {
            ServerSocket s = new ServerSocket();
            try {
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), LOOPBACK_PORT), 8);
                socket = s;
                thread = new Thread(this, "asset-server");
                thread.setDaemon(true);
                thread.start();
                return;
            } catch (IOException e) {
                last = e;
                try { s.close(); } catch (IOException ignored) { }
                if (attempt < 4) {
                    try { Thread.sleep(200); } catch (InterruptedException ie) { Thread.currentThread().interrupt(); break; }
                }
            }
        }
        throw last != null ? last : new IOException("无法绑定本地端口 " + LOOPBACK_PORT);
    }

    int getPort() {
        return socket.getLocalPort();
    }

    void stop() {
        running = false;
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
        }
        workers.shutdownNow();
    }

    @Override
    public void run() {
        while (running) {
            Socket c = null;
            try {
                c = socket.accept();
                final Socket client = c;
                workers.execute(new Runnable() {
                    @Override
                    public void run() {
                        try { handle(client); }
                        catch (Throwable e) { Log.w("MenuLocalServer", "handle client failed", e); }
                        finally {
                            try { client.close(); } catch (IOException ignored) { }
                        }
                    }
                });
            } catch (IOException e) {
                if (!running) return;
            } catch (Throwable e) {
                if (!running) return;
            }
        }
    }

    private void handle(Socket c) {
        try {
            BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"));
            String requestLine = in.readLine();
            if (requestLine == null) return;

            String[] parts = requestLine.split(" ");
            String method = parts.length >= 1 ? parts[0] : "GET";
            String path = parts.length >= 2 ? parts[1] : "/";

            String range = null;
            String header;
            while ((header = in.readLine()) != null && !header.isEmpty()) {
                int colon = header.indexOf(':');
                if (colon > 0 && header.substring(0, colon).trim().equalsIgnoreCase("Range")) {
                    range = header.substring(colon + 1).trim();
                }
            }

            if (path.equals("/") || path.isEmpty()) path = "/" + entry;
            // 路径只做百分号解码：URLDecoder 会把 '+' 解成空格，导致含 '+' 的文件名（如 2024+1.jpg）404
            path = URLDecoder.decode(path.replace("+", "%2B"), "UTF-8");
            if (path.contains("..")) path = "/" + entry;

            String assetPath = path.startsWith("/") ? path.substring(1) : path;
            String query = "";
            int q = assetPath.indexOf('?');
            if (q >= 0) { query = assetPath.substring(q + 1); assetPath = assetPath.substring(0, q); }

            OutputStream out = c.getOutputStream();

            if (assetPath.startsWith("media/")) {
                serveMedia(out, assetPath.substring("media/".length()), range, method, query.contains("thumb=1"));
                return;
            }
            if (assetPath.startsWith("custom-media/")) {
                serveCustomMedia(out, assetPath.substring("custom-media/".length()), range, method);
                return;
            }

            byte[] data = readAsset(assetPath);
            if (data == null) {
                byte[] body = "Not Found".getBytes("UTF-8");
                out.write(("HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\n" +
                        "Content-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                out.write(body);
            } else {
                serveAsset(out, assetPath, data, range);
            }
            out.flush();
        } catch (Exception e) { Log.w("MenuLocalServer", "respond failed", e);
        }
    }

    private static boolean isBrotliAsset(String p) {
        if (p == null) return false;
        String s = p.toLowerCase(Locale.US);
        return s.endsWith(".html") || s.endsWith(".js") || s.endsWith(".css")
                || s.endsWith(".json") || s.endsWith(".txt") || s.endsWith(".svg");
    }

    private boolean hasBrotliAssets() {
        if (brotliAssetsState == 0) {
            brotliAssetsState = -1;
            byte[] marker = readAsset("__brotli__");
            if (marker != null && marker.length > 0) brotliAssetsState = 1;
        }
        return brotliAssetsState == 1;
    }

    private void serveAsset(OutputStream out, String assetPath, byte[] data, String range) throws IOException {
        int total = data.length;
        int start = 0;
        int end = total - 1;
        boolean partial = false;
        boolean brotli = isBrotliAsset(assetPath) && hasBrotliAssets();
        String encoding = brotli ? "Content-Encoding: br\r\nVary: Accept-Encoding\r\n" : "";
        boolean dynamicAsset = assetPath.endsWith(".html") || assetPath.endsWith(".js") || assetPath.endsWith(".css");
        // v3.136: 升级 APK 后 WebView 曾复用旧 index.html，旧页面引用已被拆分掉的 menu-modules 处理器，
        // 导致成果墙上传/写日记点击无响应。入口 URL 带版本号，同时 HTML/JS/CSS 禁止落盘缓存。
        String cache = dynamicAsset ? "no-store, no-cache, must-revalidate, max-age=0" : "public, max-age=3600";
        String cacheExtra = dynamicAsset ? "Pragma: no-cache\r\nExpires: 0\r\n" : "";
        String csp = assetPath.endsWith(".html")
                ? "Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http: https:; media-src 'self' data: blob: http: https:; connect-src 'self' data: blob: http: https: ws: wss:; font-src 'self' data:; worker-src 'self' blob:; frame-src 'self' http: https:\r\n"
                : "";
        String secHeaders = "X-Content-Type-Options: nosniff\r\n" + csp;
        if (range != null && range.startsWith("bytes=")) {
            String spec = range.substring("bytes=".length()).split(",")[0].trim();
            String[] bounds = spec.split("-", -1);
            try {
                if (bounds.length == 2) {
                    if (!bounds[0].isEmpty()) {
                        start = Integer.parseInt(bounds[0].trim());
                        if (!bounds[1].isEmpty()) end = Integer.parseInt(bounds[1].trim());
                    } else if (!bounds[1].isEmpty()) {
                        int suffix = Integer.parseInt(bounds[1].trim());
                        start = Math.max(0, total - suffix);
                        end = total - 1;
                    }
                    partial = start >= 0 && start < total && end >= start;
                    if (partial) end = Math.min(end, total - 1);
                }
            } catch (NumberFormatException ignored) {
                partial = false;
            }
        }
        if (partial) {
            int length = end - start + 1;
            out.write(("HTTP/1.1 206 Partial Content\r\nContent-Type: " + mime(assetPath) + "\r\n" + encoding +
                    "Accept-Ranges: bytes\r\n" +
                    "Content-Range: bytes " + start + "-" + end + "/" + total + "\r\n" +
                    "Content-Length: " + length + "\r\n" +
                    "Cache-Control: " + cache + "\r\n" + cacheExtra + secHeaders + "Connection: close\r\n\r\n").getBytes("UTF-8"));
            out.write(data, start, length);
        } else {
            out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + mime(assetPath) + "\r\n" + encoding +
                    "Accept-Ranges: bytes\r\n" +
                    "Content-Length: " + total + "\r\n" +
                    "Cache-Control: " + cache + "\r\n" + cacheExtra + secHeaders + "Connection: close\r\n\r\n").getBytes("UTF-8"));
            out.write(data);
        }
    }

    private void serveMedia(OutputStream out, String name, String range, String method, boolean wantThumb) throws IOException {
        if (mediaDir == null || name == null || name.isEmpty()) {
            writeNotFound(out);
            return;
        }
        File file = resolveMediaFile(mediaDir, name);
        if (file == null || !file.isFile()) {
            writeNotFound(out);
            return;
        }

        if (wantThumb) {
            File thumb = ensureThumb(file, name);
            if (thumb != null) {
                long ts = thumb.length();
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: " + ts +
                        "\r\nCache-Control: private, max-age=86400\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                FileInputStream tin = new FileInputStream(thumb);
                try {
                    byte[] buf = new byte[32 * 1024];
                    int n;
                    while ((n = tin.read(buf)) > 0) out.write(buf, 0, n);
                } finally { try { tin.close(); } catch (Exception ignored) { /* 关闭缩略图流 */ } }
                out.flush();
                return;
            }
        }

        long size = file.length();
        long start = 0;
        long end = size - 1;
        boolean partial = false;

        if (range != null && range.startsWith("bytes=")) {
            try {
                String spec = range.substring(6).trim();
                int dash = spec.indexOf('-');
                if (dash >= 0) {
                    String a = spec.substring(0, dash).trim();
                    String b = spec.substring(dash + 1).trim();
                    if (a.isEmpty()) {
                        long suffix = Long.parseLong(b);
                        start = Math.max(0, size - suffix);
                    } else {
                        start = Long.parseLong(a);
                        if (!b.isEmpty()) end = Long.parseLong(b);
                    }
                    end = Math.min(end, size - 1);
                    if (start < 0 || start > end || start >= size) {
                        out.write(("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */" + size +
                                "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                        out.flush();
                        return;
                    }
                    partial = true;
                }
            } catch (Exception ignored) {
                partial = false;
                start = 0;
                end = size - 1;
            }
        }

        long length = end - start + 1;
        String mime = mime(name);
        String header = "HTTP/1.1 " + (partial ? "206 Partial Content" : "200 OK") + "\r\n" +
                "Content-Type: " + mime + "\r\n" +
                "Content-Length: " + length + "\r\n" +
                "Accept-Ranges: bytes\r\n" +
                (partial ? "Content-Range: bytes " + start + "-" + end + "/" + size + "\r\n" : "") +
                "Cache-Control: no-store\r\n" +
                "Connection: close\r\n\r\n";
        out.write(header.getBytes("UTF-8"));

        if ("HEAD".equalsIgnoreCase(method)) {
            out.flush();
            return;
        }

        FileInputStream fis = new FileInputStream(file);
        try {
            long skip = start;
            while (skip > 0) {
                long n = fis.skip(skip);
                if (n <= 0) break;
                skip -= n;
            }
            byte[] buf = new byte[8192];
            long remaining = length;
            while (remaining > 0) {
                int read = fis.read(buf, 0, (int) Math.min(buf.length, remaining));
                if (read < 0) break;
                out.write(buf, 0, read);
                remaining -= read;
            }
            out.flush();
        } finally {
            fis.close();
        }
    }

    /** v3.159：从用户选择的 SAF 自定义文件夹流式读取图片/视频，支持 Range 与 HEAD。 */
    private void serveCustomMedia(OutputStream out, String rest, String range, String method) throws IOException {
        int p1 = rest.indexOf('/');
        int p2 = p1 >= 0 ? rest.indexOf('/', p1 + 1) : -1;
        if (p1 <= 0 || p2 <= p1 + 1) { writeNotFound(out); return; }
        String kind = rest.substring(0, p1);
        String token = rest.substring(p1 + 1, p2);
        String name = rest.substring(p2 + 1);
        NativeCustomMedia.Doc doc = NativeCustomMedia.resolve(appContext, kind, token);
        if (doc == null) { writeNotFound(out); return; }
        InputStream in = null;
        try {
            in = appContext.getContentResolver().openInputStream(doc.uri);
            if (in == null) { writeNotFound(out); return; }
            long size = doc.size;
            boolean known = size > 0;
            long start = 0;
            long end = known ? size - 1 : -1;
            boolean partial = false;
            if (known && range != null && range.startsWith("bytes=")) {
                try {
                    String spec = range.substring(6).trim();
                    int dash = spec.indexOf('-');
                    if (dash >= 0) {
                        String a = spec.substring(0, dash).trim();
                        String b = spec.substring(dash + 1).trim();
                        if (a.isEmpty()) {
                            long suffix = Long.parseLong(b);
                            start = Math.max(0, size - suffix);
                        } else {
                            start = Long.parseLong(a);
                            if (!b.isEmpty()) end = Long.parseLong(b);
                        }
                        end = Math.min(end, size - 1);
                        if (start < 0 || start > end || start >= size) {
                            out.write(("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */" + size +
                                    "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                            out.flush();
                            return;
                        }
                        partial = true;
                    }
                } catch (Exception ignored) {
                    partial = false;
                    start = 0;
                    end = size - 1;
                }
            }
            String type = doc.mime != null && !doc.mime.isEmpty() ? doc.mime : mime(name);
            if (known) {
                long length = end - start + 1;
                out.write(("HTTP/1.1 " + (partial ? "206 Partial Content" : "200 OK") + "\r\nContent-Type: " + type +
                        "\r\nContent-Length: " + length + "\r\nAccept-Ranges: bytes\r\n" +
                        (partial ? "Content-Range: bytes " + start + "-" + end + "/" + size + "\r\n" : "") +
                        "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                if ("HEAD".equalsIgnoreCase(method)) { out.flush(); return; }
                long skip = start;
                while (skip > 0) {
                    long n = in.skip(skip);
                    if (n <= 0) { if (in.read() < 0) break; n = 1; }
                    skip -= n;
                }
                byte[] buf = new byte[32 * 1024];
                long remaining = length;
                while (remaining > 0) {
                    int read = in.read(buf, 0, (int) Math.min(buf.length, remaining));
                    if (read < 0) break;
                    out.write(buf, 0, read);
                    remaining -= read;
                }
            } else {
                out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + type +
                        "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
                if ("HEAD".equalsIgnoreCase(method)) { out.flush(); return; }
                byte[] buf = new byte[32 * 1024];
                int read;
                while ((read = in.read(buf)) > 0) out.write(buf, 0, read);
            }
            out.flush();
        } finally {
            if (in != null) { try { in.close(); } catch (Exception ignored) { /* 关闭 SAF 流 */ } }
        }
    }

    private void writeNotFound(OutputStream out) throws IOException {
        byte[] body = "Not Found".getBytes("UTF-8");
        out.write(("HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\n" +
                "Content-Length: " + body.length + "\r\nConnection: close\r\n\r\n").getBytes("UTF-8"));
        out.write(body);
        out.flush();
    }

    private byte[] readAsset(String path) {
        InputStream is = null;
        try {
            is = assets.open(path);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) {
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        } catch (IOException e) {
            // v3.138: 兜底：若 APK 内 assets 条目路径或目录项异常，AssetManager.open 会抛 FileNotFoundException。
            // 此时按正斜杠路径直接从已安装 APK 的 assets/ 条目读取。
            byte[] fromApk = readApkAsset(path);
            if (fromApk != null) return fromApk;
            android.util.Log.w("MenuAppAsset", "open failed: " + path + " -> " + e);
            return null;
        } finally {
            if (is != null) {
                try { is.close(); } catch (IOException ignored) { }
            }
        }
    }

    private byte[] readApkAsset(String path) {
        if (apkPath == null || apkPath.isEmpty()) return null;
        try (java.util.zip.ZipFile zf = new java.util.zip.ZipFile(apkPath)) {
            java.util.zip.ZipEntry ze = zf.getEntry("assets/" + path);
            if (ze == null) {
                android.util.Log.w("MenuAppAsset", "zip entry missing: assets/" + path + " apk=" + apkPath);
                return null;
            }
            try (InputStream is = zf.getInputStream(ze)) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
                return bos.toByteArray();
            }
        } catch (IOException e) {
            android.util.Log.w("MenuAppAsset", "zip fallback failed: " + apkPath + " -> " + e);
            return null;
        }
    }

    /** v3.138 媒体缩略图缓存：同一原图只在首次请求时生成 360px JPEG，存于 .thumbs 并复用。 */
    /** v3.162：统一根目录下按分类解析 /media/ 路径，兼容旧根目录视频与旧 imported-music URL。 */
    private static File resolveMediaFile(File mediaDir, String name) throws IOException {
        File root = mediaDir.getCanonicalFile();
        String rootPath = root.getCanonicalPath();
        String rel = name.replace('\\', '/');
        java.util.ArrayList<String> candidates = new java.util.ArrayList<String>();
        if (rel.startsWith("imported-music/")) {
            candidates.add("music/" + rel.substring("imported-music/".length()));
            candidates.add(rel);
        } else if (rel.indexOf('/') < 0) {
            candidates.add(rel);
            candidates.add("videos/" + rel);
            candidates.add("images/" + rel);
            candidates.add("music/" + rel);
        } else {
            candidates.add(rel);
        }
        for (String c : candidates) {
            File f = new File(root, c).getCanonicalFile();
            String fp = f.getCanonicalPath();
            if (!fp.equals(rootPath) && !fp.startsWith(rootPath + File.separator)) continue;
            if (f.isFile()) return f;
        }
        return null;
    }

    private File ensureThumb(File src, String name) {
        try {
            String lower = name == null ? "" : name.toLowerCase(Locale.US);
            if (!(lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".webp") || lower.endsWith(".bmp"))) return null;
            if (src.length() <= 48 * 1024) return null;
            File dir = new File(mediaDir, ".thumbs");
            if (!dir.exists() && !dir.mkdirs()) return null;
            String key = src.getName() + "|" + src.length() + "|" + src.lastModified();
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] d = md.digest(key.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 12; i++) sb.append(String.format(Locale.US, "%02x", d[i]));
            File dest = new File(dir, sb.toString() + ".jpg");
            if (dest.isFile() && dest.length() > 0) { dest.setLastModified(System.currentTimeMillis()); return dest; }
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(src.getAbsolutePath(), bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            if (maxDim <= 480) return null;
            int sample = 1;
            while (maxDim / sample > 720) sample *= 2;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            opts.inPreferredConfig = Bitmap.Config.RGB_565;
            Bitmap bmp = BitmapFactory.decodeFile(src.getAbsolutePath(), opts);
            if (bmp == null) return null;
            int w = bmp.getWidth(), h = bmp.getHeight(), m = Math.max(w, h);
            Bitmap outBmp = bmp;
            try {
                if (m > 360) {
                    float sc = 360f / m;
                    outBmp = Bitmap.createScaledBitmap(bmp, Math.max(1, Math.round(w * sc)), Math.max(1, Math.round(h * sc)), true);
                }
                File part = new File(dir, dest.getName() + ".part");
                FileOutputStream fo = new FileOutputStream(part);
                boolean ok;
                try { ok = outBmp.compress(Bitmap.CompressFormat.JPEG, 72, fo); fo.flush(); }
                finally { try { fo.close(); } catch (Exception ignored) { /* 缩略图回退原图 */ } }
                if (!ok || part.length() <= 0) { try { part.delete(); } catch (Exception ignored) { /* 缩略图回退原图 */ } return null; }
                if (!part.renameTo(dest)) { try { part.delete(); } catch (Exception ignored) { /* 缩略图回退原图 */ } return dest.isFile() ? dest : null; }
                pruneThumbs(dir);
                return dest;
            } finally {
                if (outBmp != bmp) { try { outBmp.recycle(); } catch (Exception ignored) { /* 缩略图回退原图 */ } }
                try { bmp.recycle(); } catch (Exception ignored) { /* 缩略图回退原图 */ }
            }
        } catch (Throwable e) {
            return null;
        }
    }

    /** v3.154 缩略图缓存容量上限 + LRU 淘汰：最多 240 个 / 约 24MB，超出按最后访问时间清理最旧项。 */
    private static final int THUMB_MAX_FILES = 240;
    private static final long THUMB_MAX_BYTES = 24L * 1024L * 1024L;
    private static void pruneThumbs(File dir) {
        try {
            File[] files = dir.listFiles();
            if (files == null || files.length <= THUMB_MAX_FILES) {
                long total = 0L;
                if (files != null) for (File f : files) if (f.isFile() && f.getName().endsWith(".jpg")) total += f.length();
                if (total <= THUMB_MAX_BYTES) return;
            }
            Arrays.sort(files, new Comparator<File>() {
                public int compare(File a, File b) { return Long.compare(a.lastModified(), b.lastModified()); }
            });
            long total = 0L;
            for (File f : files) if (f.isFile() && f.getName().endsWith(".jpg")) total += f.length();
            int count = 0;
            for (File f : files) if (f.isFile() && f.getName().endsWith(".jpg")) count++;
            for (File f : files) {
                if (!(f.isFile() && f.getName().endsWith(".jpg"))) continue;
                if (count <= THUMB_MAX_FILES && total <= THUMB_MAX_BYTES) break;
                long len = f.length();
                if (f.delete()) { count--; total -= len; }
            }
        } catch (Throwable ignored) { /* 清理失败不影响缩略图返回 */ }
    }

    private static String mime(String p) {
        String s = p.toLowerCase(Locale.US);
        if (s.endsWith(".html") || s.endsWith(".htm")) return "text/html; charset=utf-8";
        if (s.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (s.endsWith(".css")) return "text/css; charset=utf-8";
        if (s.endsWith(".woff2")) return "font/woff2";
        if (s.endsWith(".woff")) return "font/woff";
        if (s.endsWith(".ttf")) return "font/ttf";
        if (s.endsWith(".otf")) return "font/otf";
        if (s.endsWith(".json")) return "application/json; charset=utf-8";
        if (s.endsWith(".png")) return "image/png";
        if (s.endsWith(".jpg") || s.endsWith(".jpeg")) return "image/jpeg";
        if (s.endsWith(".webp")) return "image/webp";
        if (s.endsWith(".gif")) return "image/gif";
        if (s.endsWith(".bmp")) return "image/bmp";
        if (s.endsWith(".svg")) return "image/svg+xml";
        if (s.endsWith(".ico")) return "image/x-icon";
        if (s.endsWith(".mp4") || s.endsWith(".m4v")) return "video/mp4";
        if (s.endsWith(".mp3")) return "audio/mpeg";
        if (s.endsWith(".ogg") || s.endsWith(".oga")) return "audio/ogg";
        if (s.endsWith(".wav")) return "audio/wav";
        if (s.endsWith(".m4a")) return "audio/mp4";
        if (s.endsWith(".webm")) return "video/webm";
        if (s.endsWith(".mov")) return "video/quicktime";
        if (s.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
}

