package com.dsh.menu;

import android.app.LocaleManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.LocaleList;

import java.util.Locale;

/** v3.180 拆分自 MainActivity：应用语言状态读取与 Android 13+ 应用级 Locale 设置。 */
final class NativeLocaleHelper {
    private NativeLocaleHelper() {}

    static String getState(MainActivity activity, SharedPreferences prefs) {
        try {
            org.json.JSONObject o = new org.json.JSONObject();
            o.put("saved", prefs.getString("selected_locale", ""));
            o.put("chosen", prefs.getBoolean("locale_chosen", false));
            o.put("followSystem", prefs.getBoolean("locale_follow_system", false));
            org.json.JSONArray system = new org.json.JSONArray();
            LocaleList list = LocaleList.getDefault();
            for (int i = 0; i < list.size(); i++) {
                Locale locale = list.get(i);
                if (locale != null) system.put(locale.toLanguageTag());
            }
            o.put("system", system);
            if (Build.VERSION.SDK_INT >= 33) {
                try {
                    LocaleManager lm = (LocaleManager) activity.getSystemService(Context.LOCALE_SERVICE);
                    if (lm != null) {
                        LocaleList app = lm.getApplicationLocales();
                        org.json.JSONArray appList = new org.json.JSONArray();
                        for (int i = 0; i < app.size(); i++) {
                            Locale locale = app.get(i);
                            if (locale != null) appList.put(locale.toLanguageTag());
                        }
                        o.put("appLocales", appList);
                    }
                } catch (Throwable ignored) { /* ignore */ }
            }
            return o.toString();
        } catch (Throwable e) {
            return "{\"saved\":\"\",\"chosen\":false,\"system\":[]}";
        }
    }

    static void setLocale(final MainActivity activity, SharedPreferences prefs, final String tag, final boolean followSystem) {
        try {
            prefs.edit()
                    .putString("selected_locale", tag == null ? "" : tag)
                    .putBoolean("locale_chosen", true)
                    .putBoolean("locale_follow_system", followSystem)
                    .commit();
            if (Build.VERSION.SDK_INT >= 33 && tag != null && !tag.isEmpty()) {
                activity.runOnUiThread(new Runnable() {
                    public void run() {
                        try {
                            LocaleManager lm = (LocaleManager) activity.getSystemService(Context.LOCALE_SERVICE);
                            if (lm != null) {
                                LocaleList locales = followSystem
                                        ? LocaleList.getEmptyLocaleList()
                                        : new LocaleList(Locale.forLanguageTag(tag));
                                lm.setApplicationLocales(locales);
                            }
                        } catch (Throwable ignored) { /* ignore */ }
                    }
                });
            }
        } catch (Throwable ignored) { /* ignore */ }
    }
}
