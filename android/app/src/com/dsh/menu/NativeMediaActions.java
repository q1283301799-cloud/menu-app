package com.dsh.menu;

import android.app.ActivityManager;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Debug;
import android.os.Environment;
import android.os.Process;
import android.os.StatFs;
import android.provider.DocumentsContract;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.URLDecoder;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** v3.155 拆自 MainActivity：图片/备忘文件辅助、内存与缓存统计、清理。 */
final class NativeMediaActions {
    private final MainActivity host;

    NativeMediaActions(MainActivity host) { this.host = host; }

    String imageExtension(String name, String mime) {
        if (name != null) {
            String lower = name.toLowerCase(Locale.US);
            for (String ext : new String[]{".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp"}) {
                if (lower.endsWith(ext)) return ext.equals(".jpeg") ? ".jpg" : ext;
            }
        }
        if (mime != null) {
            if (mime.contains("png")) return ".png";
            if (mime.contains("webp")) return ".webp";
            if (mime.contains("gif")) return ".gif";
            if (mime.contains("bmp")) return ".bmp";
        }
        return ".jpg";
    }

    String extensionOf(String name) {
        if (name == null) return ".jpg";
        int dot = name.lastIndexOf('.');
        return dot >= 0 ? name.substring(dot).toLowerCase(Locale.US) : ".jpg";
    }

    String sanitizeFolder(String folder) {
        String safe = folder == null ? "" : folder.trim()
                .replaceAll("[\\\\/:*?\"<>|]", "_")
                .replace("..", "_");
        if (safe.length() > 60) safe = safe.substring(0, 60);
        return safe;
    }

    File resolveImage(String url) throws IOException {
        if (url == null || host.mediaDir == null || host.imagesDir == null) return null;
        int idx = url.indexOf("/media/");
        if (idx < 0) return null;
        String rel = URLDecoder.decode(url.substring(idx + "/media/".length()), "UTF-8");
        if (!rel.startsWith("images/")) return null;
        File file = new File(host.mediaDir, rel).getCanonicalFile();
        String root = host.imagesDir.getCanonicalPath();
        if (!file.getPath().equals(root) && !file.getPath().startsWith(root + File.separator)) return null;
        return file;
    }

    String relativeToMedia(File file) throws IOException {
        String root = host.mediaDir.getCanonicalPath();
        String path = file.getCanonicalPath();
        if (!path.startsWith(root + File.separator)) return "";
        return path.substring(root.length() + 1).replace(File.separatorChar, '/');
    }

