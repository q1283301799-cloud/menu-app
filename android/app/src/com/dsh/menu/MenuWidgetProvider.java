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

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        String raw = "{}";
        try {
            SharedPreferences prefs = context.getSharedPreferences(ReminderScheduler.PREFS, Context.MODE_PRIVATE);
            raw = prefs.getString(KEY_WIDGET, "{}");
        } catch (Throwable ignored) { }
        String title = "今日菜单";
        String line1 = "早：—";
        String line2 = "午：—";
        String line3 = "晚：—";
        try {
            JSONObject o = new JSONObject(raw);
            title = o.optString("title", title);
            line1 = o.optString("line1", line1);
            line2 = o.optString("line2", line2);
            line3 = o.optString("line3", line3);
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
            if (bodyId != 0) { views.setTextViewText(bodyId, line1 + "\n" + line2 + "\n" + line3); views.setOnClickPendingIntent(bodyId, pi); }
            if (hintId != 0) { views.setTextViewText(hintId, "点按打开菜单 App"); views.setOnClickPendingIntent(hintId, pi); }
            manager.updateAppWidget(id, views);
        }
    }
}
