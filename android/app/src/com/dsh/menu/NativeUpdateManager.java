package com.dsh.menu;

import android.content.Intent;
import android.net.Uri;

import java.io.File;
import java.util.Locale;

/** v3.180 拆分自 MainActivity：更新检查、外网 JSON 拉取、APK 下载/签名校验与安装委托。 */
final class NativeUpdateManager {
    private final MainActivity activity;

    NativeUpdateManager(MainActivity activity) {
        this.activity = activity;
    }

    private boolean updateHostAllowed(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.US);
        return h.equals("api.github.com") || h.equals("github.com") || h.equals("objects.githubusercontent.com")
                || h.equals("release-assets.githubusercontent.com")
                || h.equals("gh-proxy.com") || h.equals("ghproxy.net") || h.equals("gh-proxy.net")
                || h.equals("ghfast.top") || h.equals("github.moeyy.xyz");
    }

    private java.net.HttpURLConnection openChecked(String url, boolean updater, int connectMs, int readMs, String ua, String accept, String denyMsg) throws Exception {
        String current = String.valueOf(url == null ? "" : url).trim();
        for (int hop = 0; hop < 6; hop++) {
            java.net.URL u = new java.net.URL(current);
            if (!"https".equalsIgnoreCase(u.getProtocol())) throw new Exception(denyMsg);
            String host = u.getHost();
            boolean allowed = updater ? updateHostAllowed(host) : externalHostAllowed(host);
            if (!allowed) throw new Exception(denyMsg);
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(connectMs);
            c.setReadTimeout(readMs);
            c.setRequestProperty("User-Agent", ua);
            if (accept != null) c.setRequestProperty("Accept", accept);
            int code = c.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                if (loc == null || loc.trim().isEmpty()) throw new Exception("重定向缺少目标地址");
                current = new java.net.URL(u, loc.trim()).toString();
                continue;
            }
            return c;
        }
        throw new Exception("重定向次数过多");
    }

    void fetchUpdateJson(final String url) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    java.net.HttpURLConnection c = openChecked(url, true, 8000, 8000, "MenuApp-Updater", "application/vnd.github+json", activity.getString(R.string.native_update_url_not_allowed));
                    int code = c.getResponseCode();
                    java.io.InputStream is = code >= 200 && code < 300 ? c.getInputStream() : c.getErrorStream();
                    java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                    boolean tooLarge = false;
                    if (is != null) { byte[] b = new byte[8192]; int n; while ((n = is.read(b)) > 0) { if (bos.size() + n > 2 * 1024 * 1024) { tooLarge = true; break; } bos.write(b, 0, n); } is.close(); }
                    c.disconnect();
                    if (tooLarge) throw new Exception("更新信息响应过大");
                    String body = new String(bos.toByteArray(), "UTF-8");
                    final String result = code >= 200 && code < 300 ? body : "";
                    activity.runOnUiThread(new Runnable() { public void run() { activity.notifyJs("onNativeUpdateJson", url, code >= 200 && code < 300 ? "1" : "0", result); } });
                } catch (final Throwable e) {
                    activity.runOnUiThread(new Runnable() { public void run() { activity.notifyJs("onNativeUpdateJson", url, "0", e.getMessage() == null ? activity.getString(R.string.native_network_failed) : e.getMessage()); } });
                }
            }
        }).start();
    }

    private boolean externalHostAllowed(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.US);
        return h.equals("world.openfoodfacts.org") || h.equals("api.openfoodfacts.org")
                || h.equals("www.themealdb.com") || h.equals("themealdb.com")
                || h.equals("api.github.com");
    }

    void fetchExternalJson(final String url) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    java.net.HttpURLConnection c = openChecked(url, false, 9000, 12000, "MenuApp/3.114 (Android)", "application/json", activity.getString(R.string.native_external_url_not_allowed));
                    int code = c.getResponseCode();
                    java.io.InputStream is = code >= 200 && code < 300 ? c.getInputStream() : c.getErrorStream();
                    java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                    if (is != null) { byte[] b = new byte[8192]; int n; while ((n = is.read(b)) > 0 && bos.size() < 2 * 1024 * 1024) bos.write(b, 0, n); is.close(); }
                    c.disconnect();
                    String body = new String(bos.toByteArray(), "UTF-8");
                    final String result = code >= 200 && code < 300 ? body : "";
                    activity.runOnUiThread(new Runnable() { public void run() { activity.notifyJs("onNativeExternalJson", url, code >= 200 && code < 300 ? "1" : "0", result); } });
                } catch (final Throwable e) {
                    activity.runOnUiThread(new Runnable() { public void run() { activity.notifyJs("onNativeExternalJson", url, "0", e.getMessage() == null ? activity.getString(R.string.native_network_failed) : e.getMessage()); } });
                }
            }
        }).start();
    }

    void downloadUpdate(final String url, final String name, final String expectedSha) {
        new Thread(new Runnable() {
            public void run() {
                File out = null;
                java.io.FileOutputStream fos = null;
                java.io.InputStream is = null;
                java.net.HttpURLConnection c = null;
                try {
                    String expected = expectedSha == null ? "" : expectedSha.trim().toLowerCase(Locale.US);
                    if (!expected.matches("[0-9a-f]{64}")) throw new Exception("缺少有效的安装包 SHA-256，已拒绝下载安装");
                    DownloadService.start(activity, "安装包");
                    c = openChecked(url, true, 15000, 60000, "MenuApp-Updater", null, activity.getString(R.string.native_download_url_not_allowed));
                    int code = c.getResponseCode();
                    if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
                    long total = c.getContentLengthLong();
                    is = c.getInputStream();
                    out = UpdateFileProvider.file(activity);
                    fos = new java.io.FileOutputStream(out);
                    java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
                    byte[] b = new byte[16384]; long done = 0; long last = 0; int n;
                    while ((n = is.read(b)) > 0) {
                        fos.write(b, 0, n); md.update(b, 0, n); done += n;
                        long now = System.currentTimeMillis();
                        if (now - last > 250) { last = now; final int pct = total > 0 ? (int)(done*100/total) : -1; final long d = done, t = total; activity.runOnUiThread(new Runnable(){public void run(){activity.notifyJs("onNativeUpdateProgress", String.valueOf(pct), String.valueOf(d), String.valueOf(t));}}); }
                    }
                    fos.flush();
                    fos.close(); fos = null;
                    is.close(); is = null;
                    c.disconnect(); c = null;
                    StringBuilder hex = new StringBuilder();
                    for (byte x : md.digest()) hex.append(String.format("%02x", x & 0xff));
                    String actual = hex.toString();
                    if (!expected.equals(actual)) {
                        throw new Exception("安装包 SHA-256 校验失败，已删除下载文件");
                    }
                    String sigErr = verifyUpdateApkSignature(out);
                    if (sigErr != null) {
                        throw new Exception(sigErr);
                    }
                    final File doneFile = out;
                    activity.runOnUiThread(new Runnable(){public void run(){activity.notifyJs("onNativeUpdateProgress","100",String.valueOf(doneFile.length()),String.valueOf(doneFile.length()));}});
                    installUpdateApk();
                } catch (final Throwable e) {
                    try { if (fos != null) fos.close(); } catch (Throwable ignored) { /* ignore */ }
                    try { if (is != null) is.close(); } catch (Throwable ignored) { /* ignore */ }
                    try { if (c != null) c.disconnect(); } catch (Throwable ignored) { /* ignore */ }
                    if (out != null) { try { out.delete(); } catch (Throwable ignored) { /* ignore */ } }
                    DownloadService.stop(activity);
                    activity.runOnUiThread(new Runnable(){public void run(){activity.notifyJs("onNativeUpdateError", e.getMessage() == null ? activity.getString(R.string.native_download_failed) : e.getMessage());}});
                }
            }
        }).start();
    }

    private String verifyUpdateApkSignature(File apk) {
        try {
            android.content.pm.PackageManager pm = activity.getPackageManager();
            android.content.pm.PackageInfo archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(), android.content.pm.PackageManager.GET_SIGNATURES);
            if (archive == null) return activity.getString(R.string.native_install_parse_failed);
            if (!activity.getPackageName().equals(archive.packageName)) return activity.getString(R.string.native_install_package_mismatch);
            android.content.pm.PackageInfo own = pm.getPackageInfo(activity.getPackageName(), android.content.pm.PackageManager.GET_SIGNATURES);
            if (archive.signatures == null || archive.signatures.length == 0 || own.signatures == null || own.signatures.length == 0) return activity.getString(R.string.native_install_signature_unreadable);
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            String a = hexOf(md.digest(archive.signatures[0].toByteArray()));
            String o = hexOf(md.digest(own.signatures[0].toByteArray()));
            if (!a.equals(o)) return activity.getString(R.string.native_install_signature_mismatch);
            long newCode = android.os.Build.VERSION.SDK_INT >= 28 ? archive.getLongVersionCode() : archive.versionCode;
            long oldCode = android.os.Build.VERSION.SDK_INT >= 28 ? own.getLongVersionCode() : own.versionCode;
            if (newCode <= oldCode) return activity.getString(R.string.native_install_version_not_newer);
            return null;
        } catch (Throwable e) {
            return activity.getString(R.string.native_install_verify_failed_fmt, e.getMessage() == null ? activity.getString(R.string.native_unknown_error) : e.getMessage());
        }
    }

    private String hexOf(byte[] bytes) {
        StringBuilder sb = new StringBuilder();
        for (byte x : bytes) sb.append(String.format("%02x", x & 0xff));
        return sb.toString();
    }

    void installUpdateApk() {
        activity.runOnUiThread(new Runnable() {
            public void run() {
                try {
                    File f = UpdateFileProvider.file(activity);
                    if (!f.isFile() || f.length() < 1024) { activity.toast(activity.getString(R.string.native_installer_missing)); return; }
                    if (android.os.Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
                        activity.toast(activity.getString(R.string.native_install_unknown_retry));
                        try {
                            Intent i = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName()));
                            activity.pendingUpdateInstall = true;
                            activity.startActivity(i);
                        } catch (Throwable ignored) { activity.pendingUpdateInstall = false; }
                        return;
                    }
                    Uri uri = Uri.parse("content://" + UpdateFileProvider.AUTHORITY + "/" + UpdateFileProvider.FILE_NAME);
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(uri, "application/vnd.android.package-archive");
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(i);
                    DownloadService.stop(activity);
                } catch (Throwable e) { activity.toast(activity.getString(R.string.native_install_fail_fmt, String.valueOf(e.getMessage()))); }
            }
        });
    }
}
