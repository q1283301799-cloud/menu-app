package com.dsh.menu;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

final class ReminderScheduler {
    static final String ACTION_REMINDER = "com.dsh.menu.REMINDER";
    static final String PREFS = "menu_prefs";
    static final String KEY_LIST = "menu_reminders_json";
    static final String CHANNEL_ID = "menu_reminders";

    private ReminderScheduler() {}

    static void schedule(Context ctx, String json) {
        try {
            JSONObject o = new JSONObject(json == null ? "{}" : json);
            String id = o.optString("id", "").trim();
            String title = o.optString("title", "").trim();
            if (id.isEmpty() || title.isEmpty()) return;
            long at = o.optLong("at", 0L);
            if (at <= 0L) return;
            String repeat = o.optString("repeat", "once");
            if (!"once".equals(repeat) && at < System.currentTimeMillis() - 1000L) {
                long step = "weekly".equals(repeat) ? 7L * 86400000L : 86400000L;
                while (at < System.currentTimeMillis()) at += step;
            }
            o.put("at", at);
            saveEntry(ctx, id, o);
            setAlarm(ctx, id, o.optString("title", title), o.optString("body", ctx.getString(R.string.reminder_body_prefix, title)), repeat, at);
        } catch (Throwable ignored) { }
    }

    static void cancelAll(Context ctx) {
        try {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_LIST, "{}");
            JSONObject map = new JSONObject(raw);
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            java.util.Iterator<String> it = map.keys();
            while (it.hasNext()) {
                String id = it.next();
                if (am != null) am.cancel(alarmIntent(ctx, id));
            }
            prefs.edit().remove(KEY_LIST).apply();
        } catch (Throwable ignored) { }
    }

    static void rescheduleAll(Context ctx) {
        try {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_LIST, "{}");
            JSONObject map = new JSONObject(raw);
            java.util.Iterator<String> it = map.keys();
            while (it.hasNext()) {
                String id = it.next();
                JSONObject o = map.optJSONObject(id);
                if (o == null) continue;
                long at = o.optLong("at", 0L);
                if (at <= 0L) continue;
                String repeat = o.optString("repeat", "once");
                if (!"once".equals(repeat) && at < System.currentTimeMillis() - 1000L) {
                    long step = "weekly".equals(repeat) ? 7L * 86400000L : 86400000L;
                    while (at < System.currentTimeMillis()) at += step;
                    o.put("at", at);
                    map.put(id, o);
                }
                if (at >= System.currentTimeMillis()) {
                    setAlarm(ctx, id, o.optString("title", ctx.getString(R.string.reminder_title)), o.optString("body", ctx.getString(R.string.reminder_title)), repeat, at);
                }
            }
            prefs.edit().putString(KEY_LIST, map.toString()).apply();
        } catch (Throwable ignored) { }
    }

    private static void saveEntry(Context ctx, String id, JSONObject o) {
        try {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONObject map = new JSONObject(prefs.getString(KEY_LIST, "{}"));
            map.put(id, o);
            prefs.edit().putString(KEY_LIST, map.toString()).apply();
        } catch (Throwable ignored) { }
    }

    private static PendingIntent alarmIntent(Context ctx, String id) {
        Intent i = new Intent(ctx, ReminderReceiver.class);
        i.setAction(ACTION_REMINDER);
        i.putExtra("id", id);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, id.hashCode(), i, flags);
    }

    private static void setAlarm(Context ctx, String id, String title, String body, String repeat, long at) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            Intent i = new Intent(ctx, ReminderReceiver.class);
            i.setAction(ACTION_REMINDER);
            i.putExtra("id", id);
            i.putExtra("title", title);
            i.putExtra("body", body);
            i.putExtra("repeat", repeat);
            i.putExtra("at", at);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, id.hashCode(), i,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
            if (exact && Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (Build.VERSION.SDK_INT >= 23) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Throwable ignored) { }
    }

    static void showNotification(Context ctx, String id, String title, String body) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_ID, ctx.getString(R.string.reminder_channel_title), NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription(ctx.getString(R.string.reminder_channel_desc));
                nm.createNotificationChannel(ch);
            }
            Intent open = new Intent(ctx, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent pi = PendingIntent.getActivity(ctx, 9200, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(ctx, CHANNEL_ID);
            else b = new Notification.Builder(ctx);
            b.setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(title == null || title.isEmpty() ? ctx.getString(R.string.reminder_title) : title)
                    .setContentText(body == null ? "" : body)
                    .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                    .setAutoCancel(true)
                    .setContentIntent(pi);
            if (Build.VERSION.SDK_INT >= 21) b.setCategory(Notification.CATEGORY_REMINDER);
            Notification n = b.build();
            nm.notify((id == null ? "reminder" : id).hashCode(), n);
        } catch (Throwable ignored) { }
    }
}
