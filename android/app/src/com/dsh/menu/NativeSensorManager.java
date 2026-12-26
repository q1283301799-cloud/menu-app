package com.dsh.menu;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.util.Locale;

/** v3.162：从 MainActivity 拆出的指南针 / 海拔 / 气压计传感器管理（保持原有桥接回调协议）。 */
final class NativeSensorManager {
    private final MainActivity host;
    private Handler altitudeHandler;

    NativeSensorManager(MainActivity host) { this.host = host; }

    boolean hadRunning() { return compassRunning || altimeterRunning; }

    private Handler handler() {
        if (altitudeHandler == null) altitudeHandler = new Handler(Looper.getMainLooper());
        return altitudeHandler;
    }

    private SensorManager sensorManager;
    private Sensor accelerometer;
    private Sensor magnetometer;
    private final float[] gravityValues = new float[3];
    private final float[] magneticValues = new float[3];
    private boolean compassRunning = false;
    private long lastCompassNotify = 0;
    private LocationManager locationManager;
    private boolean altimeterRunning = false;
    private long altitudeStartAt = 0;
    private long altitudeLastFixAt = 0;
    private boolean altitudeFixed = false;
    private int altitudeSats = 0;
    private int altitudeSatsUsed = 0;
    private String altitudeProvider = "";
    private Runnable altitudeTicker = null;
    private GnssStatus.Callback gnssCallback = null;
    private Sensor pressureSensor = null;
    private final SensorEventListener pressureListener = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent event) {
            try {
                if (event.sensor.getType() == Sensor.TYPE_PRESSURE) {
                    host.notifyJs("onNativePressure", String.valueOf(event.values[0]), String.valueOf(System.currentTimeMillis()));
                }
            } catch (Throwable ignored) { /* ignore */ }
        }
        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) { }
    };

    private final SensorEventListener compassListener = new SensorEventListener() {
        private final float[] rotation = new float[9];
        private final float[] orientation = new float[3];

        public void onSensorChanged(SensorEvent event) {
            if (event.sensor.getType() == Sensor.TYPE_ACCELEROMETER) {
                for (int i = 0; i < 3; i++) gravityValues[i] = 0.8f * gravityValues[i] + 0.2f * event.values[i];
            } else if (event.sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) {
                for (int i = 0; i < 3; i++) magneticValues[i] = 0.8f * magneticValues[i] + 0.2f * event.values[i];
            }
            if (!SensorManager.getRotationMatrix(rotation, null, gravityValues, magneticValues)) return;
            SensorManager.getOrientation(rotation, orientation);
            float azimuth = (float) ((Math.toDegrees(orientation[0]) + 360) % 360);
            float pitch = (float) Math.toDegrees(orientation[1]);
            float roll = (float) Math.toDegrees(orientation[2]);
            long now = System.currentTimeMillis();
            if (now - lastCompassNotify < 120) return;
            lastCompassNotify = now;
            host.notifyJs("onNativeCompass", String.format(Locale.US, "%.1f", azimuth),
                    String.format(Locale.US, "%.1f", pitch),
                    String.format(Locale.US, "%.1f", roll));
        }

        public void onAccuracyChanged(Sensor sensor, int accuracy) {
            if (sensor != null && sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) {
                host.notifyJs("onNativeCompassAccuracy", String.valueOf(accuracy));
            }
        }
    };

    void startCompass() {
        try {
            if (sensorManager == null) sensorManager = (SensorManager) host.getSystemService(Context.SENSOR_SERVICE);
            if (accelerometer == null) accelerometer = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (magnetometer == null) magnetometer = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
            if (accelerometer == null || magnetometer == null) {
                host.notifyJs("onNativeCompassError", "设备没有加速度计或磁力计");
                return;
            }
            stopCompass();
            sensorManager.registerListener(compassListener, accelerometer, SensorManager.SENSOR_DELAY_UI);
            sensorManager.registerListener(compassListener, magnetometer, SensorManager.SENSOR_DELAY_UI);
            compassRunning = true;
        } catch (Throwable e) {
            host.notifyJs("onNativeCompassError", "指南针启动失败：" + (e.getMessage() == null ? "传感器不可用" : e.getMessage()));
        }
    }

    void stopCompass() {
        compassRunning = false;
        try {
            if (sensorManager != null) sensorManager.unregisterListener(compassListener);
        } catch (Throwable ignored) { /* ignore */ }
    }

    private final LocationListener altitudeListener = new LocationListener() {
        public void onLocationChanged(Location location) {
            sendAltitude(location);
        }
        public void onStatusChanged(String provider, int status, Bundle extras) { }
        public void onProviderEnabled(String provider) { }
        public void onProviderDisabled(String provider) { }
    };

    @SuppressLint("MissingPermission")
    void startAltimeter() {
        try {
            if (host.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
            if (locationManager == null) locationManager = (LocationManager) host.getSystemService(Context.LOCATION_SERVICE);
            if (locationManager == null) throw new IllegalStateException("定位服务不可用");
            boolean gps = false, network = false;
            try { gps = locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Throwable ignored) { /* ignore */ }
            try { network = locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER); } catch (Throwable ignored) { /* ignore */ }
            if (!gps && !network) {
                host.notifyJs("onNativeAltitudeError", "请开启 GPS 或网络定位");
                return;
            }
            stopAltimeter();
            altitudeStartAt = System.currentTimeMillis();
            altitudeFixed = false;
            altitudeLastFixAt = 0;
            altitudeSats = 0;
            altitudeSatsUsed = 0;
            altitudeProvider = "";
            Location best = bestLastKnownAltitude();
            if (best != null && best.hasAltitude()) sendAltitude(best);
            altimeterRunning = true;
            if (gps) {
                try { locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0, altitudeListener, Looper.getMainLooper()); } catch (Throwable ignored) { /* ignore */ }
                try {
                    locationManager.sendExtraCommand(LocationManager.GPS_PROVIDER, "force_xtra_injection", null);
                    locationManager.sendExtraCommand(LocationManager.GPS_PROVIDER, "force_time_injection", null);
                } catch (Throwable ignored) { /* ignore */ }
                if (Build.VERSION.SDK_INT >= 24) {
                    try {
                        gnssCallback = new GnssStatus.Callback() {
                            @Override
                            public void onSatelliteStatusChanged(GnssStatus status) {
                                try {
                                    altitudeSats = status.getSatelliteCount();
                                    int used = 0;
                                    for (int i = 0; i < altitudeSats; i++) {
                                        if (status.usedInFix(i)) used++;
                                    }
                                    altitudeSatsUsed = used;
                                    sendAltitudeStatus();
                                } catch (Throwable ignored) { /* ignore */ }
                            }
                        };
                        locationManager.registerGnssStatusCallback(gnssCallback, handler());
                    } catch (Throwable ignored) { gnssCallback = null; }
                }
            }
            if (network) {
                try { locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0, 0, altitudeListener, Looper.getMainLooper()); } catch (Throwable ignored) { /* ignore */ }
            }
            requestSingleAltitudeFix(gps ? LocationManager.GPS_PROVIDER : LocationManager.NETWORK_PROVIDER);
            startBarometer();
            altitudeTicker = new Runnable() {
                public void run() {
                    if (!altimeterRunning) return;
                    sendAltitudeStatus();
                    handler().postDelayed(this, 1000);
                }
            };
            handler().post(altitudeTicker);
            sendAltitudeStatus();
        } catch (SecurityException e) {
            host.notifyJs("onNativeAltitudeError", host.getString(R.string.native_no_location_permission));
        } catch (Throwable e) {
            host.notifyJs("onNativeAltitudeError", "高度仪启动失败：" + (e.getMessage() == null ? "定位不可用" : e.getMessage()));
        }
    }

    @SuppressLint("MissingPermission")
    private Location bestLastKnownAltitude() {
        try {
            Location best = null;
            String[] providers = new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER};
            for (String provider : providers) {
                try {
                    Location loc = locationManager.getLastKnownLocation(provider);
                    if (loc == null || !loc.hasAltitude()) continue;
                    if (System.currentTimeMillis() - loc.getTime() > 30L * 60 * 1000) continue;
                    if (best == null || loc.getTime() > best.getTime()) best = loc;
                } catch (Throwable ignored) { /* ignore */ }
            }
            return best;
        } catch (Throwable e) {
            return null;
        }
    }

    @SuppressLint("MissingPermission")
    private void requestSingleAltitudeFix(final String provider) {
        if (provider == null || locationManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 30) {
                locationManager.getCurrentLocation(provider, null, host.getMainExecutor(),
                        new java.util.function.Consumer<Location>() {
                            @Override
                            public void accept(Location location) {
                                if (location != null) sendAltitude(location);
                            }
                        });
            } else {
                locationManager.requestSingleUpdate(provider, altitudeListener, Looper.getMainLooper());
            }
        } catch (Throwable ignored) { /* ignore */ }
    }

    @SuppressLint("MissingPermission")
    void refreshAltitude() {
        try {
            if (locationManager == null) locationManager = (LocationManager) host.getSystemService(Context.LOCATION_SERVICE);
            if (locationManager == null) return;
            Location last = bestLastKnownAltitude();
            if (last != null) {
                sendAltitude(last);
                host.toast(host.getString(R.string.native_location_recent_read));
                return;
            }
            if (host.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                host.notifyJs("onNativeAltitudeError", host.getString(R.string.native_no_location_permission));
                return;
            }
            if (!altimeterRunning) {
                try { locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0, altitudeListener, Looper.getMainLooper()); } catch (Throwable ignored) { /* ignore */ }
            }
            requestSingleAltitudeFix(LocationManager.GPS_PROVIDER);
            host.notifyJs("onNativeAltitudeStatus", altitudeStatusJson());
            host.toast(host.getString(R.string.native_refreshing_gps_altitude));
        } catch (Throwable e) {
            host.notifyJs("onNativeAltitudeError", "刷新海拔失败");
        }
    }

    private String altitudeStatusJson() {
        try {
            long elapsed = altitudeStartAt > 0 ? Math.max(0, (System.currentTimeMillis() - altitudeStartAt) / 1000) : 0;
            int etaMin, etaMax;
            String hint;
            if (altitudeFixed) {
                etaMin = 0; etaMax = 0; hint = "已锁定海拔";
            } else if (altitudeLastFixAt > 0) {
                etaMin = 2; etaMax = 5; hint = "正在更新海拔";
            } else if (altitudeSats >= 6) {
                etaMin = 3; etaMax = 8; hint = "卫星信号良好，正在解算";
            } else if (altitudeSats >= 3) {
                etaMin = 8; etaMax = 20; hint = "已看到卫星，正在等待定位";
            } else if (altitudeSats >= 1) {
                etaMin = 15; etaMax = 40; hint = "卫星较少，请到开阔处";
            } else {
                etaMin = 15; etaMax = 60; hint = "正在搜索 GPS 卫星";
            }
            JSONObject o = new JSONObject();
            o.put("state", altitudeFixed ? "fixed" : "searching");
            o.put("elapsed", elapsed);
            o.put("sats", altitudeSats);
            o.put("used", altitudeSatsUsed);
            o.put("etaMin", etaMin);
            o.put("etaMax", etaMax);
            o.put("provider", altitudeProvider);
            o.put("hint", hint);
            return o.toString();
        } catch (Throwable e) {
            return "{}";
        }
    }

    private void sendAltitudeStatus() {
        try { host.notifyJs("onNativeAltitudeStatus", altitudeStatusJson()); } catch (Throwable ignored) { /* ignore */ }
    }

    private void sendAltitude(Location location) {
        if (location == null) return;
        sendLocationInfo(location);
        altitudeProvider = location.getProvider() == null ? "GPS" : location.getProvider();
        if (!location.hasAltitude()) {
            sendAltitudeStatus();
            return;
        }
        altitudeLastFixAt = System.currentTimeMillis();
        altitudeFixed = true;
        float accuracy = 0f;
        boolean accuracyValid = false;
        if (Build.VERSION.SDK_INT >= 26) {
            if (location.hasVerticalAccuracy()) { accuracy = Math.max(0f, location.getVerticalAccuracyMeters()); accuracyValid = true; }
        } else {
            if (location.hasAccuracy()) { accuracy = Math.max(0f, location.getAccuracy()); accuracyValid = true; }
        }
        long ts = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();
        host.notifyJs("onNativeAltitude",
                String.valueOf(location.getAltitude()),
                accuracyValid ? String.valueOf(accuracy) : "",
                altitudeProvider,
                String.valueOf(ts));
        sendAltitudeStatus();
    }

    private void startBarometer() {
        try {
            if (sensorManager == null) sensorManager = (SensorManager) host.getSystemService(Context.SENSOR_SERVICE);
            if (sensorManager == null) { host.notifyJs("onNativeBarometerStatus", "0"); return; }
            pressureSensor = sensorManager.getDefaultSensor(Sensor.TYPE_PRESSURE);
            if (pressureSensor == null) {
                host.notifyJs("onNativeBarometerStatus", "0");
                return;
            }
            sensorManager.registerListener(pressureListener, pressureSensor, SensorManager.SENSOR_DELAY_UI);
            host.notifyJs("onNativeBarometerStatus", "1");
        } catch (Throwable e) {
            host.notifyJs("onNativeBarometerStatus", "0");
        }
    }

    private void stopBarometer() {
        try {
            if (sensorManager != null) sensorManager.unregisterListener(pressureListener);
        } catch (Throwable ignored) { /* ignore */ }
        pressureSensor = null;
    }

    private void sendLocationInfo(Location location) {
        try {
            JSONObject o = new JSONObject();
            o.put("lat", location.getLatitude());
            o.put("lon", location.getLongitude());
            o.put("alt", location.hasAltitude() ? location.getAltitude() : 0);
            o.put("speed", location.hasSpeed() ? location.getSpeed() : 0);
            o.put("bearing", location.hasBearing() ? location.getBearing() : 0);
            o.put("accuracy", location.hasAccuracy() ? location.getAccuracy() : -1);
            o.put("provider", location.getProvider() == null ? "" : location.getProvider());
            o.put("time", location.getTime());
            host.notifyJs("onNativeLocationInfo", o.toString());
        } catch (Throwable ignored) { /* ignore */ }
    }

    void stopAltimeter() {
        altimeterRunning = false;
        altitudeFixed = false;
        altitudeStartAt = 0;
        stopBarometer();
        try {
            if (altitudeTicker != null) handler().removeCallbacks(altitudeTicker);
            altitudeTicker = null;
            if (locationManager != null) {
                locationManager.removeUpdates(altitudeListener);
                if (gnssCallback != null) {
                    locationManager.unregisterGnssStatusCallback(gnssCallback);
                    gnssCallback = null;
                }
            }
        } catch (Throwable ignored) { /* ignore */ }
    }
}
