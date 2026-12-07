package cn.yuliang.finance.test;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashSet;
import java.util.Set;

public final class BalanceReminder extends BroadcastReceiver {
    static final int PERMISSION_REQUEST = 37;
    static final String DATE_EXTRA = "balance_reminder_date";
    private static final String FIRE = "cn.yuliang.finance.test.BALANCE_REMINDER";
    private static final String CHANNEL = "daily_balance";
    private static final int NOTIFICATION_ID = 37;
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("HH:mm", java.util.Locale.ROOT);

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("balance_reminder", Context.MODE_PRIVATE);
    }

    private static boolean allowed(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return manager.areNotificationsEnabled()
            && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE)
            && (Build.VERSION.SDK_INT < 33
                || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED);
    }

    static void schedule(Context context) { schedule(context, false); }

    static void schedule(Context context, boolean keepPending) {
        SharedPreferences settings = prefs(context);
        Intent intent = new Intent(context, BalanceReminder.class).setAction(FIRE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        int flags = PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pending = PendingIntent.getBroadcast(context, 0, intent, flags | PendingIntent.FLAG_NO_CREATE);
        if (!settings.getBoolean("enabled", false) || !allowed(context)) {
            if (pending != null) { alarms.cancel(pending); pending.cancel(); }
            return;
        }
        if (keepPending && pending != null) return;
        ZonedDateTime now = ZonedDateTime.now();
        LocalTime time = LocalTime.parse(settings.getString("time", "23:00"));
        ZonedDateTime next = now.toLocalDate().atTime(time).atZone(now.getZone());
        if (!next.isAfter(now)) next = now.toLocalDate().plusDays(1).atTime(time).atZone(now.getZone());
        PendingIntent alarm = PendingIntent.getBroadcast(context, 0,
            intent.putExtra(DATE_EXTRA, next.toLocalDate().toString()), flags | PendingIntent.FLAG_UPDATE_CURRENT);
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.toInstant().toEpochMilli(), alarm);
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (FIRE.equals(intent.getAction())) {
            String today = LocalDate.now().toString();
            SharedPreferences settings = prefs(context);
            Set<String> recorded = settings.getStringSet("recorded_dates", java.util.Collections.emptySet());
            if (settings.getBoolean("enabled", false) && allowed(context)
                && today.equals(intent.getStringExtra(DATE_EXTRA))
                && !recorded.contains(today) && !today.equals(settings.getString("last_notified", ""))) {
                notify(context, today);
                settings.edit().putString("last_notified", today).apply();
            }
        }
        schedule(context);
    }

    private static void createChannel(Context context) {
        context.getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL, "每日余额提醒", NotificationManager.IMPORTANCE_DEFAULT));
    }

    private static void notify(Context context, String date) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        createChannel(context);
        Intent open = new Intent(context, MainActivity.class).putExtra(DATE_EXTRA, date)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, 0, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        manager.notify(NOTIFICATION_ID, new Notification.Builder(context, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("今日余额待录").setContentText("点按录入当天实查的余额合计。")
            .setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(tap).setAutoCancel(true).build());
    }

    public static final class Bridge {
        private final MainActivity activity;

        Bridge(MainActivity activity) { this.activity = activity; }

        @JavascriptInterface public String status() throws JSONException {
            SharedPreferences settings = prefs(activity);
            return new JSONObject().put("enabled", settings.getBoolean("enabled", false))
                .put("time", settings.getString("time", "23:00")).put("allowed", allowed(activity)).toString();
        }

        @JavascriptInterface public void configure(boolean enabled, String time) {
            if (time == null || !time.matches("(?:[01][0-9]|2[0-3]):[0-5][0-9]")) return;
            activity.runOnUiThread(() -> {
                SharedPreferences settings = prefs(activity);
                boolean justEnabled = enabled && !settings.getBoolean("enabled", false);
                settings.edit().putBoolean("enabled", enabled)
                    .putString("time", LocalTime.parse(time).format(TIME)).apply();
                if (enabled) createChannel(activity);
                if (justEnabled && Build.VERSION.SDK_INT >= 33
                    && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, PERMISSION_REQUEST);
                }
                activity.refreshBalanceReminder();
            });
        }

        @JavascriptInterface public void openNotificationSettings() {
            activity.runOnUiThread(() -> {
                Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
                try {
                    activity.startActivity(intent);
                } catch (android.content.ActivityNotFoundException unavailable) {
                    activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        android.net.Uri.fromParts("package", activity.getPackageName(), null)));
                }
            });
        }

        @JavascriptInterface public boolean setRecordedDates(String serialized) {
            try {
                JSONArray values = new JSONArray(serialized);
                Set<String> dates = new HashSet<>();
                for (int i = 0; i < values.length(); i++) dates.add(LocalDate.parse(values.getString(i)).toString());
                return prefs(activity).edit().putStringSet("recorded_dates", dates).commit();
            } catch (JSONException | java.time.DateTimeException ignored) {
                return false;
            }
        }
    }
}
