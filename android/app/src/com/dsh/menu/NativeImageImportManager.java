package com.dsh.menu;

import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Log;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** v3.166 从 MainActivity 拆出的选图 / 成果墙导入与压缩逻辑（行为等价、错误日志保持）。 */
final class NativeImageImportManager {
    private final MainActivity act;

    NativeImageImportManager(MainActivity act) {
        this.act = act;
    }

    /** v3.138 Android 13+ 优先系统 Photo Picker（无需存储权限），旧系统回退 SAF/GET_CONTENT。 */
    boolean launchImagePicker(int requestCode, String chooserTitle) {
        if (Build.VERSION.SDK_INT >= 33) {
            try {
                Intent pick = new Intent(MediaStore.ACTION_PICK_IMAGES);
                pick.setType("image/*");
                pick.putExtra("android.provider.extra.PICK_IMAGES_MAX", 20);
                pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                act.startActivityForResult(pick, requestCode);
                return true;
            } catch (Exception e) {
                Log.w("MenuApp", "系统 Photo Picker 不可用，回退文档选择器", e);
            }
        }
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            act.startActivityForResult(intent, requestCode);
            return true;
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
                fallback.addCategory(Intent.CATEGORY_OPENABLE);
                fallback.setType("image/*");
                fallback.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                act.startActivityForResult(Intent.createChooser(fallback, chooserTitle), requestCode);
                return true;
            } catch (Exception e2) {
                Log.e("MenuApp", "图片选择器不可用", e2);
                return false;
            }
        }
    }

    void pickImageInternal(int requestCode) {
        // v3.138: API 33+ 优先系统 Photo Picker；任何失败都明确回传，避免前端停在“选择图片中…”。
        if (launchImagePicker(requestCode, act.getString(R.string.native_choose_image))) return;
        act.toast(act.getString(R.string.native_image_picker_unavailable));
        act.notifyJs("onNativeImagePickDone", "0", "1", act.getString(R.string.native_no_gallery_or_file_manager));
    }

    void importPickedImages(Intent data) {
        final List<Uri> uris = collectUris(data);
        if (uris.isEmpty()) {
            act.notifyJs("onNativeImagePickDone", "0", "0", "empty");
            return;
        }
        new Thread(new Runnable() {
            public void run() {
                int okCount = 0, failCount = 0;
                String lastError = "";
                File imagesDir = act.imagesDir;
                try {
                    if (imagesDir != null && !imagesDir.exists()) imagesDir.mkdirs();
                } catch (Exception ignored) { /* ignore */ }
                for (Uri uri : uris) {
                    InputStream in = null;
                    FileOutputStream out = null;
                    File part = null;
                    try {
                        if (imagesDir == null) throw new IOException("应用图片目录不可用");
                        String display = act.queryDisplayName(uri);
                        String mime = act.getContentResolver().getType(uri);
                        String ext = act.mediaActions().imageExtension(display, mime);
                        String stored = "img_" + System.currentTimeMillis() + "_" +
                                UUID.randomUUID().toString().substring(0, 6) + ext;
                        File file = new File(imagesDir, stored);
                        // v3.131: 先写 .part 临时文件再原子改名，复制中断不会留下半张损坏图片
                        part = new File(imagesDir, stored + ".part");
                        in = act.getContentResolver().openInputStream(uri);
                        if (in == null) throw new IOException("无法读取所选图片");
                        out = new FileOutputStream(part);
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        long total = 0;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            total += n;
                        }
                        out.flush();
                        out.close();
                        out = null;
                        in.close();
                        in = null;
                        if (!part.renameTo(file)) throw new IOException("图片写入存储失败");
                        part = null;
                        okCount++;
                        final String vName = display == null || display.isEmpty() ? stored : display;
                        final String vUrl = act.mediaUrl("images/" + stored);
                        final String vSize = String.valueOf(total);
                        act.runOnUiThread(new Runnable() {
                            public void run() {
                                act.notifyJs("onNativeImagePicked", vName, vUrl, vSize);
                            }
                        });
                    } catch (Throwable e) {
                        failCount++;
                        String em = e.getMessage();
                        lastError = (em == null || em.trim().isEmpty()) ? act.getString(R.string.native_image_save_failed) : em;
                    } finally {
                        try { if (out != null) out.close(); } catch (Exception ignored) { /* ignore */ }
                        try { if (in != null) in.close(); } catch (Exception ignored) { /* ignore */ }
                        if (part != null) { try { if (part.exists()) part.delete(); } catch (Exception ignored) { /* ignore */ } }
                    }
                }
                act.notifyJsOnUi("onNativeImagePickDone", String.valueOf(okCount), String.valueOf(failCount),
                        failCount > 0 ? lastError : "");
            }
        }, "import-images").start();
    }

    /* v3.132: 菜品成果墙专用原生选图/导入链路（独立请求码、独立回调、压缩+原子写入） */

    void pickWallImagesInternal(int requestCode) {
        // v3.138: 成果墙同样走系统 Photo Picker（API 33+），旧系统回退 SAF/GET_CONTENT。
        if (launchImagePicker(requestCode, act.getString(R.string.native_pick_dish_photo))) return;
        act.toast(act.getString(R.string.native_image_picker_unavailable));
        act.notifyJs("onNativeWallImagePickDone", "error", "0", "1", act.getString(R.string.native_no_gallery_or_file_manager));
    }

    void importWallImages(Intent data) {
        final List<Uri> uris = collectUris(data);
        if (uris.isEmpty()) {
            act.notifyJs("onNativeWallImagePickDone", "empty", "0", "0", act.getString(R.string.native_no_image_returned));
            return;
        }
        new Thread(new Runnable() {
            public void run() {
                int okCount = 0, failCount = 0;
                String lastError = "";
                File imagesDir = act.imagesDir;
                try {
                    if (imagesDir != null && !imagesDir.exists()) imagesDir.mkdirs();
                } catch (Exception ignored) { /* ignore */ }
                for (Uri uri : uris) {
                    try {
                        if (imagesDir == null || (!imagesDir.exists() && !imagesDir.mkdirs()))
                            throw new IOException("应用图片目录不可用");
                        String display = act.queryDisplayName(uri);
                        String[] saved = importSingleWallImage(uri, display);
                        okCount++;
                        final String vName = display == null || display.isEmpty() ? saved[0] : display;
                        final String vUrl = act.mediaUrl("images/" + saved[0]);
                        final String vSize = saved[1];
                        act.runOnUiThread(new Runnable() {
                            public void run() {
                                act.notifyJs("onNativeWallImagePicked", vName, vUrl, vSize);
                            }
                        });
                    } catch (Throwable e) {
                        failCount++;
                        String em = e.getMessage();
                        lastError = (em == null || em.trim().isEmpty()) ? act.getString(R.string.native_image_save_failed) : em;
                        Log.e("MenuApp", "成果墙图片导入失败 uri=" + uri, e);
                    }
                }
                act.notifyJsOnUi("onNativeWallImagePickDone", "done", String.valueOf(okCount),
                        String.valueOf(failCount), failCount > 0 ? lastError : "");
            }
        }, "import-wall-images").start();
    }

    private List<Uri> collectUris(Intent data) {
        final List<Uri> uris = new ArrayList<>();
        if (data == null) return uris;
        if (data.getClipData() != null) {
            ClipData clip = data.getClipData();
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri uri = clip.getItemAt(i).getUri();
                if (uri != null) uris.add(uri);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        return uris;
    }

    /**
     * 导入单张成果墙图片：优先缩放/压缩为最长边 ≤1200 的 JPEG（质量 82），
     * 解码或压缩失败则回退原图原子复制；两种路径都先写 .part 再 renameTo，避免半截文件。
     * @return [保存后的文件名, 字节数]
     */
    private String[] importSingleWallImage(Uri uri, String display) throws IOException {
        String mime = act.getContentResolver().getType(uri);
        String ext = act.mediaActions().imageExtension(display, mime);
        String base = "wall_" + System.currentTimeMillis() + "_" +
                UUID.randomUUID().toString().substring(0, 6);
        try {
            String stored = saveCompressedWallImage(uri, base);
            File f = new File(act.imagesDir, stored);
            if (!f.exists() || f.length() <= 0) throw new IOException("图片文件未写入");
            Log.i("MenuApp", "成果墙图片已压缩保存: " + stored + " (" + f.length() + " bytes)");
            return new String[]{stored, String.valueOf(f.length())};
        } catch (Throwable e) {
            Log.w("MenuApp", "成果墙图片压缩失败，回退原图保存: " +
                    (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
        }

        act.subDir(act.imagesDir, "wall");
        String storedRaw = "wall/" + base + "_raw" + ext;
        File dest = new File(act.imagesDir, storedRaw);
        File part = new File(act.imagesDir, storedRaw + ".part");
        InputStream in = null;
        FileOutputStream out = null;
        try {
            in = act.getContentResolver().openInputStream(uri);
            if (in == null) throw new IOException("无法读取所选图片");
            out = new FileOutputStream(part);
            byte[] buf = new byte[64 * 1024];
            int n;
            long total = 0;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                total += n;
            }
            out.flush();
            out.close();
            out = null;
            in.close();
            in = null;
            if (total <= 0) throw new IOException("所选图片为空文件");
            if (!part.renameTo(dest)) throw new IOException("图片写入存储失败");
            part = null;
            Log.i("MenuApp", "成果墙图片按原图保存: " + storedRaw + " (" + total + " bytes)");
            return new String[]{storedRaw, String.valueOf(total)};
        } catch (Throwable e) {
            if (e instanceof IOException) throw (IOException) e;
            throw new IOException(e.getMessage() == null ? "图片读取失败" : e.getMessage());
        } finally {
            try { if (out != null) out.close(); } catch (Exception ignored) { /* ignore */ }
            try { if (in != null) in.close(); } catch (Exception ignored) { /* ignore */ }
            if (part != null) { try { if (part.exists()) part.delete(); } catch (Exception ignored) { /* ignore */ } }
        }
    }

    private String saveCompressedWallImage(Uri uri, String base) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        InputStream in = act.getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("无法读取所选图片");
        try { BitmapFactory.decodeStream(in, null, bounds); }
        finally { try { in.close(); } catch (Exception ignored) { /* ignore */ } }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("图片解码失败");

        int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (maxDim / sample > 1200) sample *= 2;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;

        InputStream in2 = act.getContentResolver().openInputStream(uri);
        if (in2 == null) throw new IOException("无法读取所选图片");
        Bitmap bmp;
        try { bmp = BitmapFactory.decodeStream(in2, null, opts); }
        finally { try { in2.close(); } catch (Exception ignored) { /* ignore */ } }
        if (bmp == null) throw new IOException("图片解码失败");

        Bitmap outBmp = bmp;
        File wallDir = act.subDir(act.imagesDir, "wall");
        File part = new File(wallDir, base + ".jpg.part");
        File dest = new File(wallDir, base + ".jpg");
        try {
            int w = bmp.getWidth(), h = bmp.getHeight();
            int m = Math.max(w, h);
            if (m > 1200) {
                float scale = 1200f / m;
                outBmp = Bitmap.createScaledBitmap(bmp,
                        Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), true);
            }
            FileOutputStream out = null;
            boolean wrote;
            try {
                out = new FileOutputStream(part);
                wrote = outBmp.compress(Bitmap.CompressFormat.JPEG, 82, out);
                out.flush();
            } finally {
                try { if (out != null) out.close(); } catch (Exception ignored) { /* ignore */ }
            }
            if (!wrote || !part.exists() || part.length() <= 0) throw new IOException("图片压缩失败");
            if (!part.renameTo(dest)) throw new IOException("图片写入存储失败");
            return "wall/" + dest.getName();
        } catch (Throwable e) {
            try { if (part.exists()) part.delete(); } catch (Exception ignored) { /* ignore */ }
            if (e instanceof IOException) throw (IOException) e;
            throw new IOException(e.getMessage() == null ? "图片压缩失败" : e.getMessage());
        } finally {
            if (outBmp != bmp) { try { outBmp.recycle(); } catch (Exception ignored) { /* ignore */ } }
            try { bmp.recycle(); } catch (Exception ignored) { /* ignore */ }
        }
    }
}