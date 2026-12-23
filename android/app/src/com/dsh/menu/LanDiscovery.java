package com.dsh.menu;

import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 局域网同步的自动发现（UDP 广播，固定端口）：
 * 主机在开启局域网同步时同时起应答线程；客户端发送探测包并收集应答，返回同网段内正在提供同步服务的主机列表。
 * 只交换设备名/IP/端口，不传输任何同步数据；同步请求仍需 X-Menu-Token 校验。
 */
public class LanDiscovery {
    public static final int DISCOVERY_PORT = 47821;
    public static final String PREFIX = "MENUAPP_LAN_DISCOVER_V1";

    private static volatile DatagramSocket announceSocket;
    private static volatile Thread announceThread;
    private static volatile boolean announceRunning = false;

    private LanDiscovery() { }

    public static synchronized void startAnnounce(final String ip, final int httpPort) {
        stopAnnounce();
        try {
            DatagramSocket sock = new DatagramSocket(null);
            sock.setReuseAddress(true);
            sock.setBroadcast(true);
            sock.bind(new InetSocketAddress(DISCOVERY_PORT));
            sock.setSoTimeout(1200);
            announceSocket = sock;
            announceRunning = true;
            final String model = Build.MODEL == null ? "Android" : Build.MODEL;
            announceThread = new Thread(new Runnable() {
                public void run() { announceLoop(sock, ip, httpPort, model); }
            }, "menu-lan-discover");
            announceThread.setDaemon(true);
            announceThread.start();
        } catch (Throwable e) {
            /* 端口被占用或网络受限时静默降级：手动输入 IP/端口仍然可用 */
            try { stopAnnounce(); } catch (Throwable ignored) { /* ignore */ }
        }
    }

    public static synchronized void stopAnnounce() {
        announceRunning = false;
        DatagramSocket s = announceSocket;
        announceSocket = null;
        announceThread = null;
        try { if (s != null) s.close(); } catch (Throwable ignored) { /* ignore */ }
    }

    private static void announceLoop(DatagramSocket sock, String ip, int httpPort, String model) {
        byte[] buf = new byte[1024];
        while (announceRunning) {
            try {
                DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                sock.receive(pkt);
                String msg = new String(pkt.getData(), pkt.getOffset(), pkt.getLength(), StandardCharsets.UTF_8).trim();
                if (!msg.startsWith(PREFIX)) continue;
                String nonce = "";
                int colon = msg.indexOf(':');
                if (colon > 0 && colon + 1 < msg.length()) nonce = msg.substring(colon + 1).trim();
                JSONObject reply = new JSONObject();
                reply.put("app", "menu-app");
                reply.put("v", 1);
                reply.put("name", model);
                reply.put("ip", ip == null ? "" : ip);
                reply.put("port", httpPort);
                reply.put("nonce", nonce);
                byte[] out = reply.toString().getBytes(StandardCharsets.UTF_8);
                DatagramPacket resp = new DatagramPacket(out, out.length, pkt.getAddress(), pkt.getPort());
                sock.send(resp);
            } catch (Throwable ignored) {
                if (!announceRunning) return;
            }
        }
    }

    /** 阻塞式发现，最多等待 timeoutMs 毫秒；应在后台线程调用。 */
    public static String discover(int timeoutMs) {
        int wait = Math.max(600, Math.min(6000, timeoutMs));
        DatagramSocket sock = null;
        try {
            sock = new DatagramSocket();
            sock.setSoTimeout(220);
            sock.setBroadcast(true);
            String nonce = Long.toHexString(System.nanoTime());
            byte[] req = (PREFIX + ":" + nonce).getBytes(StandardCharsets.UTF_8);
            for (InetAddress target : broadcastTargets()) {
                try {
                    sock.send(new DatagramPacket(req, req.length, target, DISCOVERY_PORT));
                } catch (Throwable ignored) { /* ignore */ }
            }
            long deadline = System.currentTimeMillis() + wait;
            byte[] buf = new byte[2048];
            Map<String, JSONObject> found = new LinkedHashMap<>();
            while (System.currentTimeMillis() < deadline) {
                try {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    sock.receive(pkt);
                    String text = new String(pkt.getData(), pkt.getOffset(), pkt.getLength(), StandardCharsets.UTF_8);
                    JSONObject o = new JSONObject(text);
                    if (!"menu-app".equals(o.optString("app"))) continue;
                    String hostNonce = o.optString("nonce", "");
                    if (!hostNonce.isEmpty() && !hostNonce.equals(nonce)) continue;
                    int port = o.optInt("port", 0);
                    if (port <= 0 || port > 65535) continue;
                    String ip = o.optString("ip", "");
                    if (ip.isEmpty()) ip = pkt.getAddress().getHostAddress();
                    String key = ip + ":" + port;
                    if (found.containsKey(key)) continue;
                    JSONObject item = new JSONObject();
                    item.put("name", o.optString("name", "Android"));
                    item.put("ip", ip);
                    item.put("port", port);
                    found.put(key, item);
                } catch (Throwable ignored) { /* ignore */ }
            }
            JSONArray arr = new JSONArray();
            for (JSONObject item : found.values()) arr.put(item);
            JSONObject out = new JSONObject();
            out.put("ok", true);
            out.put("hosts", arr);
            return out.toString();
        } catch (Throwable e) {
            JSONObject out = new JSONObject();
            try {
                out.put("ok", false);
                out.put("error", String.valueOf(e.getMessage()));
            } catch (Throwable ignored) { /* ignore */ }
            return out.toString();
        } finally {
            try { if (sock != null) sock.close(); } catch (Throwable ignored) { /* ignore */ }
        }
    }

    private static List<InetAddress> broadcastTargets() {
        List<InetAddress> list = new ArrayList<>();
        try { list.add(InetAddress.getByName("255.255.255.255")); } catch (Throwable ignored) { /* ignore */ }
        try {
            Enumeration<NetworkInterface> nets = NetworkInterface.getNetworkInterfaces();
            for (NetworkInterface net : Collections.list(nets)) {
                if (net == null || !net.isUp() || net.isLoopback()) continue;
                for (InterfaceAddress ia : net.getInterfaceAddresses()) {
                    InetAddress b = ia == null ? null : ia.getBroadcast();
                    if (b instanceof Inet4Address && !list.contains(b)) list.add(b);
                }
            }
        } catch (Throwable ignored) { /* ignore */ }
        return list;
    }
}