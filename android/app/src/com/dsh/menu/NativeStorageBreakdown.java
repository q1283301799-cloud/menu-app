package com.dsh.menu;

import android.database.Cursor;
import android.net.Uri;
import android.os.StatFs;
import android.provider.DocumentsContract;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/** v3.167 从 MainActivity 拆出的存储分类扫描/容量统计（供 Bridge.requestStorageBreakdown 调用）。 */
public final class NativeStorageBreakdown {
    private final MainActivity host;
    private final AtomicInteger seqRef = new AtomicInteger(0);

    public NativeStorageBreakdown(MainActivity host) {
        this.host = host;
    }


    @JavascriptInterface
    public void requestStorageBreakdown(final String requestId) {
        // v3.127: 新请求会使旧扫描尽快停止；只有最新一次扫描结果会回传前端，并带回 requestId 供前端丢弃过时结果
        final int seq = seqRef.incrementAndGet();
        new Thread(new Runnable() {
            public void run() {
                String json = buildStorageBreakdownJson(seq, requestId);
                if (json != null && seq == seqRef.get()) {
                    host.notifyJsOnUi("onStorageBreakdown", json);
                }
            }
        }, "menu-storage-breakdown").start();
    }

    private void addStorageStat(Map<String, long[]> map, String key, long files, long bytes) {
        if (key == null) return;
        long[] v = map.get(key);
        if (v == null) { v = new long[]{0L, 0L}; map.put(key, v); }
        v[0] += Math.max(0L, files);
        v[1] += Math.max(0L, bytes);
    }

    private String classifyStorageRel(String rel) {
        String r = rel == null ? "" : rel.replace('\\', '/').toLowerCase(Locale.ROOT);
        if (r.startsWith("images/")) return "images";
        if (r.startsWith("videos/")) return "videos";
        if (r.startsWith("pdfbooks/") || r.startsWith("books/")) return "books";
        if (r.startsWith("fonts/")) return "fonts";
        if (r.startsWith("memos/")) return "memos";
        if (r.startsWith("trash/")) return "other";
        if (r.startsWith("imported-music/") || r.startsWith("music/")) return "audio";
        if (r.startsWith("recipes/") || r.startsWith("backups/") || r.startsWith("exports/") || r.startsWith("downloads/") || r.startsWith("books/")) return "documents";
        if (r.startsWith("migrated-folders/")) return "migrated";
        String ext = "";
        int slash = r.lastIndexOf('/');
        int dot = r.lastIndexOf('.');
        if (dot > slash) ext = r.substring(dot);
        if (ext.equals(".jpg") || ext.equals(".jpeg") || ext.equals(".png") || ext.equals(".webp")
                || ext.equals(".gif") || ext.equals(".bmp") || ext.equals(".avif") || ext.equals(".svg") || ext.equals(".heic")) return "images";
        if (ext.equals(".mp4") || ext.equals(".mov") || ext.equals(".mkv") || ext.equals(".avi") || ext.equals(".webm")
                || ext.equals(".m4v") || ext.equals(".3gp") || ext.equals(".ts") || ext.equals(".flv")) return "videos";
        if (ext.equals(".mp3") || ext.equals(".wav") || ext.equals(".flac") || ext.equals(".aac") || ext.equals(".ogg")
                || ext.equals(".m4a") || ext.equals(".opus") || ext.equals(".wma")) return "audio";
        if (ext.equals(".ttf") || ext.equals(".otf") || ext.equals(".woff") || ext.equals(".woff2")) return "fonts";
        if (ext.equals(".pdf") || ext.equals(".epub") || ext.equals(".mobi") || ext.equals(".azw3")) return "books";
        if (ext.equals(".doc") || ext.equals(".docx") || ext.equals(".xls") || ext.equals(".xlsx") || ext.equals(".ppt")
                || ext.equals(".pptx") || ext.equals(".txt") || ext.equals(".md") || ext.equals(".csv") || ext.equals(".json")
                || ext.equals(".rtf") || ext.equals(".odt")) return "documents";
        return "other";
    }

