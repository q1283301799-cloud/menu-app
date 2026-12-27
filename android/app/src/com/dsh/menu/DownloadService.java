package com.dsh.menu;

import android.app.Notification;
import android.util.Log;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/** Keeps the process alive while the multi-thread HTTP downloader runs in background. */
public class DownloadService extends Service {
    public static final String ACTION_START = "com.dsh.menu.DOWNLOAD_START";
    public static final String ACTION_STOP = "com.dsh.menu.DOWNLOAD_STOP";
    public static final String EXTRA_NAME = "download_name";
    private static final String CHANNEL = "menu_download";
    private static final int ID = 4220;

    public static void start(Context context, String name) {
        try {
            Intent i = new Intent(context, DownloadService.class);
            i.setAction(ACTION_START);
            i.putExtra(EXTRA_NAME, name == null ? context.getString(R.string.common_file) : name);
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(i);
            else context.startService(i);
        } catch (Throwable ignored) { Log.w("MenuDownloadService", "start service failed", ignored); }
    }

    public static void stop(Context context) {
        try { context.stopService(new Intent(context, DownloadService.class)); } catch (Throwable ignored) { Log.w("MenuDownloadService", "stopService failed", ignored); }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        String name = intent == null ? getString(R.string.common_file) : intent.getStringExtra(EXTRA_NAME);
        if (name == null || name.isEmpty()) name = getString(R.string.common_file);
        createChannel();
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = b.setContentTitle(getString(R.string.download_running))
                .setContentText(name)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentIntent(pi)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            else startForeground(ID, n);
        } catch (Throwable ignored) { Log.w("MenuDownloadService", "startForeground failed", ignored); }
        return START_NOT_STICKY;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.download_channel_title), NotificationManager.IMPORTANCE_LOW);
        ch.setDescription(getString(R.string.download_channel_desc));
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    @Override
    public void onDestroy() {
        try { stopForeground(true); } catch (Throwable ignored) { Log.w("MenuDownloadService", "stopForeground failed", ignored); }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
