package com.dsh.menu;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 并行烹饪调度的前台计时服务。JS 只负责界面，进程被杀后由本服务继续计时并更新通知。
 * 不做网络、不读文件，只根据传入的绝对任务表计算剩余时间。
 */
public class CookingTimerService extends Service {
    public static final String ACTION_START = "com.dsh.menu.COOKING_START";
    public static final String ACTION_STOP = "com.dsh.menu.COOKING_STOP";
    public static final String EXTRA_JSON = "cooking_json";
    private static final String CHANNEL = "menu_cooking";
    private static final int NOTIFICATION_ID = 4210;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private JSONObject session;
    private long startedAt = 0;
    private boolean finished = false;
    private final Runnable ticker = new Runnable() {
        public void run() {
            if (session == null) return;
            updateNotification();
            handler.postDelayed(this, 1000);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_NOT_STICKY;
        if (ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            session = new JSONObject(intent.getStringExtra(EXTRA_JSON));
            startedAt = session.optLong("startAt", System.currentTimeMillis());
            startForegroundCompat();
            handler.removeCallbacks(ticker);
            handler.post(ticker);
            return START_STICKY;
        } catch (Throwable e) {
            stopSelf();
            return START_NOT_STICKY;
        }
    }

    private void startForegroundCompat() {
        try {
            Notification n = buildNotification();
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, n);
            }
        } catch (Throwable ignored) {
            try { startForeground(NOTIFICATION_ID, buildNotification()); } catch (Throwable ignored2) { }
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent stop = new Intent(this, CookingTimerService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = (Build.VERSION.SDK_INT >= 26)
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        return builder
                .setContentTitle(getString(R.string.cooking_title))
                .setContentText(progressText())
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentIntent(pi)
                .addAction(new Notification.Action.Builder(android.R.drawable.ic_delete, getString(R.string.action_stop), stopPi).build())
                .setOngoing(!finished)
                .setAutoCancel(finished)
                .setOnlyAlertOnce(true)
                .build();
    }

    private String progressText() {
        try {
            long elapsed = Math.max(0, (System.currentTimeMillis() - startedAt) / 1000);
            JSONArray tasks = session.optJSONArray("tasks");
            String next = "";
            if (tasks != null) {
                for (int i = 0; i < tasks.length(); i++) {
                    JSONObject t = tasks.getJSONObject(i);
                    long end = t.optLong("endOffset", 0);
                    if (elapsed < end) {
                        next = t.optString("dishName", "") + " · " + fmt(end - elapsed);
                        break;
                    }
                }
            }
            return next.isEmpty() ? getString(R.string.cooking_all_done) : getString(R.string.cooking_next, next);
        } catch (Throwable e) {
            return getString(R.string.cooking_title);
        }
    }

    private String fmt(long sec) {
        sec = Math.max(0, sec);
        return (sec / 60) + ":" + String.format(java.util.Locale.US, "%02d", sec % 60);
    }

    private void updateNotification() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIFICATION_ID, buildNotification());
            if (progressText().equals(getString(R.string.cooking_all_done))) {
                handler.removeCallbacks(ticker);
                if (!finished) {
                    finished = true;
                    try {
                        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_DETACH);
                        else stopForeground(false);
                    } catch (Throwable ignored) { }
                    if (nm != null) nm.notify(NOTIFICATION_ID, buildNotification());
                    stopSelf();
                }
            }
        } catch (Throwable ignored) { }
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.cooking_channel_title), NotificationManager.IMPORTANCE_LOW);
        ch.setDescription(getString(R.string.cooking_channel_desc));
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(ticker);
        try { stopForeground(true); } catch (Throwable ignored) { }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
