package com.dsh.menu;

import android.content.Context;
import android.content.Intent;
import android.util.Log;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Environment;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Locale;

/**
 * v3.162：应用内统一文件根目录 menu-app，所有内容按英文分类文件夹集中存放：
 * images / videos / recipes / memos / downloads / backups / exports / fonts / books / music / pdfbooks。
 * 启动时把旧版分散目录（Movies/menu-media、Documents/menu-memos 等）安全迁移进统一根目录。
 */
final class NativeStorageLayout {
    private final Context context;
    final File rootDir;
    final File imagesDir;
    final File videosDir;
    final File recipesDir;
    final File memosDir;
    final File downloadsDir;
    final File p2pDir;
    final File backupsDir;
    final File exportsDir;
    final File fontsDir;
    final File booksDir;
    final File musicDir;
    final File pdfbooksDir;
    final File imagesRecipesDir, imagesDiaryDir, imagesWallDir, imagesDraftsDir, imagesTrashDir, imagesThumbsDir;
    final File videosRecipesDir, videosDiaryDir, videosWallDir, videosDraftsDir, videosTrashDir;
    final File backupsAutoDir, backupsManualDir, trashDir;
    int migratedCount = 0;
    int migrateConflictCount = 0;
    boolean migrationAttempted = false;

    static NativeStorageLayout create(MainActivity host) {
        File ext = host.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
        if (ext == null) ext = host.getFilesDir();
        File root = new File(ext, "menu-app");
        File mediaBase = host.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        if (mediaBase == null) mediaBase = host.getFilesDir();
        File legacyMedia = new File(mediaBase, "menu-media");
        File memoBase = host.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
        if (memoBase == null) memoBase = host.getFilesDir();
        File legacyMemos = new File(memoBase, "menu-memos");
        return new NativeStorageLayout(host, root, legacyMedia, legacyMemos);
    }

    NativeStorageLayout(File root, File legacyMedia, File legacyMemos) {
        this(null, root, legacyMedia, legacyMemos);
    }

    NativeStorageLayout(Context context, File root, File legacyMedia, File legacyMemos) {
        this.context = context;
        this.rootDir = root;
        this.imagesDir = sub("images");
        this.videosDir = sub("videos");
        this.recipesDir = sub("recipes");
        this.memosDir = sub("memos");
        this.downloadsDir = sub("downloads");
        this.p2pDir = new File(downloadsDir, "p2p");
        this.backupsDir = sub("backups");
        this.exportsDir = sub("exports");
        this.fontsDir = sub("fonts");
        this.booksDir = sub("books");
        this.musicDir = sub("music");
        this.pdfbooksDir = sub("pdfbooks");
        this.imagesRecipesDir = new File(imagesDir, "recipes");
        this.imagesDiaryDir = new File(imagesDir, "diary");
        this.imagesWallDir = new File(imagesDir, "wall");
        this.imagesDraftsDir = new File(imagesDir, "drafts");
        this.imagesTrashDir = new File(imagesDir, "trash");
        this.imagesThumbsDir = new File(imagesDir, "thumbs");
        this.videosRecipesDir = new File(videosDir, "recipes");
        this.videosDiaryDir = new File(videosDir, "diary");
        this.videosWallDir = new File(videosDir, "wall");
        this.videosDraftsDir = new File(videosDir, "drafts");
        this.videosTrashDir = new File(videosDir, "trash");
        this.backupsAutoDir = new File(backupsDir, "auto");
        this.backupsManualDir = new File(backupsDir, "manual");
        this.trashDir = sub("trash");
        ensureDir(rootDir);
        ensureDir(imagesDir); ensureDir(videosDir); ensureDir(recipesDir); ensureDir(memosDir);
        ensureDir(downloadsDir); ensureDir(p2pDir); ensureDir(backupsDir); ensureDir(exportsDir);
        ensureDir(fontsDir); ensureDir(booksDir); ensureDir(musicDir); ensureDir(pdfbooksDir);
        File[] subDirs = new File[]{imagesRecipesDir, imagesDiaryDir, imagesWallDir, imagesDraftsDir, imagesTrashDir, imagesThumbsDir,
                videosRecipesDir, videosDiaryDir, videosWallDir, videosDraftsDir, videosTrashDir, backupsAutoDir, backupsManualDir, trashDir};
        for (File d : subDirs) ensureDir(d);
        migrateLegacy(legacyMedia, legacyMemos);
        ensureDir(imagesDir); ensureDir(videosDir); ensureDir(memosDir);
        NativeStorageBrowser.writeManifest(this, null);
    }

    private File sub(String name) { return new File(rootDir, name); }

    private String label(int resId) { return context == null ? "" : context.getString(resId); }

    static void ensureDir(File d) { try { if (d != null && !d.exists()) d.mkdirs(); } catch (Throwable ignored) { Log.w("MenuStorageLayout", "ensureDir failed", ignored); } }

