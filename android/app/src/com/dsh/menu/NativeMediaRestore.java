package com.dsh.menu;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * v3.143 原生媒体恢复事务：所有 restoreMediaFile / restoreImageFile 先写入临时目录，
 * commitMediaRestore 时逐文件备份旧文件并原子替换；任一步失败或应用中途被杀，
 * recoverPending/rollbackMediaRestore 都能把已经替换的文件恢复回原样。
 */
public class NativeMediaRestore {
    private final File mediaDir;
    private final File txnRoot;
    private final File stagingDir;
    private final File backupDir;
    private final File journalFile;
    private JSONObject journal;
    private boolean active = false;
    private boolean committing = false;

    public NativeMediaRestore(File mediaDir) {
        this.mediaDir = mediaDir;
        File parent = mediaDir != null ? mediaDir.getParentFile() : null;
        this.txnRoot = new File(parent != null ? parent : new File(System.getProperty("java.io.tmpdir")), "menu-restore-txn");
        this.stagingDir = new File(txnRoot, "staging");
        this.backupDir = new File(txnRoot, "backup");
        this.journalFile = new File(txnRoot, "journal.json");
        recoverPending();
    }

    public synchronized boolean isActive() {
        return active;
    }

    public synchronized boolean isCommitting() {
        return committing;
    }

    public synchronized boolean begin() {
        try {
            recoverPending();
            deleteTree(txnRoot);
            if (!stagingDir.mkdirs() && !stagingDir.isDirectory()) return false;
            if (!backupDir.mkdirs() && !backupDir.isDirectory()) return false;
            JSONObject j = new JSONObject();
            j.put("state", "active");
            j.put("createdAt", System.currentTimeMillis());
            j.put("entries", new JSONArray());
            writeJournal(j);
            journal = j;
            active = true;
            committing = false;
            return true;
        } catch (Throwable e) {
            active = false;
            committing = false;
            return false;
        }
    }

    /** 兼容旧调用：没有 begin 事务时直接写目标文件；事务中则写入 staging，原文件保持不动。 */
    public synchronized boolean restoreMedia(String folder, String name, String base64, boolean imageOnly) {
        try {
            String f = folder == null ? "images" : folder;
            if (imageOnly) f = "images";
            if (!f.matches("images|videos|audio|documents|pdfbooks/[A-Za-z0-9._-]{1,64}")) return false;
            String safe = new File(name == null ? "" : name).getName();
            if (safe.isEmpty() || !safe.matches("[A-Za-z0-9._-]+")) return false;
            byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
            int max = imageOnly ? 15 * 1024 * 1024 : 20 * 1024 * 1024;
            if (bytes.length <= 0 || bytes.length > max) return false;
            String rel = f + "/" + safe;
            File target = targetFile(rel);
            if (!active || committing) {
                if (active && committing) return false;
                return writeDirect(target, bytes);
            }
            JSONArray entries = journal.getJSONArray("entries");
            int idx = entries.length();
            File stage = new File(stagingDir, "f" + idx + ".bin");
            writeBytes(stage, bytes);
            JSONObject e = new JSONObject();
            e.put("target", rel);
            e.put("stage", stage.getName());
            e.put("existed", target.exists());
            e.put("backedUp", false);
            e.put("installed", false);
            entries.put(e);
            writeJournal(journal);
            return true;
        } catch (Throwable e) {
            return false;
        }
    }

    public synchronized boolean commit() {
        if (!active || journal == null) return false;
        committing = true;
        try {
            journal.put("state", "committing");
            writeJournal(journal);
            JSONArray entries = journal.getJSONArray("entries");
            for (int i = 0; i < entries.length(); i++) {
                JSONObject e = entries.getJSONObject(i);
                File target = targetFile(e.getString("target"));
                File stage = new File(stagingDir, e.getString("stage"));
                if (!stage.isFile()) throw new IOException("staging missing: " + stage.getName());
                File parent = target.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("mkdir failed");
                if (target.exists()) {
                    File bak = new File(backupDir, "b" + i + ".bin");
                    moveReplace(target, bak);
                    e.put("backedUp", true);
                    writeJournal(journal);
                }
                if (target.isDirectory()) throw new IOException("target is directory");
                moveReplace(stage, target);
                e.put("installed", true);
                writeJournal(journal);
            }
            journal.put("state", "committed");
            writeJournal(journal);
            committing = false;
            active = false;
            deleteTree(txnRoot);
            return true;
        } catch (Throwable err) {
            boolean rolled = false;
            try { rollbackJournal(journal); rolled = true; } catch(Throwable ignored){ /* ignore */ }
            committing = false;
            active = false;
            if (rolled) deleteTree(txnRoot);
            return false;
        }
    }

