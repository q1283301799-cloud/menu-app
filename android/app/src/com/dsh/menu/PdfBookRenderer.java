package com.dsh.menu;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.os.StatFs;
import android.provider.OpenableColumns;
import android.util.Log;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.UUID;

/**
 * v3.145 从 MainActivity 拆出的 PDF 导入渲染器（保持 500MB/1000 页/1600x3200/82% JPEG 限制不变）。
 * 页面渲染失败时写入占位图并继续；取消或失败时清理本次输出目录。
 */
public final class PdfBookRenderer {
    public interface Callback {
        boolean isCancelled();
        void onProgress(int done, int total);
        void onComplete(String json);
        void onCancel();
        void onError(String message);
    }

    private PdfBookRenderer() { }

    public static void render(Context ctx, Uri uri, File mediaDir, Callback cb) {
        ParcelFileDescriptor pfd = null;
        PdfRenderer renderer = null;
        File outDir = null;
        try {
            String display = queryDisplayName(ctx, uri);
            long sourceSize = -1;
            Cursor c = null;
            try {
                c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.SIZE}, null, null, null);
                if (c != null && c.moveToFirst()) {
                    int idx = c.getColumnIndex(OpenableColumns.SIZE);
                    if (idx >= 0 && !c.isNull(idx)) sourceSize = c.getLong(idx);
                }
            } finally {
                if (c != null) c.close();
            }
            if (sourceSize > 500L * 1024 * 1024) throw new IOException("PDF 超过 500MB");
            pfd = ctx.getContentResolver().openFileDescriptor(uri, "r");
            if (pfd == null) throw new IOException("无法读取 PDF");
            renderer = new PdfRenderer(pfd);
            int total = Math.min(renderer.getPageCount(), 1000);
            if (total <= 0) throw new IOException("PDF 没有页面");
            String id = UUID.randomUUID().toString().replace("-", "").substring(0, 16);
            outDir = new File(mediaDir, "pdfbooks/" + id);
            if (!outDir.exists() && !outDir.mkdirs()) throw new IOException("无法创建 PDF 目录");
            long rendered = 0;
            int failedPages = 0;
            for (int i = 0; i < total; i++) {
                if (cb.isCancelled()) break;
                boolean pageWritten = false;
                try {
                    PdfRenderer.Page page = renderer.openPage(i);
                    try {
                        int pw = Math.max(1, page.getWidth());
                        int ph = Math.max(1, page.getHeight());
                        double scale = Math.min(1.0, 1600.0 / pw);
                        if (ph * scale > 3200) scale = 3200.0 / ph;
                        int bw = Math.max(1, (int) Math.round(pw * scale));
                        int bh = Math.max(1, (int) Math.round(ph * scale));
                        Bitmap bitmap = Bitmap.createBitmap(bw, bh, Bitmap.Config.ARGB_8888);
                        try {
                            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                            File pageFile = new File(outDir, String.format(Locale.US, "page_%04d.jpg", i + 1));
                            FileOutputStream fos = new FileOutputStream(pageFile);
                            try { bitmap.compress(Bitmap.CompressFormat.JPEG, 82, fos); }
                            finally { fos.close(); }
                            rendered += pageFile.length();
                            pageWritten = true;
                        } finally {
                            bitmap.recycle();
                        }
                    } finally {
                        page.close();
                    }
                } catch (Throwable pageError) {
                    failedPages++;
                    try {
                        File pageFile = new File(outDir, String.format(Locale.US, "page_%04d.jpg", i + 1));
                        writePlaceholder(pageFile, i + 1);
                        rendered += pageFile.length();
                        pageWritten = true;
                    } catch (Throwable ignored) { /* 占位图失败不阻断后续页 */ }
                }
                cb.onProgress(i + 1, total);
                if (!pageWritten) {
                    try { Log.w("MenuApp", "PDF page render failed: " + (i + 1)); } catch (Throwable ignored) { /* ignore */ }
                }
                if ((i + 1) % 10 == 0) {
                    long freeNow = new StatFs(mediaDir.getAbsolutePath()).getAvailableBytes();
                    if (freeNow < 100L * 1024 * 1024) throw new IOException("存储空间不足，PDF 渲染已停止");
                }
            }
            if (cb.isCancelled()) {
                deleteRecursive(outDir);
                cb.onCancel();
                return;
            }
            JSONObject result = new JSONObject();
            result.put("id", id);
            result.put("name", display == null || display.isEmpty() ? "PDF 书籍" : display);
            result.put("pages", total);
            result.put("size", rendered);
            result.put("failed", failedPages);
            result.put("format", "pdf");
            cb.onComplete(result.toString());
        } catch (final Throwable e) {
            if (outDir != null) deleteRecursive(outDir);
            cb.onError(e.getMessage() == null ? "未知错误" : e.getMessage());
        } finally {
            try { if (renderer != null) renderer.close(); } catch (Throwable ignored) { /* ignore */ }
            try { if (pfd != null) pfd.close(); } catch (Throwable ignored) { /* ignore */ }
        }
    }

    private static String queryDisplayName(Context ctx, Uri uri) {
        Cursor c = null;
        try {
            c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) return c.getString(idx);
            }
        } catch (Throwable ignored) { /* fallback below */ }
        finally { if (c != null) c.close(); }
        String last = uri == null ? null : uri.getLastPathSegment();
        return last == null ? "PDF 书籍" : last;
    }

    private static void writePlaceholder(File file, int pageNumber) throws IOException {
        Bitmap bitmap = Bitmap.createBitmap(1000, 1400, Bitmap.Config.ARGB_8888);
        try {
            Canvas canvas = new Canvas(bitmap);
            canvas.drawColor(Color.WHITE);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setColor(Color.rgb(150, 150, 150));
            paint.setTextSize(44);
            paint.setTextAlign(Paint.Align.CENTER);
            canvas.drawText("第 " + pageNumber + " 页渲染失败", 500, 680, paint);
            paint.setTextSize(30);
            canvas.drawText("可尝试重新导入 PDF", 500, 740, paint);
            FileOutputStream fos = new FileOutputStream(file);
            try { bitmap.compress(Bitmap.CompressFormat.JPEG, 82, fos); }
            finally { fos.close(); }
        } finally {
            bitmap.recycle();
        }
    }

    private static void deleteRecursive(File file) {
        try {
            if (file == null || !file.exists()) return;
            File[] children = file.listFiles();
            if (children != null) for (File child : children) deleteRecursive(child);
            file.delete();
        } catch (Throwable ignored) { /* ignore */ }
    }
}