package com.dsh.menu;

import android.graphics.Bitmap;
import android.util.Base64;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.util.HashMap;
import java.util.Map;

/**
 * 局域网同步配对：生成配对二维码（包含 主机 IP / 端口 / 一次性 token）并解析扫码结果。
 * 二维码仅在主机端开启同步期间展示，点停止后立即失效（token 每次 start 重新生成）。
 */
public class LanPairing {
    public static final String SCHEME_PREFIX = "menuapp-lan://pair";

    private LanPairing() { }

    public static String buildPairUri(String ip, int port, String token, String name) {
        try {
            String n = name == null ? "" : URLEncoder.encode(name, "UTF-8");
            return SCHEME_PREFIX + "?ip=" + URLEncoder.encode(ip == null ? "" : ip, "UTF-8") +
                    "&port=" + port + "&token=" + URLEncoder.encode(token == null ? "" : token, "UTF-8") +
                    (n.isEmpty() ? "" : "&name=" + n);
        } catch (Throwable e) {
            return SCHEME_PREFIX + "?ip=" + ip + "&port=" + port + "&token=" + token;
        }
    }

    /** 生成 PNG 的 data URL（data:image/png;base64,...）；失败返回空字符串。 */
    public static String qrDataUrl(String text, int size) {
        try {
            int px = Math.max(160, Math.min(640, size <= 0 ? 260 : size));
            Map<EncodeHintType, Object> hints = new HashMap<>();
            hints.put(EncodeHintType.CHARACTER_SET, "UTF-8");
            hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M);
            hints.put(EncodeHintType.MARGIN, 1);
            BitMatrix m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, px, px, hints);
            int w = m.getWidth(), h = m.getHeight();
            int[] pixels = new int[w * h];
            for (int y = 0; y < h; y++) {
                int off = y * w;
                for (int x = 0; x < w; x++) pixels[off + x] = m.get(x, y) ? 0xFF000000 : 0xFFFFFFFF;
            }
            Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            bmp.setPixels(pixels, 0, w, 0, 0, w, h);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.PNG, 100, bos);
            bmp.recycle();
            return "data:image/png;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable e) {
            return "";
        }
    }

    /** 解析扫码得到的配对口令；兼容旧的纯 JSON 形式。 */
    public static String parse(String raw) {
        try {
            JSONObject out = new JSONObject();
            if (raw == null || raw.trim().isEmpty()) {
                out.put("ok", false);
                out.put("error", "empty");
                return out.toString();
            }
            String s = raw.trim();
            String ip = "", token = "", name = "";
            int port = 0;
            if (s.startsWith("{")) {
                JSONObject o = new JSONObject(s);
                ip = o.optString("ip", "").trim();
                port = o.optInt("port", 0);
                token = o.optString("token", "").trim();
                name = o.optString("name", "");
            } else {
                int idx = s.indexOf("?");
                String base = idx >= 0 ? s.substring(0, idx) : s;
                if (!base.startsWith("menuapp-lan://pair") && !base.equals("menuapp-lan:pair")) {
                    out.put("ok", false);
                    out.put("error", "not_pair_code");
                    return out.toString();
                }
                if (idx >= 0) {
                    for (String part : s.substring(idx + 1).split("&")) {
                        int eq = part.indexOf('=');
                        if (eq <= 0) continue;
                        String k = part.substring(0, eq);
                        String v;
                        try { v = URLDecoder.decode(part.substring(eq + 1), "UTF-8"); } catch (Throwable ignored) { v = part.substring(eq + 1); }
                        if ("ip".equals(k)) ip = v.trim();
                        else if ("port".equals(k)) { try { port = Integer.parseInt(v.trim()); } catch (Throwable ignored) { port = 0; } }
                        else if ("token".equals(k)) token = v.trim();
                        else if ("name".equals(k)) name = v;
                    }
                }
            }
            if (ip.isEmpty() || ip.length() > 64 || ip.indexOf(' ') >= 0 || !ip.matches("[0-9A-Za-z.:\\-]+")) {
                out.put("ok", false);
                out.put("error", "bad_ip");
                return out.toString();
            }
            if (port <= 0 || port > 65535) {
                out.put("ok", false);
                out.put("error", "bad_port");
                return out.toString();
            }
            if (token.length() < 8 || token.length() > 128 || !token.matches("[A-Za-z0-9_\\-]+")) {
                out.put("ok", false);
                out.put("error", "bad_token");
                return out.toString();
            }
            out.put("ok", true);
            out.put("ip", ip);
            out.put("port", port);
            out.put("token", token);
            if (!name.isEmpty()) out.put("name", name);
            return out.toString();
        } catch (Throwable e) {
            return "{\"ok\":false,\"error\":\"bad_pair_code\"}";
        }
    }
}