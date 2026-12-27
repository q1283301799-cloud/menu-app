package com.dsh.menu;

import android.app.Notification;
import android.util.Log;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import java.io.File;

/**
 * Foreground service that keeps a P2P task alive while the WebView is in background.
 * The notification is the user-visible control surface; the activity binds for live UI.
 */
public class P2PService extends Service {
    public interface Listener {
        void onState(String state);
        void onProgress(int percent, long done, long total, long rate, int peers);
        void onFinished(String name, String path);
        void onError(String message);
        void onCancelled();
    }

    private static final String CHANNEL_ID = "menu_p2p";
    private static final int NOTIFICATION_ID = 4201;
    private static final String ACTION_CANCEL = "com.dsh.menu.P2P_CANCEL";

    private final IBinder binder = new LocalBinder();
    private final Handler main = new Handler(Looper.getMainLooper());
    private P2PManager manager;
    private Listener listener;
    private boolean foregroundStarted = false;
    private String lastState = "准备下载";
    private int lastPercent = 0;
    private long lastDone = 0;
    private long lastTotal = 0;
    private long lastRate = 0;
    private int lastPeers = 0;
    private int taskGeneration = 0;

    public class LocalBinder extends Binder {
        public void setListener(Listener value) {
            listener = value;
        }

        public void startMagnet(String magnet) {
            final String value = magnet;
            main.post(new Runnable() {
                public void run() { startTask(true, value); }
            });
        }

        public void startTorrent(File torrent, String name) {
            final String path = torrent == null ? "" : torrent.getAbsolutePath();
            main.post(new Runnable() {
                public void run() { startTask(false, path); }
            });
        }

        public void cancel() {
            taskGeneration++;
            if (manager != null) manager.cancel();
            updateNotification(getString(R.string.native_p2p_cancelled), 0, 0, 0, 0, 0, false);
            stopAfterDelay(taskGeneration);
            if (listener != null) listener.onCancelled();
        }

        public boolean isRunning() {
            return manager != null && manager.isRunning();
        }

        public String getSaveDir() {
            return manager == null ? "" : manager.getSaveDir().getAbsolutePath();
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        manager = new P2PManager(this, new P2PManager.Callback() {
            public void onState(String state) {
                lastState = state == null ? "" : state;
                updateNotification(lastState, lastPercent, lastDone, lastTotal, lastRate, lastPeers, true);
                if (listener != null) listener.onState(lastState);
            }
            public void onProgress(int percent, long done, long total, long rate, int peers) {
                lastPercent = percent; lastDone = done; lastTotal = total; lastRate = rate; lastPeers = peers;
                updateNotification(lastState, percent, done, total, rate, peers, true);
                if (listener != null) listener.onProgress(percent, done, total, rate, peers);
            }
            public void onFinished(String name, String path) {
                updateNotification(getString(R.string.native_p2p_done_fmt, name == null ? "" : name), 100, 0, 0, 0, 0, false);
                if (listener != null) listener.onFinished(name, path);
                stopAfterDelay(taskGeneration);
            }
            public void onError(String message) {
                updateNotification(getString(R.string.native_p2p_fail_fmt, message == null ? "" : message), lastPercent, 0, 0, 0, 0, false);
                if (listener != null) listener.onError(message);
                stopAfterDelay(taskGeneration);
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_CANCEL.equals(intent.getAction())) {
            if (binder instanceof LocalBinder) ((LocalBinder) binder).cancel();
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return binder;
    }

    private void startTask(boolean magnet, String value) {
        if (manager == null) return;
        taskGeneration++;
        try { startService(new Intent(this, P2PService.class)); }
        catch (Throwable e) { android.util.Log.w("MenuApp", "P2P startService failed: " + e); }
        lastPercent = 0; lastDone = 0; lastTotal = 0; lastRate = 0; lastPeers = 0;
        lastState = "正在启动 P2P 引擎…";
        startForegroundCompat();
        updateNotification(lastState, 0, 0, 0, 0, 0, true);
        if (magnet) manager.startMagnet(value);
        else {
            File f = new File(value);
            manager.startTorrent(f, f.getName());
        }
    }

    private void startForegroundCompat() {
        try {
            Notification notification = buildNotification(lastState, 0, 0, 0, 0, 0, true);
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            foregroundStarted = true;
        } catch (Throwable e) {
            android.util.Log.w("MenuApp", "startForeground(type) failed: " + e);
            try {
                startForeground(NOTIFICATION_ID, buildNotification(lastState, 0, 0, 0, 0, 0, true));
                foregroundStarted = true;
            } catch (Throwable e2) {
                android.util.Log.e("MenuApp", "P2P foreground failed", e2);
            }
        }
    }

    private void updateNotification(String state, int percent, long done, long total, long rate, int peers, boolean ongoing) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIFICATION_ID, buildNotification(state, percent, done, total, rate, peers, ongoing));
        } catch (Throwable e) { Log.w("MenuP2PService", "notify progress failed", e);
        }
    }

    private Notification buildNotification(String state, int percent, long done, long total, long rate, int peers, boolean ongoing) {
        String text = state == null ? "" : state;
        if (total > 0) text += " · " + (percent) + "% · " + human(done) + " / " + human(total);
        if (rate > 0) text += " · " + human(rate) + "/s";
        if (peers > 0) text += " · " + peers + " 连接";

        Intent open = new Intent(this, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(this, 10, open, flags);

        Intent cancel = new Intent(this, P2PService.class).setAction(ACTION_CANCEL);
        PendingIntent cancelPi = PendingIntent.getService(this, 11, cancel, flags);

        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(this, CHANNEL_ID);
        else b = new Notification.Builder(this);
        b.setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(getString(R.string.native_p2p_notif_title))
                .setContentText(text)
                .setContentIntent(content)
                .setOngoing(ongoing)
                .setOnlyAlertOnce(true)
                .setAutoCancel(!ongoing);
        if (total > 0) b.setProgress(100, Math.max(0, Math.min(100, percent)), false);
        else b.setProgress(0, 0, true);
        if (ongoing) b.addAction(android.R.drawable.ic_menu_close_clear_cancel, getString(R.string.native_cancel), cancelPi);
        return b.build();
    }

    private String human(long bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return String.format(java.util.Locale.US, "%.1f KB", bytes / 1024.0);
        if (bytes < 1024L * 1024 * 1024) return String.format(java.util.Locale.US, "%.1f MB", bytes / 1024.0 / 1024.0);
        return String.format(java.util.Locale.US, "%.2f GB", bytes / 1024.0 / 1024.0 / 1024.0);
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, getString(R.string.native_p2p_channel_title), NotificationManager.IMPORTANCE_LOW);
        ch.setDescription(getString(R.string.native_p2p_channel_desc));
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private void stopAfterDelay(final int generation) {
        new Thread(new Runnable() {
            public void run() {
                try { Thread.sleep(3000); } catch (InterruptedException ignored) { }
                if (generation != taskGeneration) return;
                try { stopForeground(true); } catch (Throwable ignored) { }
                stopSelf();
            }
        }).start();
    }

    @Override
    public void onDestroy() {
        if (manager != null) {
            manager.shutdown();
            manager = null;
        }
        super.onDestroy();
    }
}
