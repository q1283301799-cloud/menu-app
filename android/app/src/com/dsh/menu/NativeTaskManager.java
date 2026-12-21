package com.dsh.menu;

import org.json.JSONArray;
import org.json.JSONObject;

import java.security.SecureRandom;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * v3.143 统一原生任务管理器：所有 AndroidBridge 异步任务使用 nt_<seq>_<bootId><time> 任务 ID。
 * v3.145 任务 ID 增量加入 SecureRandom 每次进程启动生成的 bootId，避免重启后 seq 归零造成的理论碰撞；
 * 超时由每个任务创建时的 timeoutMs 单独控制；10 分钟清理只删除已结束任务，不会误杀仍在运行的长任务（大文件上传/P2P）。
 */
public final class NativeTaskManager {
    public interface Listener {
        void onTaskFinished(String id, String type, boolean ok, String payload);
    }

    public static final class Task {
        public final String id;
        public final String type;
        public final long createdAt;
        public final long timeoutMs;
        public final long deadlineAt;
        public volatile String state = "running";
        public volatile String payload = "";
        public volatile long finishedAt = 0;
        private ScheduledFuture<?> timeoutFuture;

        Task(String id, String type, long timeoutMs) {
            this.id = id;
            this.type = type == null ? "task" : type;
            this.createdAt = System.currentTimeMillis();
            this.timeoutMs = Math.max(0L, timeoutMs);
            this.deadlineAt = timeoutMs > 0 ? createdAt + timeoutMs : 0L;
        }
    }

    private static final NativeTaskManager INSTANCE = new NativeTaskManager();
    private static final String BOOT_ID = newBootId();
    private final AtomicLong seq = new AtomicLong(0);
    private final ConcurrentHashMap<String, Task> tasks = new ConcurrentHashMap<>();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(new ThreadFactory() {
        @Override public Thread newThread(Runnable r) {
            Thread t = new Thread(r, "menu-native-task");
            t.setDaemon(true);
            return t;
        }
    });
    private volatile Listener listener;

    private NativeTaskManager() { }

    public static NativeTaskManager getInstance() { return INSTANCE; }

    public void setListener(Listener l) { listener = l; }

    private static String newBootId() {
        try {
            byte[] b = new byte[4];
            new SecureRandom().nextBytes(b);
            StringBuilder sb = new StringBuilder();
            for (byte x : b) sb.append(String.format("%02x", x & 0xff));
            return sb.toString();
        } catch (Throwable e) { return Long.toHexString(System.nanoTime()); }
    }

    public String startTask(String type, long timeoutMs) {
        cleanup();
        String id = "nt_" + seq.incrementAndGet() + "_" + BOOT_ID + Long.toHexString(System.currentTimeMillis());
        Task t = new Task(id, type, timeoutMs);
        tasks.put(id, t);
        if (t.timeoutMs > 0) {
            t.timeoutFuture = scheduler.schedule(new Runnable() {
                @Override public void run() {
                    if ("running".equals(t.state)) complete(id, false, "timeout");
                }
            }, t.timeoutMs, TimeUnit.MILLISECONDS);
        }
        return id;
    }

    public boolean complete(String id, boolean ok, String payload) {
        if (id == null || id.isEmpty()) return false;
        Task t = tasks.get(id);
        if (t == null || !"running".equals(t.state)) return false;
        synchronized (t) {
            if (!"running".equals(t.state)) return false;
            t.state = ok ? "done" : "failed";
            t.payload = payload == null ? "" : payload;
            t.finishedAt = System.currentTimeMillis();
            if (t.timeoutFuture != null) t.timeoutFuture.cancel(false);
        }
        Listener l = listener;
        if (l != null) {
            try { l.onTaskFinished(id, t.type, ok, t.payload); } catch(Throwable ignored){ /* ignore */ }
        }
        return true;
    }

    public boolean cancel(String id) {
        return complete(id, false, "cancelled");
    }

    public String getTaskJson(String id) {
        Task t = id == null ? null : tasks.get(id);
        if (t == null) return "{}";
        try { return toJson(t).toString(); } catch (Throwable e) { return "{}"; }
    }

    public String snapshotJson() {
        cleanup();
        try {
            JSONObject out = new JSONObject();
            out.put("ok", true);
            int running = 0, finished = 0;
            JSONArray arr = new JSONArray();
            for (Task t : tasks.values()) {
                if ("running".equals(t.state)) running++; else finished++;
                arr.put(toJson(t));
            }
            out.put("running", running);
            out.put("finished", finished);
            out.put("tasks", arr);
            return out.toString();
        } catch (Throwable e) {
            return "{\"ok\":false}";
        }
    }

    private JSONObject toJson(Task t) throws Exception {
        JSONObject o = new JSONObject();
        o.put("id", t.id);
        o.put("type", t.type);
        o.put("state", t.state);
        o.put("createdAt", t.createdAt);
        o.put("deadlineAt", t.deadlineAt);
        o.put("timeoutMs", t.timeoutMs);
        o.put("finishedAt", t.finishedAt);
        o.put("payload", t.payload);
        return o;
    }

    private void cleanup() {
        long cutoff = System.currentTimeMillis() - 10 * 60 * 1000L;
        Iterator<Map.Entry<String, Task>> it = tasks.entrySet().iterator();
        while (it.hasNext()) {
            Task t = it.next().getValue();
            if (!"running".equals(t.state) && t.finishedAt > 0 && t.finishedAt < cutoff) it.remove();
        }
    }
}