    String imageResult(boolean ok, String url, String name, String path, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", ok);
            o.put("url", url == null ? "" : url);
            o.put("name", name == null ? "" : name);
            o.put("path", path == null ? "" : path);
            o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"json\"}";
        }
    }

    String saveMemoInternal(String name, String content) {
        try {
            String safe = sanitizeMemoName(name);
            byte[] bytes = (content == null ? "" : content).getBytes("UTF-8");
            String folderUri = host.prefs.getString("folder_memo", "");
            if (!folderUri.isEmpty()) {
                Uri savedUri = host.writeToTree(Uri.parse(folderUri), safe, bytes);
                String location = host.prefs.getString("folder_name_memo", host.getString(R.string.native_selected_folder));
                return memoResult(true, safe, location + "/" + safe, location, savedUri.toString(), "");
            }
            File out = new File(host.memoDir, safe);
            FileOutputStream fos = new FileOutputStream(out);
            fos.write(bytes);
            fos.close();
            return memoResult(true, safe, out.getAbsolutePath(), host.getString(R.string.native_app_memo_dir), "", "");
        } catch (Exception e) {
            return memoResult(false, "", "", "", "", e.getMessage());
        }
    }

    String sanitizeMemoName(String name) {
        String safe = host.sanitizeFileName(name, ".txt");
        String lower = safe.toLowerCase(Locale.US);
        if (!lower.endsWith(".txt") && !lower.endsWith(".md")) safe += ".txt";
        return safe;
    }

    String memoResult(boolean ok, String name, String path, String location, String uri, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", ok);
            o.put("name", name == null ? "" : name);
            o.put("path", path == null ? "" : path);
            o.put("location", location == null ? "" : location);
            o.put("uri", uri == null ? "" : uri);
            o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"json\"}";
        }
    }

    String deleteMemoInternal(String uri, String path, String name) {
        try {
            String safeName = name == null ? "" : name;
            if (safeName.isEmpty() && path != null && path.contains("/")) {
                safeName = path.substring(path.lastIndexOf('/') + 1);
            }
            if (uri != null && uri.startsWith("content://")) {
                try {
                    if (DocumentsContract.deleteDocument(host.getContentResolver(), Uri.parse(uri))) {
                        return memoDeleteResult(true, true, "");
                    }
                } catch (Exception ignored) { /* ignore */ }
            }
            if (path != null && path.startsWith("/")) {
                File file = new File(path).getCanonicalFile();
                String root = host.memoDir.getCanonicalPath();
                if (!file.getPath().equals(root) && !file.getPath().startsWith(root + File.separator)) {
                    return memoDeleteResult(false, false, host.getString(R.string.native_invalid_file_path));
                }
                if (!file.exists()) return memoDeleteResult(true, false, "");
                return memoDeleteResult(file.delete(), true, file.exists() ? host.getString(R.string.native_delete_file_failed) : "");
            }
            String folderUri = host.prefs.getString("folder_memo", "");
            if (!folderUri.isEmpty() && !safeName.isEmpty()) {
                if (deleteChildByName(Uri.parse(folderUri), safeName)) {
                    return memoDeleteResult(true, true, "");
                }
            }
            return memoDeleteResult(true, false, "");
        } catch (Exception e) {
            return memoDeleteResult(false, false, e.getMessage());
        }
    }

    boolean deleteChildByName(Uri tree, String name) {
        Cursor c = null;
        try {
            String docId = DocumentsContract.getTreeDocumentId(tree);
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
            c = host.getContentResolver().query(children,
                    new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                            DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                    null, null, null);
            if (c != null) {
                while (c.moveToNext()) {
                    if (name.equals(c.getString(1))) {
                        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                        return DocumentsContract.deleteDocument(host.getContentResolver(), doc);
                    }
                }
            }
        } catch (Exception ignored) { /* ignore */ } finally {
            if (c != null) c.close();
        }
        return false;
    }

    String memoDeleteResult(boolean ok, boolean deleted, String error) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", ok);
            o.put("deleted", deleted);
            o.put("error", error == null ? "" : error);
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"deleted\":false,\"error\":\"json\"}";
        }
    }

    String memoryInfoJson() {
        try {
            ActivityManager am = (ActivityManager) host.getSystemService(Context.ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            if (am != null) am.getMemoryInfo(mi);
            int pssKb = 0;
            if (am != null) {
                Debug.MemoryInfo[] mems = am.getProcessMemoryInfo(new int[]{Process.myPid()});
                if (mems != null && mems.length > 0) pssKb = mems[0].getTotalPss();
            }
            long cache = dirSize(host.getCacheDir()) + dirSize(host.getExternalCacheDir());
            StatFs stat = new StatFs(Environment.getDataDirectory().getPath());
            Runtime rt = Runtime.getRuntime();
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("total", mi.totalMem);
            o.put("avail", mi.availMem);
            o.put("used", Math.max(0, mi.totalMem - mi.availMem));
            o.put("threshold", mi.threshold);
            o.put("low", mi.lowMemory);
            o.put("pss", pssKb * 1024L);
            o.put("heapUsed", rt.totalMemory() - rt.freeMemory());
            o.put("heapMax", rt.maxMemory());
            o.put("cache", cache);
            o.put("storageTotal", stat.getTotalBytes());
            o.put("storageFree", stat.getAvailableBytes());
            return o.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"" + e.getMessage() + "\"}";
        }
    }

    String listMediaFiles() {
        try {
            JSONArray files = new JSONArray();
            collectMediaFiles(host.imagesDir, "images", "image", files);
            collectMediaFiles(host.mediaDir == null ? null : new File(host.mediaDir, "videos"), "videos", "video", files);
            if (host.mediaDir != null) {
                File[] root = host.mediaDir.listFiles();
                if (root != null) {
                    for (File f : root) {
                        if (!f.isFile()) continue;
                        String n = f.getName().toLowerCase(Locale.US);
                        if (n.matches(".*\\.(mp4|webm|mov|m4v|mkv)$")) addMediaFile(f, "v_" + f.getName(), "video", files);
                    }
                }
            }
            NativeCustomMedia.appendTo(host, files);
            JSONObject out = new JSONObject();
            out.put("ok", true);
            out.put("files", files);
            return out.toString();
        } catch (Throwable e) {
            return "{\"ok\":false,\"files\":[],\"error\":\"list_failed\"}";
        }
    }

    private void collectMediaFiles(File dir, String relPrefix, String type, JSONArray out) {
        if (dir == null || !dir.exists() || !dir.isDirectory()) return;
        File[] list = dir.listFiles();
        if (list == null) return;
        for (File f : list) {
            if (f.isDirectory()) {
                collectMediaFiles(f, relPrefix + "/" + f.getName(), type, out);
            } else if (f.isFile()) {
                addMediaFile(f, relPrefix + "/" + f.getName(), type, out);
            }
        }
    }

    private void addMediaFile(File f, String rel, String type, JSONArray out) {
        try {
            JSONObject o = new JSONObject();
            o.put("name", f.getName());
            o.put("url", host.mediaUrl(rel));
            o.put("type", type);
            o.put("size", f.length());
            o.put("mtime", f.lastModified());
            out.put(o);
        } catch (Throwable ignored) { /* ignore */ }
    }

    long dirSize(File dir) {
        if (dir == null || !dir.exists()) return 0;
        if (dir.isFile()) return dir.length();
        long size = 0;
        File[] files = dir.listFiles();
        if (files != null) {
            for (File f : files) {
                if (f.isDirectory()) size += dirSize(f);
                else size += f.length();
            }
        }
        return size;
    }

    void deleteContents(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] files = dir.listFiles();
        if (files == null) return;
        for (File f : files) {
            if (f.isDirectory()) {
                deleteContents(f);
                f.delete();
            } else {
                f.delete();
            }
        }
    }

    void clearCacheInternal() {
        final String before = memoryInfoJson();
        host.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    host.web.clearCache(true);
                    host.web.clearHistory();
                    host.web.clearFormData();
                } catch (Exception ignored) { /* ignore */ }
            }
        });
        new Thread(new Runnable() {
            public void run() {
                deleteContents(host.getCacheDir());
                deleteContents(host.getExternalCacheDir());
                Runtime.getRuntime().gc();
                System.gc();
                final String after = memoryInfoJson();
                host.runOnUiThread(new Runnable() {
                    public void run() {
                        host.notifyJs("onNativeCacheCleared", before, after);
                    }
                });
            }
        }).start();
    }
}
