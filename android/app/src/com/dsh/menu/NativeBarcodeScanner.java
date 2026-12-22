package com.dsh.menu;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.NotFoundException;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.GlobalHistogramBinarizer;
import com.google.zxing.common.HybridBinarizer;

import org.json.JSONObject;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;

/**
 * v3.147 原生条码识别（ZXing core 3.5.3，纯 Java 离线解码，不联网、不申请相机权限）。
 * 入参：图片 dataURL（data:image/...;base64,xxxx）或纯 base64（最长 12MB 字符串）。
 * 返回 JSON 字符串：成功 {"code":"...","format":"EAN_13"}；失败 {"error":"not_found|decode_failed|empty|too_large|exception:*"}。
 * 支持 EAN-13 / EAN-8 / UPC-A / UPC-E / QR / CODE_128 / CODE_39 / CODE_93 / ITF / CODABAR；
 * 先按长边 1600 缩放，再分别用局部自适应 HybridBinarizer 与全局直方图 GlobalHistogramBinarizer 解码（反光/阴影兜底）。
 */
final class NativeBarcodeScanner {
    private static final int MAX_SIDE = 1600;
    private static final int MAX_INPUT_CHARS = 12 * 1024 * 1024;

    private NativeBarcodeScanner() { }

    static String scanBase64(String base64) {
        JSONObject out = new JSONObject();
        try {
            if (base64 == null || base64.length() == 0) {
                out.put("error", "empty");
                return out.toString();
            }
            if (base64.length() > MAX_INPUT_CHARS) {
                out.put("error", "too_large");
                return out.toString();
            }
            String raw = base64;
            int comma = raw.indexOf(',');
            if (raw.startsWith("data:") && comma > 0) raw = raw.substring(comma + 1);
            byte[] bytes = Base64.decode(raw, Base64.DEFAULT);
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
            Bitmap decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (decoded == null) {
                out.put("error", "decode_failed");
                return out.toString();
            }
            try {
                Result r = decodeBitmap(decoded);
                if (r == null) {
                    out.put("error", "not_found");
                } else {
                    out.put("code", r.getText() == null ? "" : r.getText());
                    out.put("format", r.getBarcodeFormat() == null ? "" : r.getBarcodeFormat().name());
                }
            } finally {
                try { decoded.recycle(); } catch (Throwable recycleError) { /* 忽略回收失败 */ }
            }
        } catch (Throwable t) {
            try { out.put("error", "exception:" + t.getClass().getSimpleName()); } catch (Throwable putError) { /* 忽略 JSON 异常 */ }
        }
        return out.toString();
    }

    private static Result decodeBitmap(Bitmap src) {
        Bitmap bmp = scaleDown(src);
        try {
            int w = bmp.getWidth();
            int h = bmp.getHeight();
            if (w < 16 || h < 16) return null;
            int[] pixels = new int[w * h];
            bmp.getPixels(pixels, 0, w, 0, 0, w, h);
            Map<DecodeHintType, Object> hints = new EnumMap<>(DecodeHintType.class);
            hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
            hints.put(DecodeHintType.CHARACTER_SET, "UTF-8");
            hints.put(DecodeHintType.POSSIBLE_FORMATS, EnumSet.of(
                    BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
                    BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39,
                    BarcodeFormat.CODE_93, BarcodeFormat.ITF, BarcodeFormat.CODABAR));
            Result r = tryDecode(pixels, w, h, hints, true);
            if (r != null) return r;
            return tryDecode(pixels, w, h, hints, false);
        } finally {
            if (bmp != src) {
                try { bmp.recycle(); } catch (Throwable recycleError) { /* 忽略回收失败 */ }
            }
        }
    }

    private static Result tryDecode(int[] pixels, int w, int h, Map<DecodeHintType, Object> hints, boolean hybrid) {
        MultiFormatReader reader = new MultiFormatReader();
        try {
            reader.setHints(hints);
            RGBLuminanceSource source = new RGBLuminanceSource(w, h, pixels);
            BinaryBitmap bitmap = new BinaryBitmap(hybrid ? new HybridBinarizer(source) : new GlobalHistogramBinarizer(source));
            return reader.decodeWithState(bitmap);
        } catch (NotFoundException notFound) {
            return null;
        } catch (Throwable decodeError) {
            return null;
        } finally {
            reader.reset();
        }
    }

    private static Bitmap scaleDown(Bitmap src) {
        int w = src.getWidth();
        int h = src.getHeight();
        int max = Math.max(w, h);
        if (max <= MAX_SIDE) return src;
        float scale = (float) MAX_SIDE / (float) max;
        int nw = Math.max(1, Math.round(w * scale));
        int nh = Math.max(1, Math.round(h * scale));
        try {
            Bitmap scaled = Bitmap.createScaledBitmap(src, nw, nh, true);
            return scaled == null ? src : scaled;
        } catch (Throwable scaleError) {
            return src;
        }
    }
}