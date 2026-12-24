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
const javaFiles = fs.readdirSync(javaDir).filter(f => f.endsWith('.java')).map(f => path.join(javaDir, f)).concat([path.join(tmp, 'NativeMediaActionsProbe.java')]);
javaFiles.pop();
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
