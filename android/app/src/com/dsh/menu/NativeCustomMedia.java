package com.dsh.menu;

import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** v3.159：用户自选 SAF 自定义文件夹中的图片/视频枚举、受控读取与删除。 */
final class NativeCustomMedia {
    static final String PATH_PREFIX = "/custom-media/";
    private static final int MAX_DEPTH = 12;
    private static final int MAX_FILES = 5000;

    private NativeCustomMedia() { }

    static final class Doc {
        final Uri uri;
        final long size;
        final String mime;

        Doc(Uri uri, long size, String mime) {
            this.uri = uri;
            this.size = size;
            this.mime = mime;
        }
    }

    private static boolean isKnownKind(String kind) {
        if (kind == null) return false;
        for (String k : MainActivity.MIGRATION_FOLDER_KINDS) {
            if (k.equals(kind)) return true;
        }
        return false;
    }

    private static String tokenEncode(String docId) {
        return Base64.encodeToString(docId.getBytes(StandardCharsets.UTF_8),
                Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private static String makeUrl(MainActivity host, String kind, String docId, String name, String type) {
        String safe = name == null || name.isEmpty() ? ("media" + ("video".equals(type) ? ".mp4" : ".jpg")) : name;
        String lower = safe.toLowerCase(Locale.US);
        if (!lower.matches(".*\\.[a-z0-9]{2,5}$")) safe += "video".equals(type) ? ".mp4" : ".jpg";
        return "http://127.0.0.1:" + host.localServerPort() + "/custom-media/" +
                Uri.encode(kind) + "/" + tokenEncode(docId) + "/" + Uri.encode(safe);
    }

    private static String mediaType(String name, String mime) {
        String m = mime == null ? "" : mime.toLowerCase(Locale.US);
        if (m.startsWith("image/")) return "image";
        if (m.startsWith("video/")) return "video";
        String n = name == null ? "" : name.toLowerCase(Locale.US);
        if (n.matches(".*\\.(jpg|jpeg|png|webp|gif|bmp|heic|heif)$")) return "image";
        if (n.matches(".*\\.(mp4|webm|mov|m4v|mkv|3gp)$")) return "video";
        return null;
    }

    static void appendTo(MainActivity host, JSONArray out) {
        if (host == null || host.prefs == null || out == null) return;
        SharedPreferences prefs = host.prefs;
        Set<String> seen = new HashSet<String>();
        int[] count = new int[]{0};
        for (String kind : MainActivity.MIGRATION_FOLDER_KINDS) {
            String folder = prefs.getString("folder_" + kind, "");
            if (folder == null || folder.isEmpty()) continue;
            Uri tree;
            String rootId;
            try {
                tree = Uri.parse(folder);
                rootId = DocumentsContract.getTreeDocumentId(tree);
            } catch (Exception e) { continue; }
            String label = prefs.getString("folder_name_" + kind, "");
            if (label == null || label.isEmpty()) label = kind;
            collectTree(host, kind, label, tree, rootId, seen, out, count, 0);
            if (count[0] >= MAX_FILES) break;
        }
    }

    private static void collectTree(MainActivity host, String kind, String folderName, Uri tree,
                                    String parentDocId, Set<String> seen, JSONArray out,
                                    int[] count, int depth) {
        if (depth > MAX_DEPTH || count[0] >= MAX_FILES) return;
        ContentResolver cr = host.getContentResolver();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentDocId);
        String[] cols = new String[]{
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED
        };
        Cursor c = null;
        try {
            c = cr.query(children, cols, null, null, null);
            if (c == null) return;
            while (c.moveToNext() && count[0] < MAX_FILES) {
                String docId = c.getString(0);
                String name = c.getString(1);
                String mime = c.getString(2);
                long size = c.isNull(3) ? 0 : c.getLong(3);
                long mtime = c.isNull(4) ? 0 : c.getLong(4);
                if (docId == null || docId.isEmpty()) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    collectTree(host, kind, folderName, tree, docId, seen, out, count, depth + 1);
                    continue;
                }
                String type = mediaType(name, mime);
                if (type == null) continue;
                String key = tree.getAuthority() + "|" + docId;
                if (!seen.add(key)) continue;
                try {
                    JSONObject o = new JSONObject();
                    o.put("name", name == null || name.isEmpty() ? ("media" + ("video".equals(type) ? ".mp4" : ".jpg")) : name);
                    o.put("url", makeUrl(host, kind, docId, name, type));
                    o.put("type", type);
                    o.put("size", Math.max(0, size));
                    o.put("mtime", mtime);
                    o.put("source", "custom");
                    o.put("folderKind", kind);
                    o.put("folder", folderName);
                    out.put(o);
                    count[0]++;
                } catch (JSONException ignored) { /* 跳过单个异常条目 */ }
            }
        } catch (Exception ignored) {
            /* 单个自定义文件夹不可读时继续扫描其他文件夹 */
        } finally {
            if (c != null) { try { c.close(); } catch (Exception ignored) { } }
        }
    }

    private static Doc resolveDoc(Context ctx, String kind, String token) {
        if (ctx == null || kind == null || token == null || kind.isEmpty() || token.isEmpty() || !isKnownKind(kind)) return null;
        SharedPreferences prefs = ctx.getSharedPreferences("menu_prefs", Context.MODE_PRIVATE);
        String folder = prefs.getString("folder_" + kind, "");
        if (folder == null || folder.isEmpty()) return null;
        Uri tree;
        String docId;
        try {
            tree = Uri.parse(folder);
            docId = new String(Base64.decode(token, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
        if (docId == null || docId.isEmpty()) return null;
        Uri uri = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
        ContentResolver cr = ctx.getContentResolver();
        String[] cols = new String[]{DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_MIME_TYPE};
        Cursor c = null;
        long size = -1;
        String mime = null;
        try {
            c = cr.query(uri, cols, null, null, null);
            if (c != null && c.moveToFirst()) {
                size = c.isNull(0) ? -1 : c.getLong(0);
                mime = c.getString(1);
            }
        } catch (Exception ignored) { /* 某些 provider 不支持查询，仍尝试流式读取 */ }
        finally {
            if (c != null) { try { c.close(); } catch (Exception ignored) { } }
        }
        if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) return null;
        return new Doc(uri, size, mime);
    }

    static Doc resolve(Context ctx, String kind, String token) {
        return resolveDoc(ctx, kind, token);
    }

    static boolean delete(Context ctx, String url) {
        if (ctx == null || url == null) return false;
        int idx = url.indexOf("/custom-media/");
        if (idx < 0) return false;
        String rest = url.substring(idx + "/custom-media/".length());
        int cut = rest.length();
        int q = rest.indexOf('?'); if (q >= 0 && q < cut) cut = q;
        int h = rest.indexOf('#'); if (h >= 0 && h < cut) cut = h;
        rest = rest.substring(0, cut);
        int p1 = rest.indexOf('/');
        int p2 = p1 >= 0 ? rest.indexOf('/', p1 + 1) : -1;
        if (p1 <= 0 || p2 <= p1 + 1) return true;
        String kind = rest.substring(0, p1);
        String token = rest.substring(p1 + 1, p2);
        Doc doc = resolveDoc(ctx, kind, token);
        if (doc == null) return true;
        try {
            return DocumentsContract.deleteDocument(ctx.getContentResolver(), doc.uri);
        } catch (Exception e) {
            return false;
        }
    }
}
