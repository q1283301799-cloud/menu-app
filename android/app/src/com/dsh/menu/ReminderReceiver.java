package com.dsh.menu;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            ReminderScheduler.rescheduleAll(context);
            return;
        }
        if (!ReminderScheduler.ACTION_REMINDER.equals(action)) return;
        String id = intent.getStringExtra("id");
        String title = intent.getStringExtra("title");
        String body = intent.getStringExtra("body");
        String repeat = intent.getStringExtra("repeat");
        long at = intent.getLongExtra("at", 0L);
        ReminderScheduler.showNotification(context, id, title, body);
        if ("daily".equals(repeat) || "weekly".equals(repeat)) {
            long step = "weekly".equals(repeat) ? 7L * 86400000L : 86400000L;
            long next = at + step;
            while (next <= System.currentTimeMillis()) next += step;
            try {
                JSONObject o = new JSONObject();
                o.put("id", id == null ? "" : id);
                o.put("title", title == null ? context.getString(R.string.reminder_title) : title);
                o.put("body", body == null ? "" : body);
                o.put("at", next);
                o.put("repeat", repeat);
                o.put("enabled", true);
                ReminderScheduler.schedule(context, o.toString());
            } catch (Throwable ignored) { }
        }
    }
}
