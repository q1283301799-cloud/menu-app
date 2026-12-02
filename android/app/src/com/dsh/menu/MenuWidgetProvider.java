package com.dsh.menu;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public class MenuWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            int layout = context.getResources().getIdentifier("widget_menu", "layout", context.getPackageName());
            if (layout == 0) continue;
            RemoteViews views = new RemoteViews(context.getPackageName(), layout);
            Intent open = new Intent(context, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(context, 0, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            int titleId = context.getResources().getIdentifier("widget_title", "id", context.getPackageName());
            int hintId = context.getResources().getIdentifier("widget_hint", "id", context.getPackageName());
            if (titleId != 0) views.setOnClickPendingIntent(titleId, pi);
            if (hintId != 0) views.setOnClickPendingIntent(hintId, pi);
            manager.updateAppWidget(id, views);
        }
    }
}
