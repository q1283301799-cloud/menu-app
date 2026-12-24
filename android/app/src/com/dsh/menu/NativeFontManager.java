package com.dsh.menu;

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** v3.158 从 MainActivity 拆出的字体文件夹导入/扫描与列表管理。 */
final class NativeFontManager {
    private final MainActivity host;

    NativeFontManager(MainActivity host) { this.host = host; }

    void importFontFolder(Uri treeUri, boolean fromPicker) {
        try {
            File outDir = new File(host.mediaDir, "fonts");
            if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("无法创建字体目录");
            String folderName = queryTreeName(treeUri);
            if (fromPicker) {
                host.prefs.edit()
                        .putString("folder_font", treeUri.toString())
                        .putString("folder_name_font", folderName == null ? "字体文件夹" : folderName)
                        .apply();
            }
            JSONArray result = new JSONArray();
            String rootId = DocumentsContract.getTreeDocumentId(treeUri);
            scanFontChildren(treeUri, rootId, 0, outDir, result, new HashSet<String>());
            JSONObject out = new JSONObject();
            out.put("fonts", result);
            out.put("folder", folderName == null ? host.prefs.getString("folder_name_font", "") : folderName);
            host.notifyJsOnUi("onNativeFontsImported", out.toString());
        } catch (Throwable e) {
            host.notifyJsOnUi("onNativeFontsImported", listFontsJson(host.prefs.getString("folder_name_font", "")));
        }
    }

    void scanFontChildren(Uri treeUri, String parentId, int depth, File outDir,
                                  JSONArray result, Set<String> seen) {
        if (depth > 2 || result.length() >= 100 || parentId == null || seen.contains(parentId)) return;
        seen.add(parentId);
        Cursor cursor = null;
        try {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentId);
            cursor = host.getContentResolver().query(children, new String[]{
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_SIZE
            }, null, null, null);
            if (cursor == null) return;
            while (cursor.moveToNext() && result.length() < 100) {
                String docId = cursor.getString(0);
                String name = cursor.getString(1);
                String mime = cursor.getString(2);
                long size = cursor.getLong(3);
                if (docId == null || name == null) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    scanFontChildren(treeUri, docId, depth + 1, outDir, result, seen);
                    continue;
                }
                String ext = fontExtension(name);
                if (ext.isEmpty() || size > 40L * 1024 * 1024) continue;
                String hash = Integer.toHexString((name + "|" + size).hashCode());
                String outName = "f_" + hash + "." + ext;
                File target = new File(outDir, outName);
                if (!target.isFile() || target.length() != size) {
                    Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                    InputStream in = host.getContentResolver().openInputStream(docUri);
                    if (in == null) continue;
                    FileOutputStream out = new FileOutputStream(target);
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    in.close();
                    out.close();
                }
                JSONObject item = new JSONObject();
                item.put("name", name);
                item.put("url", "/media/fonts/" + outName);
                item.put("format", ext);
                item.put("size", target.length());
                result.put(item);
            }
        } catch (Throwable ignored) { /* ignore */ } finally {
            if (cursor != null) cursor.close();
        }
    }

    String fontExtension(String name) {
        String lower = name == null ? "" : name.toLowerCase(Locale.US);
        if (lower.endsWith(".ttf")) return "ttf";
        if (lower.endsWith(".otf")) return "otf";
        if (lower.endsWith(".woff2")) return "woff2";
        if (lower.endsWith(".woff")) return "woff";
        return "";
    }

    String listFontsJson(String folderName) {
        JSONObject out = new JSONObject();
        JSONArray fonts = new JSONArray();
        try {
            File dir = new File(host.mediaDir, "fonts");
            File[] files = dir.listFiles();
            if (files != null) {
                Arrays.sort(files, new Comparator<File>() {
                    public int compare(File a, File b) { return a.getName().compareTo(b.getName()); }
                });
                for (File f : files) {
                    if (f == null || !f.isFile()) continue;
                    String ext = fontExtension(f.getName());
                    if (ext.isEmpty()) continue;
                    JSONObject item = new JSONObject();
                    item.put("name", f.getName());
                    item.put("url", "/media/fonts/" + f.getName());
                    item.put("format", ext);
                    item.put("size", f.length());
                    fonts.put(item);
                    if (fonts.length() >= 100) break;
                }
            }
            out.put("fonts", fonts);
            out.put("folder", folderName == null ? "" : folderName);
        } catch (Throwable ignored) { /* ignore */ }
        return out.toString();
    }

    String queryTreeName(Uri tree) {
        Cursor c = null;
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
            c = host.getContentResolver().query(doc,
                    new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                String name = c.getString(0);
                if (name != null && !name.isEmpty()) return name;
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        return "已选择文件夹";
    }
}
