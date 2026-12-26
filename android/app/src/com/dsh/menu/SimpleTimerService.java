package com.dsh.menu;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * v3.138 统一原生计时服务：主计时器与多计时器在前台服务里继续倒计时，
 * 进程被系统回收后通知仍可继续；全部结束时发出带提示音的完成通知。
 */
public class SimpleTimerService extends Service {
    public static final String ACTION_START = "com.dsh.menu.SIMPLE_TIMER_START";
    public static final String ACTION_STOP = "com.dsh.menu.SIMPLE_TIMER_STOP";
    public static final String EXTRA_JSON = "simple_timers_json";
    private static final String CHANNEL = "menu_simple_timers";
    private static final String PREFS = "menu_simple_timers";
    private static final String KEY_JSON = "timers";
    private static final int NID_ONGOING = 4220;
    private static final int NID_FINISHED = 4221;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private JSONObject session;
    private boolean finishing = false;
    private final Runnable ticker = new Runnable() {
        public void run() {
            if (finishing) return;
            try {
                long now = System.currentTimeMillis();
                JSONArray arr = session == null ? null : session.optJSONArray("timers");
                boolean any = false;
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        if (arr.getJSONObject(i).optLong("endAt", 0) > now) { any = true; break; }
                    }
                }
                if (!any) { finishSession(); return; }
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(NID_ONGOING, buildOngoing());
                handler.postDelayed(this, 1000);
            } catch (Throwable e) {
                finishSession();
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null && Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.timer_channel_title), NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription(getString(R.string.timer_channel_desc));
                ch.enableVibration(true);
                nm.createNotificationChannel(ch);
            }
        } catch (Throwable ignored) { /* 服务清理失败不阻断计时 */ }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            handler.removeCallbacks(ticker);
            try { stopForeground(true); } catch (Throwable ignored) { /* 服务清理失败不阻断计时 */ }
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            String raw = intent == null ? null : intent.getStringExtra(EXTRA_JSON);
            if (raw == null || raw.trim().isEmpty()) {
                SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
                raw = sp.getString(KEY_JSON, "");
            }
            JSONObject obj = new JSONObject(raw);
            JSONArray arr = obj.optJSONArray("timers");
            long now = System.currentTimeMillis();
            boolean any = false;
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    if (arr.getJSONObject(i).optLong("endAt", 0) > now) { any = true; break; }
                }
            }
            if (!any) {
                handler.removeCallbacks(ticker);
                try { stopForeground(true); } catch (Throwable ignored) { /* 服务清理失败不阻断计时 */ }
                stopSelf();
                return START_NOT_STICKY;
            }
            session = obj;
            finishing = false;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_JSON, raw).apply();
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
            Notification n = buildOngoing();
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NID_ONGOING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NID_ONGOING, n);
            }
        } catch (Throwable ignored) {
            try { startForeground(NID_ONGOING, buildOngoing()); } catch (Throwable ignored2) { /* 服务清理失败不阻断计时 */ }
        }
    }

    private String nearestText() {
        try {
            long now = System.currentTimeMillis();
            JSONArray arr = session == null ? null : session.optJSONArray("timers");
            if (arr == null) return "";
            String best = "";
            long bestLeft = Long.MAX_VALUE;
            int active = 0;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject t = arr.getJSONObject(i);
                long left = t.optLong("endAt", 0) - now;
                if (left > 0) {
                    active++;
                    if (left < bestLeft) { bestLeft = left; best = t.optString("name", getString(R.string.timer_default_name)); }
                }
            }
            if (active == 0) return "";
            long sec = Math.max(1, (bestLeft + 999) / 1000);
            String time = String.format(java.util.Locale.US, "%02d:%02d", sec / 60, sec % 60);
            if (active > 1) return getString(R.string.timer_nearest_multi, best, time, active);
            return getString(R.string.timer_nearest, best, time);
        } catch (Throwable e) {
            return getString(R.string.timer_running_short);
        }
    }

    private PendingIntent openIntent() {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification buildOngoing() {
        Notification.Builder b = (Build.VERSION.SDK_INT >= 26)
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        return b.setContentTitle(getString(R.string.timer_running))
                .setContentText(nearestText())
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentIntent(openIntent())
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSound(null)
                .build();
    }

    private void finishSession() {
        if (finishing) return;
        finishing = true;
        handler.removeCallbacks(ticker);
        try {
            StringBuilder names = new StringBuilder();
            if (session != null && session.optJSONArray("timers") != null) {
                JSONArray arr = session.optJSONArray("timers");
                for (int i = 0; i < arr.length() && i < 3; i++) {
                    if (names.length() > 0) names.append("、");
                    names.append(arr.getJSONObject(i).optString("name", getString(R.string.timer_default_name)));
                }
            }
            Notification.Builder b = (Build.VERSION.SDK_INT >= 26)
                    ? new Notification.Builder(this, CHANNEL)
                    : new Notification.Builder(this);
            Notification n = b.setContentTitle(getString(R.string.timer_done_title))
                    .setContentText(names.length() > 0 ? getString(R.string.timer_done_text, names.toString()) : getString(R.string.timer_done_text_default))
                    .setSmallIcon(android.R.drawable.ic_popup_reminder)
                    .setContentIntent(openIntent())
                    .setAutoCancel(true)
                    .setDefaults(Notification.DEFAULT_ALL)
                    .build();
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                try { stopForeground(STOP_FOREGROUND_DETACH); } catch (Throwable ignored) { /* 服务清理失败不阻断计时 */ }
                nm.notify(NID_FINISHED, n);
            }
        } catch (Throwable ignored) { /* 服务清理失败不阻断计时 */ }
        try { getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_JSON).apply(); } catch (Throwable ignored) { /* 服务清理失败不阻断计时 */ }
        try { stopForeground(true); } catch (Throwable ignored) { /* 服务清理失败不阻断计时 */ }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(ticker);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}