package com.dsh.menu;

import android.content.Context;
import android.util.Log;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;

import org.libtorrent4j.ErrorCode;
import org.libtorrent4j.SessionManager;
import org.libtorrent4j.SessionParams;
import org.libtorrent4j.SettingsPack;
import org.libtorrent4j.Sha1Hash;
import org.libtorrent4j.TorrentHandle;
import org.libtorrent4j.TorrentInfo;
import org.libtorrent4j.TorrentStatus;
import org.libtorrent4j.swig.torrent_flags_t;

import java.io.File;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Minimal, app-local P2P engine wrapper around libtorrent4j.
 * One active torrent at a time; the UI owns the session lifecycle.
 */
public class P2PManager {
    public interface Callback {
        void onState(String state);
        void onProgress(int percent, long done, long total, long rate, int peers);
        void onFinished(String name, String path);
        void onError(String message);
    }

    private static final Pattern BTIH = Pattern.compile(
            "xt=urn:btih:([a-zA-Z0-9]+)", Pattern.CASE_INSENSITIVE);
    private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    private final Context context;
    private final Callback callback;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Object lock = new Object();

    private SessionManager session;
    private volatile TorrentHandle activeHandle;
    private volatile boolean cancelled;
    private volatile boolean running;
    private Thread worker;
    private File saveDir;
    private PowerManager.WakeLock wakeLock;

    public P2PManager(Context context, Callback callback) {
        this.context = context.getApplicationContext();
        this.callback = callback;
    }

    public File getSaveDir() {
        if (saveDir == null) {
            File base = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (base == null) base = context.getFilesDir();
            saveDir = new File(base, "menu-p2p");
            if (!saveDir.exists()) saveDir.mkdirs();
        }
        return saveDir;
    }

    public boolean isRunning() {
        return running;
    }

    public void startMagnet(String magnet) {
        start(null, magnet);
    }

    public void startTorrent(File torrentFile, String displayName) {
        start(torrentFile, displayName);
    }

    private void start(final File torrentFile, final String source) {
        synchronized (lock) {
            if (running) {
                postError("已有 P2P 任务在运行，请先取消");
                return;
            }
            running = true;
            cancelled = false;
            acquireWakeLock();
        }
        worker = new Thread(new Runnable() {
            public void run() {
                runTask(torrentFile, source);
            }
        }, "menu-p2p");
        worker.start();
    }

    public void cancel() {
        cancelled = true;
        running = false;
        TorrentHandle handle = activeHandle;
        if (handle != null) {
            try { handle.pause(); } catch (Throwable ignored) { }
        }
        if (worker != null) worker.interrupt();
        releaseWakeLock();
        postState("已取消");
    }

    public void shutdown() {
        cancelled = true;
        running = false;
        if (worker != null) worker.interrupt();
        releaseWakeLock();
        final Thread cleanup = new Thread(new Runnable() {
            public void run() {
                synchronized (lock) {
                    stopSession();
                }
            }
        }, "menu-p2p-stop");
        cleanup.setDaemon(true);
        cleanup.start();
    }

    private void runTask(File torrentFile, String source) {
        boolean finished = false;
        try {
            ensureSession();
            getSaveDir();
            Sha1Hash hash;
            String taskName;

            if (torrentFile != null) {
                TorrentInfo info = new TorrentInfo(torrentFile);
                if (!info.isValid()) throw new IllegalStateException("种子文件无效");
                hash = info.infoHash();
                taskName = info.name();
                session.download(info, saveDir);
            } else {
                hash = magnetHash(source);
                if (hash == null) throw new IllegalArgumentException("磁力链接缺少有效的 btih");
                taskName = "磁力任务";
                session.download(source, saveDir, new torrent_flags_t());
            }

            postState("连接 Tracker / DHT…");
            long lastState = 0;
            while (!cancelled && running) {
                TorrentHandle handle = activeHandle;
                if (handle == null || !handle.isValid()) {
                    try { handle = session.find(hash); } catch (Throwable ignored) { }
                    if (handle != null && handle.isValid()) activeHandle = handle;
                }
                if (handle != null && handle.isValid()) {
                    TorrentStatus status = handle.status();
                    ErrorCode error = status.errorCode();
                    if (error != null && error.isError()) {
                        throw new IllegalStateException(error.getMessage());
                    }
                    String name = status.name();
                    if (name != null && !name.trim().isEmpty()) taskName = name;
                    long total = Math.max(0, status.totalWanted());
                    long done = Math.max(0, status.totalWantedDone());
                    int percent = total > 0 ? (int) Math.min(100, done * 100 / total) : 0;
                    int peers = Math.max(0, status.numPeers());
                    postProgress(percent, done, total, status.downloadRate(), peers);

                    long now = System.currentTimeMillis();
                    if (now - lastState > 1500) {
                        lastState = now;
                        String state = status.hasMetadata()
                                ? ("下载中 · " + peers + " 个连接")
                                : "获取种子元数据…";
                        postState(state);
                    }
                    if (status.isFinished()) {
                        finished = true;
                        postFinished(taskName, saveDir.getAbsolutePath());
                        break;
                    }
                } else {
                    long now = System.currentTimeMillis();
                    if (now - lastState > 1500) {
                        lastState = now;
                        postState("等待连接…");
                    }
                }
                Thread.sleep(900);
            }
        } catch (InterruptedException ignored) {
        } catch (Throwable e) {
            if (!cancelled) {
                String message = e.getMessage();
                if (message == null || message.trim().isEmpty()) message = e.getClass().getSimpleName();
                postError("P2P 下载失败：" + message);
            }
        } finally {
            running = false;
            releaseWakeLock();
            if (!finished && cancelled) postState("已停止");
            synchronized (lock) {
                stopSession();
            }
        }
    }