    private void scanStorageDir(File dir, String relPrefix, String fixedKey, Map<String, long[]> map,
                                int[] budget, boolean[] truncated, int depth, Set<String> excludeDirs, int seq) {
        if (dir == null || depth > 16) return;
        if (seq != seqRef.get()) return;
        if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; return; }
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (seq != seqRef.get()) return;
            if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; return; }
            String name = f.getName();
            String rel = relPrefix.isEmpty() ? name : relPrefix + "/" + name;
            if (f.isDirectory()) {
                if (excludeDirs != null && excludeDirs.contains(f.getAbsolutePath())) continue;
                budget[1]--;
                scanStorageDir(f, rel, fixedKey, map, budget, truncated, depth + 1, excludeDirs, seq);
            } else if (f.isFile()) {
                budget[0]--;
                budget[1]--;
                long len = 0;
                try { len = f.length(); } catch (Throwable ignored) { /* ignore */ }
                String key = fixedKey != null ? fixedKey : classifyStorageRel(rel);
                addStorageStat(map, key, 1L, len);
            }
        }
    }

    private void measureSavTreeStorage(Uri tree, String authority, String parentId, int depth, int[] budget,
                                       long[] fc, boolean[] truncated, Set<String> scannedDirs,
                                       Set<String> countedDocs, int seq) {
        if (seq != seqRef.get()) return;
        if (depth > 8 || parentId == null) return;
        String dirKey = authority + "|" + parentId;
        // v3.127: 跨自定义文件夹共享已扫描目录与已统计文件，避免同一个 SAF 文件夹被选到多个类型时重复计数
        if (scannedDirs.contains(dirKey)) return;
        if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; return; }
        budget[1]--;
        scannedDirs.add(dirKey);
        Cursor c = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
            c = host.getContentResolver().query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE
            }, null, null, null);
            if (c == null) return;
            while (c.moveToNext()) {
                if (seq != seqRef.get()) return;
                if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; break; }
                String docId = c.getString(0);
                String mime = c.getString(1);
                long size = c.isNull(2) ? -1 : c.getLong(2);
                if (docId == null) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    measureSavTreeStorage(tree, authority, docId, depth + 1, budget, fc, truncated, scannedDirs, countedDocs, seq);
                } else {
                    String docKey = authority + "|" + docId;
                    if (!countedDocs.add(docKey)) continue;
                    budget[0]--;
                    budget[1]--;
                    fc[0]++;
                    if (size > 0) fc[1] += size;
                }
            }
        } catch (Throwable ignored) { /* ignore */ } finally {
            if (c != null) { try { c.close(); } catch (Throwable ignored) { /* ignore */ } }
        }
    }

    private String buildStorageBreakdownJson(int seq, String requestId) {
        JSONObject out = new JSONObject();
        try {
            File mediaRoot = (host.mediaDir != null) ? host.mediaDir : host.getFilesDir();
            File memoRoot = host.memoDir;
            Map<String, long[]> map = new LinkedHashMap<String, long[]>();
            int[] budget = new int[]{200000, 400000};
            boolean[] truncated = new boolean[]{false};
            String mediaPath = mediaRoot.getAbsolutePath();
            String memoPath = memoRoot != null ? memoRoot.getAbsolutePath() : "";
            boolean memoInsideMedia = !memoPath.isEmpty() && (memoPath.equals(mediaPath) || memoPath.startsWith(mediaPath + File.separator));
            boolean mediaInsideMemo = !memoPath.isEmpty() && !memoInsideMedia && mediaPath.startsWith(memoPath + File.separator);
            if (memoInsideMedia) {
                // 默认备忘目录落在媒体目录内时：先按备忘录归类，再扫媒体并跳过该子目录
                scanStorageDir(memoRoot, "", "memos", map, budget, truncated, 0, null, seq);
                Set<String> ex = new HashSet<String>();
                ex.add(memoPath);
                scanStorageDir(mediaRoot, "", null, map, budget, truncated, 0, ex, seq);
            } else {
                scanStorageDir(mediaRoot, "", null, map, budget, truncated, 0, null, seq);
                if (memoRoot != null && !mediaInsideMemo) {
                    scanStorageDir(memoRoot, "", "memos", map, budget, truncated, 0, null, seq);
                }
            }
            if (seq != seqRef.get()) return null;
            Set<String> scannedDirs = new HashSet<String>();
            Set<String> countedDocs = new HashSet<String>();
            for (String kind : MainActivity.MIGRATION_FOLDER_KINDS) {
                if (seq != seqRef.get()) return null;
                if (budget[0] <= 0 || budget[1] <= 0) { truncated[0] = true; break; }
                String uriStr = "";
                try { uriStr = host.prefs.getString("folder_" + kind, ""); } catch (Throwable ignored) { /* ignore */ }
                if (uriStr == null || uriStr.isEmpty()) continue;
                try {
                    Uri tree = Uri.parse(uriStr);
                    String authority = tree.getAuthority() == null ? "" : tree.getAuthority();
                    String rootId = DocumentsContract.getTreeDocumentId(tree);
                    long[] fc = new long[]{0L, 0L};
                    boolean[] t2 = new boolean[]{false};
                    measureSavTreeStorage(tree, authority, rootId, 0, budget, fc, t2, scannedDirs, countedDocs, seq);
                    if (t2[0]) truncated[0] = true;
                    if (fc[0] > 0) addStorageStat(map, "folder:" + kind, fc[0], fc[1]);
                } catch (Throwable ignored) { /* ignore */ }
            }
            if (seq != seqRef.get()) return null;
            JSONArray arr = new JSONArray();
            for (Map.Entry<String, long[]> e : map.entrySet()) {
                if (e.getValue()[0] <= 0) continue;
                JSONObject c = new JSONObject();
                c.put("key", e.getKey());
                c.put("files", e.getValue()[0]);
                c.put("bytes", e.getValue()[1]);
                arr.put(c);
            }
            long total = 0, free = 0;
            try {
                StatFs stat = new StatFs(mediaRoot.getAbsolutePath());
                total = stat.getTotalBytes();
                free = stat.getAvailableBytes();
            } catch (Throwable ignored) { /* ignore */ }
            out.put("ok", true);
            out.put("source", "android");
            out.put("total", total);
            out.put("free", free);
            out.put("truncated", truncated[0]);
            if (requestId != null && !requestId.isEmpty()) out.put("requestId", requestId);
            out.put("categories", arr);
            try {
                String webData = host.getDataDir().getAbsolutePath() + "/app_webview";
                out.put("locations", host.storage == null ? new JSONArray() : host.storage.locationsJson(host.prefs, webData));
                out.put("rootDir", host.storage == null ? "" : host.storage.rootDir.getAbsolutePath());
                out.put("scannedAt", System.currentTimeMillis());
                out.put("manifestSchema", NativeStorageBrowser.SCHEMA_VERSION);
                out.put("migrationStatus", host.storage == null ? "" : (host.storage.migrateConflictCount > 0 ? "partial" : (host.storage.migratedCount > 0 ? "completed" : "noop")));
            } catch (Throwable ignored) { /* ignore */ }
        } catch (Throwable e) {
            try { out.put("ok", false); out.put("message", String.valueOf(e.getMessage())); } catch (Throwable ignored) { /* ignore */ }
        }
        return out.toString();
    }
}
