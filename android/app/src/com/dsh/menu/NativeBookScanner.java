package com.dsh.menu;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** v3.171 书库文件夹扫描：SAF 选择目录后递归收集可解析的电子书，暂存到缓存，由 JS 逐本读取并复用现有解析器。 */
final class NativeBookScanner {
    static final int REQ_BOOK_FOLDER = 1022;
    private static final long MAX_FILE = 50L * 1024 * 1024;
    private static final int MAX_FILES = 200;
    private static final int MAX_DEPTH = 8;
    private static final int MAX_ENTRIES = 5000, MAX_CHUNK = 512 * 1024;
    private final MainActivity host;
    private final List<File> staged = new ArrayList<>();
    private volatile boolean scanning = false;
    private boolean stopWalk, truncated;
    private int entriesSeen, dirsSeen;
    private long lastProgressAt;
    private File stageDir;
    NativeBookScanner(MainActivity host) { this.host = host; }

    void pick() {
        if (scanning) return;
        host.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                    host.startActivityForResult(intent, REQ_BOOK_FOLDER);
                } catch (Throwable e) {
                    notifyResult("{\"ok\":false,\"cancelled\":false,\"error\":\"" + esc(host.getString(R.string.native_book_picker_fail)) + "\"}");
                }
            }
        });
    }

    void onResult(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
            notifyResult("{\"ok\":false,\"cancelled\":true}");
            return;
        }
        final Uri tree = data.getData();
        try {
            host.getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Throwable ignored) { /* 仅本次读取也可继续 */ }
        if (scanning) return;
        scanning = true;
        new Thread(new Runnable() {
            public void run() { scan(tree); }
        }, "book-scan").start();
    }

    private void scan(Uri tree) {
        JSONObject out = new JSONObject();
        try {
            synchronized (this) { cleanup(); }
            File dir = new File(host.getCacheDir(), "bookscan");
            if (!dir.exists() && !dir.mkdirs()) throw new IOException(host.getString(R.string.native_book_cache_fail));
            stageDir = dir;
            stopWalk = false; truncated = false; entriesSeen = 0; dirsSeen = 0; lastProgressAt = 0;
            JSONArray files = new JSONArray();
            int[] skipped = new int[5]; // pdf, unsupported, large, errors, limit
            Set<String> seen = new HashSet<>();
            try {
                walk(tree, DocumentsContract.getTreeDocumentId(tree), 0, files, skipped, seen);
            } catch (Throwable e) {
                skipped[3]++;
            }
            out.put("ok", true);
            out.put("folder", treeName(tree));
            out.put("files", files);
            out.put("truncated", truncated);
            JSONObject sk = new JSONObject();
            sk.put("pdf", skipped[0]); sk.put("unsupported", skipped[1]); sk.put("large", skipped[2]);
            sk.put("errors", skipped[3]); sk.put("limit", skipped[4]);
            out.put("skipped", sk);
        } catch (Throwable e) {
            out = new JSONObject();
            try {
                out.put("ok", false);
                out.put("cancelled", false);
                out.put("error", e.getMessage() == null ? host.getString(R.string.native_book_scan_fail) : e.getMessage());
            } catch (Throwable ignored) { /* ignore */ }
        } finally {
            scanning = false;
        }
        notifyResult(out.toString());
    }

    private static String esc(String text) { return text == null ? "" : text.replace("\\", "\\\\").replace("\"", "\\\""); }

    private void notifyResult(final String json) {
        host.notifyJsOnUi("onNativeBookFolderScanned", json);
    }

    private void notifyProgress(int found) {
        long now = System.currentTimeMillis();
        if (!scanning || now - lastProgressAt < 150) return;
        lastProgressAt = now;
        host.notifyJsOnUi("onNativeBookScanProgress", String.valueOf(found), String.valueOf(dirsSeen));
    }

    private void walk(Uri tree, String parentId, int depth, JSONArray files, int[] skipped, Set<String> seen) {
        if (stopWalk || parentId == null || depth > MAX_DEPTH || seen.contains(parentId)) return;
        seen.add(parentId);
        dirsSeen++;
        ContentResolver cr = host.getContentResolver();
        Cursor c = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
            c = cr.query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE
            }, null, null, null);
            if (c == null) { skipped[3]++; return; }
            while (c.moveToNext()) {
                if (stopWalk) break;
                if (++entriesSeen > MAX_ENTRIES) { truncated = true; stopWalk = true; break; }
                if (files.length() >= MAX_FILES) { skipped[4]++; stopWalk = true; break; }
                String docId = c.getString(0);
                String name = c.getString(1);
                String mime = c.getString(2);
                long size = c.isNull(3) ? 0 : c.getLong(3);
                if (docId == null || name == null || name.startsWith(".")) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    if (depth < MAX_DEPTH) walk(tree, docId, depth + 1, files, skipped, seen);
                    continue;
                }
                String ext = extOf(name);
                if ("pdf".equals(ext)) { skipped[0]++; continue; }
                if (!supported(ext)) { skipped[1]++; continue; }
                if (size > MAX_FILE) { skipped[2]++; continue; }
                File target = new File(stageDir, "book_" + files.length() + "." + ext);
                try {
                    long copied = copyLimited(cr, DocumentsContract.buildDocumentUriUsingTree(tree, docId), target);
                    if (copied < 0) { target.delete(); skipped[2]++; continue; }
                    JSONObject item = new JSONObject();
                    item.put("index", staged.size());
                    item.put("name", name);
                    item.put("size", copied);
                    item.put("ext", ext);
                    staged.add(target);
                    files.put(item);
                    notifyProgress(files.length());
                } catch (Throwable e) {
                    target.delete();
                    skipped[3]++;
                }
            }
        } catch (Throwable e) {
            skipped[3]++;
        } finally {
            if (c != null) c.close();
        }
    }

    private long copyLimited(ContentResolver cr, Uri uri, File target) throws IOException {
        InputStream in = cr.openInputStream(uri);
        if (in == null) throw new IOException(host.getString(R.string.native_book_read_fail));
        FileOutputStream fos = new FileOutputStream(target);
        long total = 0;
        try {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_FILE) return -1;
                fos.write(buf, 0, n);
            }
            fos.flush();
            return total;
        } finally {
            try { fos.close(); } catch (Throwable ignored) { /* ignore */ }
            try { in.close(); } catch (Throwable ignored) { /* ignore */ }
        }
    }

    private static boolean supported(String ext) {
        return "txt".equals(ext) || "md".equals(ext) || "markdown".equals(ext) || "json".equals(ext)
                || "docx".equals(ext) || "epub".equals(ext) || "odt".equals(ext)
                || "rtf".equals(ext) || "html".equals(ext) || "htm".equals(ext);
    }

    private static String extOf(String name) {
        int dot = name == null ? -1 : name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return "";
        return name.substring(dot + 1).toLowerCase(Locale.US).replaceAll("[^a-z0-9]", "");
    }

    private String treeName(Uri tree) {
        try {
            String id = DocumentsContract.getTreeDocumentId(tree);
            int cut = Math.max(id.lastIndexOf(':'), id.lastIndexOf('/'));
            String name = cut >= 0 ? id.substring(cut + 1) : id;
            return name.isEmpty() ? host.getString(R.string.native_book_folder_default) : name;
        } catch (Throwable e) { return host.getString(R.string.native_book_folder_default); }
    }

    synchronized String readBase64(int index) { return readRange(index, 0, -1); }

    synchronized String readChunk(int index, int offset, int length) {
        if (length <= 0 || length > MAX_CHUNK) return "";
        return readRange(index, offset, length);
    }

    private String readRange(int index, int offset, int length) {
        try {
            if (index < 0 || index >= staged.size() || offset < 0) return "";
            File f = staged.get(index);
            if (f == null || !f.isFile() || f.length() > MAX_FILE) return "";
            long avail = f.length() - offset;
            if (avail <= 0) return "";
            int want = (int) Math.min(length < 0 ? avail : Math.min((long) length, avail), MAX_FILE);
            byte[] data = new byte[want];
            FileInputStream in = new FileInputStream(f);
            try {
                long skip = offset;
                while (skip > 0) { long s = in.skip(skip); if (s <= 0) return ""; skip -= s; }
                int off = 0;
                while (off < want) {
                    int n = in.read(data, off, want - off);
                    if (n <= 0) return "";
                    off += n;
                }
            } finally { try { in.close(); } catch (Throwable ignored) { /* ignore */ } }
            return Base64.encodeToString(data, Base64.NO_WRAP);
        } catch (Throwable e) { return ""; }
    }

    synchronized void clear() { cleanup(); }

    private void cleanup() {
        for (File f : staged) { try { if (f != null) f.delete(); } catch (Throwable ignored) { /* ignore */ } }
        staged.clear();
        if (stageDir != null) {
            try { File[] left = stageDir.listFiles(); if (left != null) for (File f : left) f.delete(); } catch (Throwable ignored) { /* ignore */ }
        }
    }
}
