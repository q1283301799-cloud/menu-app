package com.dsh.menu;

import android.content.ContentValues;
import android.util.Log;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** v3.163 unified storage: manifest, in-app file browser, rename/move/delete into trash, export ZIP. */
public class NativeStorageBrowser {
    static final String APP_VERSION = "3.173";
    static final int SCHEMA_VERSION = 2;
    static final String[] CATEGORIES = new String[]{"images", "videos", "recipes", "memos", "downloads", "backups", "exports", "fonts", "books", "music", "pdfbooks", "trash"};
    static final String[] SUBFOLDERS = new String[]{"images/recipes", "images/diary", "images/wall", "images/drafts", "images/trash", "images/thumbs",
            "videos/recipes", "videos/diary", "videos/wall", "videos/drafts", "videos/trash", "backups/auto", "backups/manual"};
    static final int MAX_LIST = 500;

    final MainActivity host;
    final NativeStorageLayout layout;

    NativeStorageBrowser(MainActivity host, NativeStorageLayout layout) {
        this.host = host;
        this.layout = layout;
    }

    static String isoNow() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date());
    }

    static void writeManifest(NativeStorageLayout layout, JSONObject extra) {
        try {
            if (layout == null || layout.rootDir == null) return;
            StringBuilder sb = new StringBuilder();
            sb.append("{\n  \"schemaVersion\": ").append(SCHEMA_VERSION);
            sb.append(",\n  \"appVersion\": \"").append(APP_VERSION).append("\"");
            sb.append(",\n  \"root\": \"menu-app\",\n  \"categories\": [");
            for (int i = 0; i < CATEGORIES.length; i++) { if (i > 0) sb.append(", "); sb.append('"').append(CATEGORIES[i]).append('"'); }
            sb.append("],\n  \"subfolders\": [");
            for (int i = 0; i < SUBFOLDERS.length; i++) { if (i > 0) sb.append(", "); sb.append('"').append(SUBFOLDERS[i]).append('"'); }
            sb.append("],\n  \"migration\": {\"status\": \"");
            String status = layout.migrateConflictCount > 0 ? "partial" : (layout.migratedCount > 0 ? "completed" : "noop");
            sb.append(status).append("\", \"moved\": ").append(layout.migratedCount)
              .append(", \"conflicts\": ").append(layout.migrateConflictCount)
              .append(", \"attempted\": ").append(layout.migrationAttempted)
              .append(", \"at\": \"").append(isoNow()).append("\", \"legacySources\": [\"menu-media\", \"menu-memos\"]}");
            sb.append(",\n  \"updatedAt\": \"").append(isoNow()).append("\"\n}\n");
            File tmp = new File(layout.rootDir, ".manifest.json.tmp");
            File out = new File(layout.rootDir, "manifest.json");
            FileOutputStream fos = new FileOutputStream(tmp);
            try { fos.write(sb.toString().getBytes("UTF-8")); fos.flush(); } finally { fos.close(); }
            if (out.exists()) out.delete();
            if (!tmp.renameTo(out)) {
                FileOutputStream fos2 = new FileOutputStream(out);
                try { fos2.write(sb.toString().getBytes("UTF-8")); } finally { fos2.close(); }
                tmp.delete();
            }
        } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "writeManifest failed", ignored); }
    }

    static String sanitizeRel(String rel) throws IOException {
        if (rel == null) return "";
        String r = rel.replace('\\', '/').trim();
        while (r.startsWith("/")) r = r.substring(1);
        while (r.endsWith("/")) r = r.substring(0, r.length() - 1);
        if (r.isEmpty()) return "";
        String[] parts = r.split("/");
        List<String> clean = new ArrayList<String>();
        for (String p : parts) {
            if (p.isEmpty() || p.equals(".")) continue;
            if (p.equals("..") || p.indexOf('\0') >= 0 || p.indexOf(':') >= 0) throw new IOException("invalid_path");
            clean.add(p);
        }
        StringBuilder sb = new StringBuilder();
        for (String p : clean) { if (sb.length() > 0) sb.append('/'); sb.append(p); }
        return sb.toString();
    }

    static String safeName(String name) throws IOException {
        String n = name == null ? "" : name.trim();
        if (n.isEmpty() || n.equals(".") || n.equals("..") || n.length() > 200
                || n.indexOf('/') >= 0 || n.indexOf('\\') >= 0 || n.indexOf('\0') >= 0
                || n.indexOf(':') >= 0 || n.indexOf('*') >= 0 || n.indexOf('?') >= 0
                || n.indexOf('"') >= 0 || n.indexOf('<') >= 0 || n.indexOf('>') >= 0 || n.indexOf('|') >= 0) {
            throw new IOException("invalid_name");
        }
        return n;
    }

    static boolean inside(File root, File target) {
        try {
            String r = root.getCanonicalPath();
            String t = target.getCanonicalPath();
            return t.equals(r) || t.startsWith(r + File.separator);
        } catch (Throwable e) { return false; }
    }

    static String relFrom(File base, File child) {
        try {
            String b = base.getCanonicalPath();
            String c = child.getCanonicalPath();
            if (c.equals(b)) return "";
            if (c.startsWith(b + File.separator)) return c.substring(b.length() + 1).replace(File.separatorChar, '/');
        } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "relFrom canonical path failed", ignored); }
        return child.getName();
    }

    File baseFor(String kind) throws IOException {
        File base = layout.folderFor(kind);
        if (base == null) base = layout.rootDir;
        if (!base.exists() && !base.mkdirs()) throw new IOException("mkdir_failed");
        return base.getCanonicalFile();
    }

    File resolveEntry(String kind, String rel, boolean allowBase) throws IOException {
        File base = baseFor(kind);
        String safe = sanitizeRel(rel);
        File target = safe.isEmpty() ? base : new File(base, safe).getCanonicalFile();
        if (!inside(base, target) || (!allowBase && target.equals(base))) throw new IOException("path_outside");
        return target;
    }

    JSONObject browseFolderJson(String kind, String rel) {
        JSONObject out = new JSONObject();
        try {
            File base = baseFor(kind);
            File dir = resolveEntry(kind, rel, true);
            if (!dir.exists() || !dir.isDirectory()) throw new IOException("dir_not_found");
            String safeRel = relFrom(base, dir);
            JSONArray crumbs = new JSONArray();
            JSONObject rootCrumb = new JSONObject();
            rootCrumb.put("name", layout.rootDir.getName());
            rootCrumb.put("rel", "");
            crumbs.put(rootCrumb);
            if (!safeRel.isEmpty()) {
                String acc = "";
                for (String part : safeRel.split("/")) {
                    acc = acc.isEmpty() ? part : acc + "/" + part;
                    JSONObject c = new JSONObject();
                    c.put("name", part);
                    c.put("rel", acc);
                    crumbs.put(c);
                }
            }
            File[] raw = dir.listFiles();
            List<File> list = new ArrayList<File>();
            if (raw != null) list.addAll(Arrays.asList(raw));
            Collections.sort(list, new Comparator<File>() {
                public int compare(File a, File b) {
                    if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                    return a.getName().toLowerCase(Locale.US).compareTo(b.getName().toLowerCase(Locale.US));
                }
            });
            JSONArray files = new JSONArray();
            long totalBytes = 0;
            int count = 0;
            File rootCanon = layout.rootDir.getCanonicalFile();
            for (File f : list) {
                if (f.getName().startsWith(".manifest")) continue;
                count++;
                if (files.length() >= MAX_LIST) continue;
                JSONObject item = new JSONObject();
                item.put("name", f.getName());
                item.put("dir", f.isDirectory());
                long size = f.isDirectory() ? dirSize(f, 0) : f.length();
                totalBytes += size;
                item.put("size", size);
                item.put("mtime", f.lastModified());
                item.put("rel", relFrom(base, f));
                item.put("path", f.getAbsolutePath());
                if (!f.isDirectory() && inside(rootCanon, f)) {
                    String repoRel = relFrom(rootCanon, f);
                    if (repoRel.startsWith("images/") || repoRel.startsWith("videos/")
                            || repoRel.startsWith("music/") || repoRel.startsWith("pdfbooks/")) {
                        item.put("url", host.mediaUrl(repoRel));
                        item.put("kind", repoRel.startsWith("images/") ? "image" : (repoRel.startsWith("videos/") ? "video" : "file"));
                    }
                }
                files.put(item);
            }
            out.put("ok", true);
            out.put("key", kind);
            out.put("rel", safeRel);
            out.put("path", dir.getAbsolutePath());
            out.put("parentRel", safeRel.isEmpty() ? "" : (safeRel.contains("/") ? safeRel.substring(0, safeRel.lastIndexOf('/')) : ""));
            out.put("breadcrumbs", crumbs);
            out.put("files", files);
            out.put("count", count);
            out.put("totalBytes", totalBytes);
            out.put("truncated", count > MAX_LIST);
            out.put("rootDir", layout.rootDir.getAbsolutePath());
        } catch (Throwable e) {
            try { out.put("ok", false); out.put("error", e.getMessage() == null ? "browse_failed" : e.getMessage()); out.put("files", new JSONArray()); } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "browse error json failed", ignored); }
        }
        return out;
    }

    static long dirSize(File dir, int depth) {
        if (dir == null || depth > 8) return 0;
        long total = 0;
        File[] ls = dir.listFiles();
        if (ls == null) return 0;
        int seen = 0;
        for (File f : ls) {
            if (seen++ > 4000) break;
            if (f.isDirectory()) total += dirSize(f, depth + 1); else total += f.length();
        }
        return total;
    }

    JSONObject renameEntry(String kind, String rel, String newName) {
        JSONObject out = new JSONObject();
        try {
            File src = resolveEntry(kind, rel, false);
            if (!src.exists()) throw new IOException("not_found");
            String safe = safeName(newName);
            if (safe.equals(src.getName())) { out.put("ok", true); out.put("rel", relFrom(baseFor(kind), src)); return out; }
            File dest = new File(src.getParentFile(), safe);
            if (dest.exists()) throw new IOException("name_exists");
            if (!src.renameTo(dest)) throw new IOException("rename_failed");
            out.put("ok", true);
            out.put("kind", kind);
            out.put("rel", relFrom(baseFor(kind), dest));
            File rootCanon = layout.rootDir.getCanonicalFile();
            if (!dest.isDirectory() && inside(rootCanon, dest)) out.put("url", host.mediaUrl(relFrom(rootCanon, dest)));
        } catch (Throwable e) {
            try { out.put("ok", false); out.put("error", e.getMessage() == null ? "rename_failed" : e.getMessage()); } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "rename error json failed", ignored); }
        }
        return out;
    }

    JSONObject moveEntry(String kind, String rel, String destRel) {
        JSONObject out = new JSONObject();
        try {
            File base = baseFor(kind);
            File src = resolveEntry(kind, rel, false);
            if (!src.exists()) throw new IOException("not_found");
            File destDir = resolveEntry(kind, destRel, true);
            if (destDir.exists() && !destDir.isDirectory()) throw new IOException("target_not_dir");
            if (!destDir.exists() && !destDir.mkdirs()) throw new IOException("mkdir_failed");
            if (src.isDirectory() && inside(src, destDir)) throw new IOException("move_into_self");
            File dest = new File(destDir, src.getName());
            if (dest.exists()) throw new IOException("target_exists");
            if (!src.renameTo(dest)) throw new IOException("move_failed");
            out.put("ok", true);
            out.put("kind", kind);
            out.put("rel", relFrom(base, dest));
            File rootCanon = layout.rootDir.getCanonicalFile();
            if (!dest.isDirectory() && inside(rootCanon, dest)) out.put("url", host.mediaUrl(relFrom(rootCanon, dest)));
        } catch (Throwable e) {
            try { out.put("ok", false); out.put("error", e.getMessage() == null ? "move_failed" : e.getMessage()); } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "move error json failed", ignored); }
        }
        return out;
    }

    JSONObject deleteEntry(String kind, String rel) {
        JSONObject out = new JSONObject();
        try {
            File src = resolveEntry(kind, rel, false);
            if (!src.exists()) throw new IOException("not_found");
            File trashBase = new File(layout.trashDir, kind == null || kind.trim().isEmpty() ? "root" : kind.trim());
            if (!trashBase.exists() && !trashBase.mkdirs()) throw new IOException("trash_mkdir_failed");
            String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
            File dest = new File(trashBase, stamp + "_" + src.getName());
            int n = 1;
            while (dest.exists()) dest = new File(trashBase, stamp + "_" + (n++) + "_" + src.getName());
            if (!src.renameTo(dest)) throw new IOException("trash_failed");
            out.put("ok", true);
            out.put("trashPath", dest.getAbsolutePath());
            out.put("trashRel", relFrom(layout.rootDir, dest));
        } catch (Throwable e) {
            try { out.put("ok", false); out.put("error", e.getMessage() == null ? "delete_failed" : e.getMessage()); } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "delete error json failed", ignored); }
        }
        return out;
    }

    JSONObject exportFolderZip(String kind) {
        JSONObject out = new JSONObject();
        File tmp = null;
        try {
            File source = baseFor(kind);
            String k = (kind == null || kind.trim().isEmpty()) ? "root" : kind.trim().toLowerCase(Locale.US);
            String name = "menu-app-" + k.replaceAll("[^a-z0-9_-]", "_") + "-" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".zip";
            tmp = new File(host.getCacheDir(), "export-" + System.nanoTime() + ".zip");
            int[] stats = new int[]{0};
            ZipOutputStream zos = new ZipOutputStream(new FileOutputStream(tmp));
            try { zipDir(source, source, zos, stats, 0); } finally { zos.close(); }
            File saved = new File(layout.exportsDir, name);
            copyFile(tmp, saved);
            String publicLoc = saveZipToDownloads(tmp, name);
            out.put("ok", true);
            out.put("name", name);
            out.put("path", saved.getAbsolutePath());
            out.put("downloads", publicLoc == null ? "" : publicLoc);
            out.put("size", saved.length());
            out.put("files", stats[0]);
            out.put("trashRecorded", true);
        } catch (Throwable e) {
            try { out.put("ok", false); out.put("error", e.getMessage() == null ? "export_failed" : e.getMessage()); } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "export error json failed", ignored); }
        } finally {
            if (tmp != null) { try { tmp.delete(); } catch (Throwable ignored) { Log.w("MenuStorageBrowser", "temp export cleanup failed", ignored); } }
        }
        return out;
    }

    static void zipDir(File base, File dir, ZipOutputStream zos, int[] stats, int depth) throws IOException {
        if (depth > 10) return;
        File[] ls = dir.listFiles();
        if (ls == null) return;
        Arrays.sort(ls, new Comparator<File>() { public int compare(File a, File b) { return a.getName().compareToIgnoreCase(b.getName()); } });
        byte[] buf = new byte[128 * 1024];
        for (File f : ls) {
            String name = f.getName();
            if (name.endsWith(".tmp") || name.endsWith(".part") || name.equals(".manifest.json.tmp")) continue;
            if (f.isDirectory()) {
                if (name.equals(".thumbs") && f.getParentFile() != null && "images".equals(f.getParentFile().getName())) {
                    /* keep folder structure while exporting */
                }
                zipDir(base, f, zos, stats, depth + 1);
            } else {
                String rel = relFrom(base, f);
                zos.putNextEntry(new ZipEntry(rel));
                InputStream in = new BufferedInputStream(new FileInputStream(f));
                try { int n; while ((n = in.read(buf)) > 0) zos.write(buf, 0, n); } finally { in.close(); }
                zos.closeEntry();
                stats[0]++;
            }
        }
    }

    static void copyFile(File src, File dest) throws IOException {
        File parent = dest.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        InputStream in = new BufferedInputStream(new FileInputStream(src));
        OutputStream os = new FileOutputStream(dest);
        try { byte[] buf = new byte[256 * 1024]; int n; while ((n = in.read(buf)) > 0) os.write(buf, 0, n); os.flush(); } finally {
            try { in.close(); } catch (Throwable ignored) { }
            try { os.close(); } catch (Throwable ignored) { }
        }
    }

    String saveZipToDownloads(File src, String fileName) throws IOException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
            cv.put(MediaStore.MediaColumns.MIME_TYPE, "application/zip");
            cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MenuApp");
            cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = host.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new IOException("downloads_create_failed");
            OutputStream os = host.getContentResolver().openOutputStream(uri);
            if (os == null) throw new IOException("downloads_write_failed");
            InputStream in = new BufferedInputStream(new FileInputStream(src));
            try { byte[] buf = new byte[256 * 1024]; int n; while ((n = in.read(buf)) > 0) os.write(buf, 0, n); os.flush(); } finally {
                try { in.close(); } catch (Throwable ignored) { }
                try { os.close(); } catch (Throwable ignored) { }
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            host.getContentResolver().update(uri, done, null, null);
            return "下载/MenuApp/" + fileName;
        }
        File dir = host.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = new File(host.getFilesDir(), "downloads");
        File outDir = new File(dir, "MenuApp");
        if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("downloads_mkdir_failed");
        File out = new File(outDir, fileName);
        copyFile(src, out);
        return out.getAbsolutePath();
    }
}
