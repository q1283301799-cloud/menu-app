package com.dsh.menu;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import java.io.File;
import java.io.FileOutputStream;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Locale;

/** v3.154 缩略图生成与 LRU 容量淘汰（从 LocalServer 拆出）。 */
final class ThumbCache {
    private ThumbCache() {}

    static File ensureThumb(File mediaDir, File src, String name) {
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
}