    public synchronized boolean rollback() {
        if (committing) return false;
        try {
            if (journal != null && journal.length() > 0) rollbackJournal(journal);
            journal = null;
            active = false;
            deleteTree(txnRoot);
            return true;
        } catch (Throwable e) {
            active = false;
            return false;
        }
    }

    /** 启动恢复：未提交/提交中断的事务按日志逆序回滚；已提交事务只清理残留临时目录。 */
    public synchronized void recoverPending() {
        try {
            if (!journalFile.isFile()) return;
            JSONObject j = readJournal();
            if (j == null) {
                deleteTree(txnRoot);
                return;
            }
            String state = j.optString("state", "");
            if ("committed".equals(state)) {
                deleteTree(txnRoot);
                return;
            }
            rollbackJournal(j);
            deleteTree(txnRoot);
        } catch (Throwable ignored) {
            try { deleteTree(txnRoot); } catch(Throwable ignored2){ /* ignore */ }
        }
        journal = null;
        active = false;
        committing = false;
    }

    private void rollbackJournal(JSONObject j) throws Exception {
        JSONArray entries = j.optJSONArray("entries");
        if (entries == null) return;
        for (int i = entries.length() - 1; i >= 0; i--) {
            JSONObject e = entries.getJSONObject(i);
            File target = targetFile(e.getString("target"));
            if (e.optBoolean("installed", false) && target.isFile()) {
                //noinspection ResultOfMethodCallIgnored
                target.delete();
            }
            if (e.optBoolean("backedUp", false)) {
                File bak = new File(backupDir, "b" + i + ".bin");
                if (bak.isFile()) {
                    File parent = target.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();
                    moveReplace(bak, target);
                }
            }
        }
    }

    private File targetFile(String rel) throws IOException {
        if (rel == null || rel.isEmpty() || rel.startsWith("/") || rel.contains("\\") || rel.contains("..")) {
            throw new IOException("invalid target");
        }
        String[] parts = rel.split("/");
        if (parts.length < 2) throw new IOException("invalid target depth");
        for (String p : parts) {
            if (!p.matches("[A-Za-z0-9._-]+")) throw new IOException("invalid target part");
        }
        if (!(parts[0].equals("images") || parts[0].equals("videos") || parts[0].equals("audio")
                || parts[0].equals("documents") || (parts[0].equals("pdfbooks") && parts.length >= 3 && parts[1].matches("[A-Za-z0-9._-]{1,64}")))) {
            throw new IOException("folder not allowed");
        }
        String root = mediaDir.getCanonicalPath();
        File out = new File(mediaDir, rel);
        String outCanon = out.getCanonicalPath();
        if (!outCanon.equals(root) && !outCanon.startsWith(root + File.separator)) {
            throw new IOException("target escapes media root");
        }
        return out;
    }

    private boolean writeDirect(File target, byte[] bytes) {
        try {
            File parent = target.getParentFile();
            if (parent != null && !parent.exists() && !parent.mkdirs()) return false;
            File tmp = new File(target.getParentFile(), "." + target.getName() + ".restore.tmp");
            writeBytes(tmp, bytes);
            moveReplace(tmp, target);
            return true;
        } catch (Throwable e) {
            return false;
        }
    }

    private static void writeBytes(File file, byte[] bytes) throws IOException {
        File parent = file.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("mkdir failed");
        try (FileOutputStream fos = new FileOutputStream(file)) {
            fos.write(bytes);
            fos.flush();
            try { fos.getFD().sync(); } catch(Throwable ignored){ /* ignore */ }
        }
    }

    private void writeJournal(JSONObject j) throws IOException {
        byte[] data = j.toString().getBytes(StandardCharsets.UTF_8);
        File tmp = new File(txnRoot, "journal.tmp");
        writeBytes(tmp, data);
        if (journalFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            journalFile.delete();
        }
        if (!tmp.renameTo(journalFile)) {
            writeBytes(journalFile, data);
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
        }
    }

    private JSONObject readJournal() {
        try (FileInputStream fis = new FileInputStream(journalFile)) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = fis.read(buf)) > 0) bos.write(buf, 0, n);
            return new JSONObject(new String(bos.toByteArray(), StandardCharsets.UTF_8));
        } catch (Throwable e) {
            return null;
        }
    }

    private static void moveReplace(File src, File dest) throws IOException {
        File parent = dest.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) throw new IOException("mkdir failed");
        if (dest.exists() && !dest.delete()) throw new IOException("cannot remove destination");
        if (src.renameTo(dest)) return;
        try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dest)) {
            byte[] buf = new byte[32768];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            out.flush();
        }
        if (!src.delete()) throw new IOException("cannot delete source");
    }

    private static void deleteTree(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) for (File c : children) deleteTree(c);
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }
}