    private void ensureSession() {
        if (session != null && session.isRunning()) return;
        SessionParams params = new SessionParams();
        try {
            SettingsPack settings = params.getSettings();
            if (settings != null) {
                settings.setMaxMetadataSize(16 * 1024 * 1024);
                params.setSettings(settings);
            }
        } catch (Throwable e) { Log.w("MenuP2P", "apply session settings failed", e);
        }
        session = new SessionManager();
        session.start(params);
        session.maxActiveDownloads(1);
        session.maxActiveSeeds(0);
        session.downloadRateLimit(0);
        session.uploadRateLimit(32 * 1024);
    }

    private void stopSession() {
        TorrentHandle handle = activeHandle;
        if (handle != null) {
            try { handle.pause(); } catch (Throwable ignored) { }
        }
        activeHandle = null;
        if (session != null) {
            try { session.stop(); } catch (Throwable ignored) { }
            session = null;
        }
        releaseWakeLock();
    }

    private void acquireWakeLock() {
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm == null) return;
            if (wakeLock == null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MenuApp:P2P");
                wakeLock.setReferenceCounted(false);
            }
            if (!wakeLock.isHeld()) wakeLock.acquire(6 * 60 * 60 * 1000L);
        } catch (Throwable ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Throwable ignored) {
        }
    }

    private Sha1Hash magnetHash(String magnet) {
        if (magnet == null) return null;
        String decoded = Uri.decode(magnet);
        Matcher m = BTIH.matcher(decoded);
        if (!m.find()) return null;
        String value = m.group(1).toLowerCase(Locale.ROOT);
        try {
            if (value.length() == 40) return Sha1Hash.parseHex(value);
            if (value.length() == 32) {
                byte[] bytes = decodeBase32(value.toUpperCase(Locale.ROOT));
                if (bytes != null && bytes.length == 20) return Sha1Hash.fromBytes(bytes);
            }
        } catch (Throwable ignored) {
        }
        return null;
    }

    private byte[] decodeBase32(String value) {
        int buffer = 0, bits = 0, index = 0;
        byte[] out = new byte[20];
        for (int i = 0; i < value.length(); i++) {
            int v = BASE32.indexOf(value.charAt(i));
            if (v < 0) return null;
            buffer = (buffer << 5) | v;
            bits += 5;
            if (bits >= 8) {
                if (index >= out.length) return null;
                out[index++] = (byte) ((buffer >> (bits - 8)) & 0xff);
                bits -= 8;
            }
        }
        return index == 20 ? out : null;
    }

    private void postState(final String state) {
        main.post(new Runnable() {
            public void run() { callback.onState(state == null ? "" : state); }
        });
    }

    private void postProgress(final int percent, final long done, final long total,
                              final long rate, final int peers) {
        main.post(new Runnable() {
            public void run() { callback.onProgress(percent, done, total, rate, peers); }
        });
    }

    private void postFinished(final String name, final String path) {
        main.post(new Runnable() {
            public void run() { callback.onFinished(name == null ? "P2P 下载" : name, path); }
        });
    }

    private void postError(final String message) {
        main.post(new Runnable() {
            public void run() { callback.onError(message == null ? "P2P 下载失败" : message); }
        });
    }
}
