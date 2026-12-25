package com.dsh.menu;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class MenuWidgetProvider extends AppWidgetProvider {
    static final String KEY_WIDGET = "menu_widget_json";

    static void updateAll(Context context, String json) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(ReminderScheduler.PREFS, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_WIDGET, json == null ? "{}" : json).apply();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, MenuWidgetProvider.class));
            new MenuWidgetProvider().onUpdate(context, manager, ids);
        } catch (Throwable ignored) { }
    }

    static String clip(String s, int max) {
        if (s == null) return "";
        s = s.replace("\n", " ").replace("\r", " ").trim();
        if (max <= 1) return s;
        return s.length() > max ? s.substring(0, max - 1) + "…" : s;
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        String raw = "{}";
        try {
            SharedPreferences prefs = context.getSharedPreferences(ReminderScheduler.PREFS, Context.MODE_PRIVATE);
            raw = prefs.getString(KEY_WIDGET, "{}");
        } catch (Throwable ignored) { }
        String title = context.getString(R.string.widget_today_menu);
        String line1 = context.getString(R.string.widget_breakfast_empty);
        String line2 = context.getString(R.string.widget_lunch_empty);
        String line3 = context.getString(R.string.widget_dinner_empty);
        String line4 = "";
        try {
            JSONObject o = new JSONObject(raw);
            title = clip(o.optString("title", title), 28);
            line1 = clip(o.optString("line1", line1), 46);
            line2 = clip(o.optString("line2", line2), 46);
            line3 = clip(o.optString("line3", line3), 46);
            line4 = clip(o.optString("line4", o.optString("badge", "")), 46);
            if (line4.isEmpty()) {
                int ex = o.optInt("expired", 0), soon = o.optInt("expiring", 0);
                double left = o.optDouble("leftovers", 0);
                if (ex > 0 || soon > 0 || left > 0) {
                    line4 = clip((ex > 0 ? context.getString(R.string.widget_expired, ex) : "") + (soon > 0 ? context.getString(R.string.widget_expiring, soon) : "") +
                            context.getString(R.string.widget_leftovers, String.valueOf(Math.round(left * 10) / 10.0)), 46);
                }
            }
        } catch (Throwable ignored) { }
        for (int id : ids) {
            int layout = context.getResources().getIdentifier("widget_menu", "layout", context.getPackageName());
            if (layout == 0) continue;
            RemoteViews views = new RemoteViews(context.getPackageName(), layout);
            Intent open = new Intent(context, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(context, 0, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            int titleId = context.getResources().getIdentifier("widget_title", "id", context.getPackageName());
            int bodyId = context.getResources().getIdentifier("widget_body", "id", context.getPackageName());
            int hintId = context.getResources().getIdentifier("widget_hint", "id", context.getPackageName());
            if (titleId != 0) { views.setTextViewText(titleId, title); views.setOnClickPendingIntent(titleId, pi); }
            if (bodyId != 0) { String body = line1 + "\n" + line2 + "\n" + line3 + (line4.length() > 0 ? "\n" + line4 : ""); views.setTextViewText(bodyId, body); views.setOnClickPendingIntent(bodyId, pi); }
            if (hintId != 0) { views.setTextViewText(hintId, context.getString(R.string.widget_hint)); views.setOnClickPendingIntent(hintId, pi); }
            manager.updateAppWidget(id, views);
        }
    }
}