    void migrateLegacy(File legacyMedia, File legacyMemos) {
        migrationAttempted = true;
        try {
            if (legacyMedia != null && legacyMedia.isDirectory() && !samePath(legacyMedia, rootDir)) {
                /* 旧子目录直接迁移到同名英文分类目录 */
                moveDir(legacyMedia, "images", imagesDir);
                moveDir(legacyMedia, "videos", videosDir);
                moveDir(legacyMedia, "pdfbooks", pdfbooksDir);
                moveDir(legacyMedia, "fonts", fontsDir);
                moveDir(legacyMedia, "migrated-folders", new File(rootDir, "migrated-folders"));
                moveDir(legacyMedia, "imported-music", musicDir);
                /* 旧版视频/音频文件直接位于 menu-media 根目录 */
                File[] rootFiles = legacyMedia.listFiles();
                if (rootFiles != null) {
                    for (File f : rootFiles) {
                        if (f == null || !f.isFile()) continue;
                        String n = f.getName().toLowerCase(Locale.US);
                        if (n.endsWith(".part") || n.endsWith(".tmp")) continue;
                        File destDir = isVideoName(n) ? videosDir : (isImageName(n) ? imagesDir : null);
                        if (destDir != null) moveFile(f, new File(destDir, f.getName()));
                    }
                }
            }
            if (legacyMemos != null && legacyMemos.isDirectory() && !samePath(legacyMemos, memosDir)) {
                File[] files = legacyMemos.listFiles();
                if (files != null) {
                    for (File f : files) {
                        if (f != null && f.isFile()) moveFile(f, new File(memosDir, f.getName()));
                    }
                }
            }
        } catch (Throwable ignored) { /* 迁移失败保留旧目录，不阻断启动 */ }
    }

    private static boolean samePath(File a, File b) {
        try { return a.getCanonicalPath().equals(b.getCanonicalPath()); } catch (Throwable e) { return false; }
    }

    private static boolean isVideoName(String n) {
        return n.endsWith(".mp4") || n.endsWith(".mov") || n.endsWith(".webm") || n.endsWith(".mkv")
                || n.endsWith(".avi") || n.endsWith(".m4v") || n.endsWith(".3gp") || n.endsWith(".ts") || n.endsWith(".flv");
    }

    private static boolean isImageName(String n) {
        return n.endsWith(".jpg") || n.endsWith(".jpeg") || n.endsWith(".png") || n.endsWith(".webp")
                || n.endsWith(".gif") || n.endsWith(".bmp") || n.endsWith(".heic");
    }

    private void moveDir(File legacyRoot, String name, File destDir) {
        try {
            File src = new File(legacyRoot, name);
            if (!src.isDirectory()) return;
            ensureDir(destDir);
            File[] list = src.listFiles();
            if (list == null) return;
            for (File f : list) {
                if (f == null) continue;
                File target = new File(destDir, f.getName());
                if (f.isFile()) moveFile(f, target);
                else if (f.isDirectory()) moveDirRecursive(f, target);
            }
            File[] left = src.listFiles();
            if (left != null && left.length == 0) { try { src.delete(); } catch (Throwable ignored) { } }
        } catch (Throwable ignored) { Log.w("MenuStorageLayout", "legacy directory migration failed", ignored); /* 保留原处 */ }
    }

