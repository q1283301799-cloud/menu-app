#!/usr/bin/env node
// v3.157 NativeMediaActions 行为回归：纯文件辅助 + 路径解析/越界防护（真实 Java 编译执行）
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0; const ok = (n,c,d='') => { console.log((c?'PASS ':'FAIL ')+n+(c?'':' :: '+d)); if(!c) fail++; };
const src = fs.readFileSync(path.join(root, 'android/app/src/com/dsh/menu/MainActivity.java'), 'utf8');
ok('MainActivity 委托 mediaActions 且无旧实现残留', (src.match(/mediaActions\(\)\./g) || []).length >= 10 && !/private String sanitizeFolder\(/.test(src) && !/private void clearCacheInternal\(/.test(src));
const candidates = [process.env.JAVA_HOME && path.join(process.env.JAVA_HOME, 'bin/javac'), '/home/user/Doubao/chats/3936918393536770/MenuApp/android/tools/jdk_tmp/jdk-17.0.2/bin/javac', '/usr/lib/jvm/default-java/bin/javac'].filter(Boolean);
let javac = candidates.find(p => fs.existsSync(p)) || '';
if (!javac) { try { javac = execFileSync('which', ['javac'], { encoding: 'utf8' }).trim(); } catch (_) {} }
const jarCandidates = [process.env.ANDROID_HOME && path.join(process.env.ANDROID_HOME, 'platforms/android-35/android.jar'), '/home/user/Doubao/chats/3936918393536770/MenuApp/android/tools/pf_tmp/android-35/android.jar', '/usr/local/lib/android/sdk/platforms/android-35/android.jar'].filter(Boolean);
const androidJar = jarCandidates.find(p => fs.existsSync(p)) || '';
if (!javac || !androidJar) { console.log('SKIP NativeMediaActions JVM test (缺少 javac 或 android-35 android.jar)'); process.exit(fail ? 1 : 0); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nma-'));
const out = path.join(tmp, 'classes'); fs.mkdirSync(out);
const javaDir = path.join(root, 'android/app/src/com/dsh/menu');
const javaFiles = fs.readdirSync(javaDir).filter(f => f.endsWith('.java')).map(f => path.join(javaDir, f));
// 手工 javac 不经过 aapt2，生成 R.string 存根以模拟 aapt2 link --java 的产物
const stringsXml = fs.readFileSync(path.join(root, 'android/app/res/values/strings.xml'), 'utf8');
const stringKeys = [...stringsXml.matchAll(/<string\s+name="([^"]+)"/g)].map(m => m[1]);
const rDir = path.join(tmp, 'com/dsh/menu'); fs.mkdirSync(rDir, { recursive: true });
fs.writeFileSync(path.join(rDir, 'R.java'), 'package com.dsh.menu;\npublic final class R { public static final class string {\n' + stringKeys.map((k, i) => `public static final int ${k} = ${0x7f100000 + i};`).join('\n') + '\n} }\n');
javaFiles.push(path.join(rDir, 'R.java'));
const probe = `package com.dsh.menu;
import java.io.File;
import sun.misc.Unsafe;
public class NativeMediaActionsProbe {
  static int fail = 0;
  static void check(String n, boolean ok, String detail){ System.out.println((ok?"PASS ":"FAIL ")+n+(ok?"":" :: "+detail)); if(!ok) fail++; }
  public static void main(String[] a) throws Exception {
    Unsafe u; java.lang.reflect.Field f = Unsafe.class.getDeclaredField("theUnsafe"); f.setAccessible(true); u = (Unsafe)f.get(null);
    MainActivity host = (MainActivity)u.allocateInstance(MainActivity.class);
    File media = new File(a[0], "media"), images = new File(media, "images"); images.mkdirs();
    host.mediaDir = media; host.imagesDir = images;
    NativeMediaActions m = new NativeMediaActions(host);
    check("imageExtension jpeg normalizes to jpg", ".jpg".equals(m.imageExtension("A.JPEG", null)), m.imageExtension("A.JPEG", null));
    check("imageExtension png by name", ".png".equals(m.imageExtension("x.PNG", null)), m.imageExtension("x.PNG", null));
    check("imageExtension webp by mime", ".webp".equals(m.imageExtension("blob", "image/webp")), m.imageExtension("blob", "image/webp"));
    check("imageExtension default jpg", ".jpg".equals(m.imageExtension(null, null)), m.imageExtension(null, null));
    check("extensionOf lowercases", ".pdf".equals(m.extensionOf("A.PDF")), m.extensionOf("A.PDF"));
    check("extensionOf null fallback", ".jpg".equals(m.extensionOf(null)), m.extensionOf(null));
    String sf = m.sanitizeFolder(" a/b:c*.. "); check("sanitizeFolder replaces illegal chars and ..", !sf.contains("/") && !sf.contains(":") && !sf.contains("*") && !sf.contains(".."), sf);
    check("sanitizeFolder caps 60 chars", m.sanitizeFolder("x".repeat(100)).length() == 60, String.valueOf(m.sanitizeFolder("x".repeat(100)).length()));
    check("sanitizeMemoName adds .txt", "note.txt".equals(m.sanitizeMemoName("note")), m.sanitizeMemoName("note"));
    check("sanitizeMemoName keeps .md", "note.md".equals(m.sanitizeMemoName("note.md")), m.sanitizeMemoName("note.md"));
    File resolved = m.resolveImage("http://127.0.0.1:1/media/images/a%20b.jpg");
    check("resolveImage decodes and resolves under images", resolved != null && resolved.getPath().endsWith("images/a b.jpg"), String.valueOf(resolved));
    check("resolveImage rejects traversal", m.resolveImage("http://x/media/images/../secret.txt") == null, "not null");
    check("relativeToMedia returns posix relative", "images/a b.jpg".equals(m.relativeToMedia(resolved)), m.relativeToMedia(resolved));
    NativeFontManager fm = new NativeFontManager(host);
    check("fontExtension ttf/otf/woff2/woff/empty", "ttf".equals(fm.fontExtension("A.TTF")) && "otf".equals(fm.fontExtension("b.Otf")) && "woff2".equals(fm.fontExtension("c.woff2")) && "woff".equals(fm.fontExtension("d.WOFF")) && "".equals(fm.fontExtension("bad.exe")) && "".equals(fm.fontExtension(null)), fm.fontExtension("A.TTF"));
    NativeSensorManager sm = new NativeSensorManager(host);
    check("NativeSensorManager extracted and initially idle", !sm.hadRunning(), "running");
    File legacyMedia = new File(a[0], "legacy-media");
    File legacyMemos = new File(a[0], "legacy-memos");
    new File(legacyMedia, "images").mkdirs();
    new File(legacyMedia, "imported-music").mkdirs();
    new File(legacyMedia, "images/old.jpg").createNewFile();
    new File(legacyMedia, "oldvideo.mp4").createNewFile();
    new File(legacyMedia, "imported-music/song.mp3").createNewFile();
    legacyMemos.mkdirs();
    new File(legacyMemos, "note.txt").createNewFile();
    NativeStorageLayout layout = new NativeStorageLayout(new File(a[0], "menu-app"), legacyMedia, legacyMemos);
    check("unified root has categorized folders", layout.imagesDir.isDirectory() && layout.videosDir.isDirectory() && layout.recipesDir.isDirectory() && layout.memosDir.isDirectory() && layout.downloadsDir.isDirectory() && layout.backupsDir.isDirectory() && layout.exportsDir.isDirectory() && layout.musicDir.isDirectory(), "missing dirs");
    check("legacy image migrated to images/", new File(layout.imagesDir, "old.jpg").isFile(), "old.jpg");
    check("legacy root video migrated to videos/", new File(layout.videosDir, "oldvideo.mp4").isFile(), "oldvideo.mp4");
    check("legacy imported-music migrated to music/", new File(layout.musicDir, "song.mp3").isFile(), "song.mp3");
    check("legacy memo migrated to memos/", new File(layout.memosDir, "note.txt").isFile(), "note.txt");
    check("folderFor videos maps to videosDir", layout.folderFor("videos") == layout.videosDir, String.valueOf(layout.folderFor("videos")));
    check("recipe export routes to recipesDir", layout.defaultDirForSaveKind("export", "菜品库_2026.json") == layout.recipesDir, "recipe dir");
    check("generic export routes to exportsDir", layout.defaultDirForSaveKind("export", "日志.txt") == layout.exportsDir, "export dir");
    check("download kind routes to downloadsDir", layout.defaultDirForSaveKind("download", "a.zip") == layout.downloadsDir, "download dir");
    check("v3.166 second-level dirs created", layout.imagesRecipesDir.isDirectory() && layout.imagesDiaryDir.isDirectory() && layout.imagesWallDir.isDirectory() && layout.imagesDraftsDir.isDirectory() && layout.imagesTrashDir.isDirectory() && layout.imagesThumbsDir.isDirectory() && layout.videosRecipesDir.isDirectory() && layout.videosTrashDir.isDirectory() && layout.backupsAutoDir.isDirectory() && layout.backupsManualDir.isDirectory() && layout.trashDir.isDirectory(), "missing subdirs");
    check("v3.166 trash kind maps to trashDir", layout.folderFor("trash") == layout.trashDir, String.valueOf(layout.folderFor("trash")));
    check("v3.166 migration counters recorded", layout.migratedCount >= 4 && layout.migrationAttempted, "moved=" + layout.migratedCount);
    String mf = new String(java.nio.file.Files.readAllBytes(new File(layout.rootDir, "manifest.json").toPath()), "UTF-8");
    check("v3.166 manifest schemaVersion/root/categories", mf.contains("\\\"schemaVersion\\\": 2") && mf.contains("\\\"root\\\": \\\"menu-app\\\"") && mf.contains("\\\"trash\\\"") && mf.contains("\\\"images/wall\\\"") && mf.contains("\\\"moved\\\": " + layout.migratedCount), mf);
    boolean travRej = false;
    try { NativeStorageBrowser.sanitizeRel("../secret"); } catch (java.io.IOException e) { travRej = true; }
    check("v3.166 sanitizeRel rejects traversal", travRej, "not rejected");
    boolean nameRej = false;
    try { NativeStorageBrowser.safeName("a/b.jpg"); } catch (java.io.IOException e) { nameRej = true; }
    check("v3.166 safeName rejects path separators", nameRej, "not rejected");
    check("v3.166 safeName accepts normal unicode name", "菜品 1.jpg".equals(NativeStorageBrowser.safeName("菜品 1.jpg")), "unicode");
    check("v3.166 inside rejects outside path", !NativeStorageBrowser.inside(layout.imagesDir, new File(a[0], "outside.jpg")), "inside");
    check("v3.166 NativeDeepLinks parses tab + target", "#settings/data/mediaHub".equals(NativeDeepLinks.settingsHashFromUri("menuapp://settings/data/mediaHub")), NativeDeepLinks.settingsHashFromUri("menuapp://settings/data/mediaHub"));
    check("v3.166 NativeDeepLinks defaults to general", "#settings/general".equals(NativeDeepLinks.settingsHashFromUri("menuapp://settings")), NativeDeepLinks.settingsHashFromUri("menuapp://settings"));
    check("v3.166 NativeDeepLinks rejects unknown tab/target/traversal", "".equals(NativeDeepLinks.settingsHashFromUri("menuapp://settings/nope/x")) && "".equals(NativeDeepLinks.settingsHashFromUri("menuapp://settings/data/a/b")) && "".equals(NativeDeepLinks.settingsHashFromUri("menuapp://settings/data/..%2Fx")) && "".equals(NativeDeepLinks.settingsHashFromUri("https://settings/data/x")) && "".equals(NativeDeepLinks.settingsHashFromUri("")) && "".equals(NativeDeepLinks.settingsHashFromUri(null)), "reject");
    check("v3.166 NativeDeepLinks null intent safe", "".equals(NativeDeepLinks.settingsHashFromIntent(null)), "null");
    check("v3.166 NativeDeepLinks content hash recipe/draft/trash", "#recipe/d_abc-1".equals(NativeDeepLinks.contentHashFromUri("menuapp://recipe/d_abc-1")) && "#draft/dr_123".equals(NativeDeepLinks.contentHashFromUri("menuapp://draft/dr_123")) && "#trash".equals(NativeDeepLinks.contentHashFromUri("menuapp://trash")) && "#trash".equals(NativeDeepLinks.contentHashFromUri("menuapp://trash/")), "content");
    check("v3.166 NativeDeepLinks rejects query/fragment/userinfo and unsafe content ids", "".equals(NativeDeepLinks.contentHashFromUri("menuapp://recipe/a?token=1")) && "".equals(NativeDeepLinks.settingsHashFromUri("menuapp://settings/data/x?y=1")) && "".equals(NativeDeepLinks.contentHashFromUri("menuapp://draft/a#frag")) && "".equals(NativeDeepLinks.contentHashFromUri("menuapp://recipe/a/b")) && "".equals(NativeDeepLinks.contentHashFromUri("menuapp://recipe/..%2Fx")) && "".equals(NativeDeepLinks.contentHashFromUri("menuapp://trash/x")) && "".equals(NativeDeepLinks.contentHashFromUri("menuapp://recipe/%2e%2e")) && "".equals(NativeDeepLinks.contentHashFromUri("menuapp://user@recipe/a")), "reject");
    check("v3.166 NativeDeepLinks combined hash + intent safe", "#recipe/r1".equals(NativeDeepLinks.hashFromUri("menuapp://recipe/r1")) && "#settings/general".equals(NativeDeepLinks.hashFromUri("menuapp://settings")) && "".equals(NativeDeepLinks.hashFromUri("https://recipe/r1")) && "".equals(NativeDeepLinks.appHashFromIntent(null)) && "".equals(NativeDeepLinks.contentHashFromIntent(null)), "hash");
    if (fail > 0) System.exit(1);
  }
}`;
fs.writeFileSync(path.join(tmp, 'NativeMediaActionsProbe.java'), probe);
try {
  const cp = [androidJar, path.join(root, 'android/libs/libtorrent4j-2.1.0-39.jar'), path.join(root, 'android/libs/zxing-core-3.5.3.jar')].join(':');
  execFileSync(javac, ['-encoding', 'UTF-8', '-source', '8', '-target', '8', '-nowarn', '-cp', cp, '-d', out].concat(javaFiles).concat([path.join(tmp, 'NativeMediaActionsProbe.java')]), { stdio: 'pipe' });
  const javaBin = path.join(path.dirname(javac), 'java');
  const res = execFileSync(javaBin, ['-cp', out + ':' + cp, 'com.dsh.menu.NativeMediaActionsProbe', tmp], { encoding: 'utf8' });
  process.stdout.write(res);
  if (/^FAIL/m.test(res)) fail++;
} catch (e) { console.error(String(e.stderr || e)); fail++; }
fs.rmSync(tmp, { recursive: true, force: true });
if (fail) { console.error('NativeMediaActions tests failed'); process.exit(1); }
console.log('PASS NativeMediaActions behavior + compilation');
