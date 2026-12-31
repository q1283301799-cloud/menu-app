package com.dsh.menu;

import java.util.Locale;

/** 播放器界面时间格式与 dp 换算工具（从 PlayerActivity 拆出）。 */
final class PlayerUiUtil {
    private PlayerUiUtil() {}

    static String formatTime(int millis) {
        int total = Math.max(0, millis / 1000);
        int hours = total / 3600;
        int minutes = (total % 3600) / 60;
        int seconds = total % 60;
        if (hours > 0) {
            return String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds);
        }
        return String.format(Locale.US, "%02d:%02d", minutes, seconds);
    }

    static int dp(PlayerActivity activity, int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