    private void moveDirRecursive(File srcDir, File destDir) {
        ensureDir(destDir);
        File[] list = srcDir.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (f == null) continue;
            File target = new File(destDir, f.getName());
            if (f.isDirectory()) moveDirRecursive(f, target);
            else moveFile(f, target);
        }
    }

    private void moveFile(File src, File dest) {
        try {
            if (src == null || !src.isFile() || dest == null) return;
            if (dest.exists() && dest.length() >= src.length()) { migrateConflictCount++; return; }
            File parent = dest.getParentFile();
            if (parent != null) ensureDir(parent);
            if (src.renameTo(dest)) { migratedCount++; return; }
            if (dest.exists()) { try { dest.delete(); } catch (Throwable ignored) { } }
            copyFile(src, dest);
            try { src.delete(); } catch (Throwable ignored) { }
            migratedCount++;
        } catch (Throwable ignored) { migrateConflictCount++; Log.w("MenuStorageLayout", "legacy file migration failed: " + src, ignored); /* 保留旧文件 */ }
    }

    private static void copyFile(File src, File dest) throws IOException {
        InputStream in = new FileInputStream(src);
        OutputStream out = new FileOutputStream(dest);
        try {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            out.flush();
        } finally {
            try { in.close(); } catch (Throwable ignored) { }
            try { out.close(); } catch (Throwable ignored) { }
        }
    }

    /** 把 kind 映射到统一根目录下的分类文件夹；未知 kind 返回 null。 */
    File folderFor(String kind) {
        String k = kind == null ? "" : kind.trim().toLowerCase(Locale.US);
        if (k.equals("root") || k.equals("app")) return rootDir;
        if (k.equals("images") || k.equals("image") || k.equals("wall") || k.equals("diary")) return imagesDir;
        if (k.equals("videos") || k.equals("video")) return videosDir;
        if (k.equals("recipes") || k.equals("recipe")) return recipesDir;
        if (k.equals("memos") || k.equals("memo")) return memosDir;
        if (k.equals("downloads") || k.equals("download")) return downloadsDir;
        if (k.equals("p2p")) return p2pDir;
        if (k.equals("backups") || k.equals("backup")) return backupsDir;
        if (k.equals("exports") || k.equals("export") || k.equals("body") || k.equals("drinks")) return exportsDir;
        if (k.equals("fonts") || k.equals("font")) return fontsDir;
        if (k.equals("books") || k.equals("book")) return booksDir;
        if (k.equals("music") || k.equals("audio")) return musicDir;
        if (k.equals("pdfbooks")) return pdfbooksDir;
        if (k.equals("trash")) return trashDir;
        return null;
    }

    File defaultDirForSaveKind(String kind, String fileName) {
        String k = kind == null ? "" : kind.trim().toLowerCase(Locale.US);
        if (k.equals("image")) return imagesDir;
        if (k.equals("backup")) return backupsDir;
        if (k.equals("music")) return musicDir;
        if (k.equals("books")) return booksDir;
        if (k.equals("download")) return downloadsDir;
        if (k.equals("export")) {
            String n = fileName == null ? "" : fileName;
            if (n.startsWith("菜品库") || n.contains("菜谱")) return recipesDir;
            return exportsDir;
        }
        return exportsDir;
    }

    JSONArray appFoldersJson() {
        JSONArray arr = new JSONArray();
        addFolder(arr, "root", label(R.string.native_storage_root), rootDir);
        addFolder(arr, "videos", label(R.string.native_player_video), videosDir);
        addFolder(arr, "images", label(R.string.native_storage_images), imagesDir);
        addFolder(arr, "recipes", label(R.string.native_storage_recipes), recipesDir);
        addFolder(arr, "memos", label(R.string.native_storage_memos), memosDir);
        addFolder(arr, "downloads", label(R.string.native_storage_downloads), downloadsDir);
        addFolder(arr, "p2p", label(R.string.native_p2p_channel_title), p2pDir);
        addFolder(arr, "backups", label(R.string.native_storage_backups), backupsDir);
        addFolder(arr, "exports", label(R.string.native_storage_exports), exportsDir);
        addFolder(arr, "fonts", label(R.string.native_storage_fonts), fontsDir);
        addFolder(arr, "books", label(R.string.native_storage_books), booksDir);
        addFolder(arr, "music", label(R.string.native_storage_music), musicDir);
        addFolder(arr, "pdfbooks", label(R.string.native_storage_pdfbooks), pdfbooksDir);
        addFolder(arr, "trash", label(R.string.native_storage_trash), trashDir);
        return arr;
    }

    private static void addFolder(JSONArray arr, String key, String label, File dir) {
        try {
            JSONObject o = new JSONObject();
            o.put("key", key);
            o.put("label", label);
            o.put("path", dir == null ? "" : dir.getAbsolutePath());
            o.put("kind", "folder");
            arr.put(o);
        } catch (Throwable ignored) { Log.w("MenuStorageLayout", "addFolder failed: " + key, ignored); }
    }

    /** 供设置→数据「文件保存位置」展示：每类数据对应一条实际路径。 */
    JSONArray locationsJson(SharedPreferences prefs, String webDataPath) {
        JSONArray arr = new JSONArray();
        try {
            JSONObject data = new JSONObject();
            data.put("key", "appdata");
            data.put("label", label(R.string.native_storage_business_data));
            data.put("path", (webDataPath == null ? "" : webDataPath) + "（WebView localStorage / IndexedDB）");
            data.put("kind", "storage");
            arr.put(data);
            String[][] defs = new String[][]{
                    {"videos", label(R.string.native_player_video), "videos"},
                    {"images", label(R.string.native_storage_images), "images"},
                    {"recipes", label(R.string.native_storage_recipes_short), "recipes"},
                    {"memos", label(R.string.native_storage_memos), "memos"},
                    {"downloads", label(R.string.native_storage_downloads), "downloads"},
                    {"p2p", label(R.string.native_p2p_channel_title), "p2p"},
                    {"backups", label(R.string.native_storage_backups), "backups"},
                    {"exports", label(R.string.native_storage_exports), "exports"},
                    {"books", label(R.string.native_storage_books_short), "books"},
                    {"music", label(R.string.native_storage_music), "music"},
                    {"fonts", label(R.string.native_storage_fonts), "fonts"},
                    {"pdfbooks", label(R.string.native_storage_pdfbooks), "pdfbooks"}
            };
            for (String[] d : defs) {
                File dir = folderFor(d[2]);
                JSONObject o = new JSONObject();
                o.put("key", d[0]);
                o.put("label", d[1]);
                o.put("path", dir == null ? "" : dir.getAbsolutePath());
                o.put("kind", "folder");
                arr.put(o);
            }
            String[][] kinds = new String[][]{
                    {"backup", label(R.string.native_storage_custom_backup)}, {"export", label(R.string.native_storage_custom_export)}, {"video", label(R.string.native_storage_custom_video)},
                    {"image", label(R.string.native_storage_custom_image)}, {"memo", label(R.string.native_storage_custom_memo)}, {"download", label(R.string.native_storage_custom_download)},
                    {"books", label(R.string.native_storage_custom_books)}, {"music", label(R.string.native_storage_custom_music)}, {"font", label(R.string.native_storage_custom_font)},
                    {"body", label(R.string.native_storage_custom_body)}
            };
            for (String[] k : kinds) {
                String uri = prefs == null ? "" : prefs.getString("folder_" + k[0], "");
                String name = prefs == null ? "" : prefs.getString("folder_name_" + k[0], "");
                if (uri != null && !uri.isEmpty()) {
                    JSONObject o = new JSONObject();
                    o.put("key", "custom:" + k[0]);
                    o.put("label", k[1]);
                    o.put("path", (name == null || name.isEmpty() ? label(R.string.native_storage_folder_selected) : name) + " · " + uri);
                    o.put("kind", "saf");
                    arr.put(o);
                }
            }
        } catch (Throwable ignored) { Log.w("MenuStorageLayout", "locationsJson failed", ignored); }
        return arr;
    }

    /** 软件内文件浏览：列出分类文件夹内的文件与子目录（最多 500 项）。 */
    String listFolderJson(String kind) {
        try {
            JSONObject out = new JSONObject();
            File dir = folderFor(kind);
            if (dir == null) dir = rootDir;
            ensureDir(dir);
            JSONArray files = new JSONArray();
            File[] list = dir.listFiles();
            if (list != null) {
                Arrays.sort(list, new Comparator<File>() {
                    public int compare(File a, File b) {
                        if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                        return a.getName().compareToIgnoreCase(b.getName());
                    }
                });
                int count = 0;
                for (File f : list) {
                    if (f == null || count >= 500) break;
                    JSONObject o = new JSONObject();
                    o.put("name", f.getName());
                    o.put("dir", f.isDirectory());
                    o.put("size", f.isFile() ? f.length() : 0);
                    files.put(o);
                    count++;
                }
            }
            out.put("ok", true);
            out.put("key", kind == null ? "root" : kind);
            out.put("path", dir.getAbsolutePath());
            out.put("truncated", list != null && list.length > 500);
            out.put("files", files);
            return out.toString();
        } catch (Throwable e) {
            return "{\"ok\":false,\"files\":[],\"error\":\"list_failed\"}";
        }
    }

    /** 快捷打开文件夹：优先用系统文件界面定位，失败时复制路径并提示；软件内可用 listFolderJson 浏览。 */
    void openFolder(final MainActivity host, String kind) {
        try {
            String k = kind == null ? "root" : kind.trim().toLowerCase(Locale.US);
            SharedPreferences prefs = host.prefs;
            String tree = prefs == null ? "" : prefs.getString("folder_" + k, "");
            if (tree != null && !tree.isEmpty()) {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(Uri.parse(tree), "vnd.android.document/directory");
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    host.startActivity(intent);
                    return;
                } catch (Throwable ignored) { /* 回退到 app 目录 */ }
            }
            File dir = folderFor(k);
            if (dir == null) dir = rootDir;
            ensureDir(dir);
            final String path = dir.getAbsolutePath();
            host.copyToClipboard(host.getString(R.string.native_storage_location_title), path);
            try {
                String ext = Environment.getExternalStorageDirectory().getAbsolutePath();
                if (path.startsWith(ext + "/")) {
                    String rel = path.substring(ext.length() + 1);
                    Uri uri = Uri.parse("content://com.android.externalstorage.documents/document/primary%3A" + Uri.encode(rel));
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(uri, "vnd.android.document/directory");
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    host.startActivity(intent);
                    host.toast(host.getString(R.string.native_folder_opened_fmt, path));
                    return;
                }
            } catch (Throwable ignored) { /* 文件管理器不可用 */ }
            host.toast(host.getString(R.string.native_save_path_copied_fmt, path));
        } catch (Throwable e) {
            host.toast(host.getString(R.string.native_folder_open_fail));
        }
    }
}
