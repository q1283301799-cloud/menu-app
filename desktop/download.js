/* Menu App Desktop v3.155：桌面更新包下载、进度回调与 SHA-256 校验模块 */
'use strict';
function createDownloadModule(ctx){
  const { fs, path, crypto } = ctx;
  async function downloadDesktopUpdate(args) {

      const url = String(args[0] || '');
      const rawName = path.basename(String(args[1] || 'MenuApp-update.exe'));
      const safe = rawName.replace(/[^A-Za-z0-9._-]/g, '_') || 'MenuApp-update.exe';
      if (!/^https:\/\//i.test(url) || !/\.exe$/i.test(safe)) return { ok: false, error: '更新地址无效' };
      const sha = String(args[2] || '').toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(sha)) return { ok: false, error: '缺少 SHA-256，已拒绝下载' };
      const dir = path.join(ctx.downloadsDir(), 'MenuApp-Updates');
      ctx.ensureDir(dir);
      const dest = path.join(dir, safe);
      const part = dest + '.part';
      let res;
      try { res = await fetch(url, { redirect: 'follow' }); }
      catch (e) { ctx.notifyJs('onNativeUpdateError', ['下载失败：' + (e.message || e)]); return { ok: false, error: e.message || String(e) }; }
      if (!res.ok || !res.body) { ctx.notifyJs('onNativeUpdateError', ['HTTP ' + res.status]); return { ok: false, error: 'HTTP ' + res.status }; }
      const total = Number(res.headers.get('content-length') || 0);
      const hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(part);
      const reader = res.body.getReader();
      let done = 0, lastPct = -1;
      try {
        for (;;) {
          const r = await reader.read();
          if (r.done) break;
          const chunk = Buffer.from(r.value);
          hash.update(chunk);
          if (!out.write(chunk)) await new Promise(r2 => out.once('drain', r2));
          done += chunk.length;
          const pct = total > 0 ? Math.floor(done * 100 / total) : -1;
          if (pct !== lastPct) { lastPct = pct; ctx.notifyJs('onNativeUpdateProgress', [String(pct), String(done), String(total)]); }
        }
        await new Promise((resolve, reject) => out.end(err => err ? reject(err) : resolve(undefined)));
      } catch (e) {
        try { out.destroy(); } catch (_) { /* 更新下载失败时保留原文件 */ }
        try { fs.unlinkSync(part); } catch (_) { /* 更新下载失败时保留原文件 */ }
        ctx.notifyJs('onNativeUpdateError', ['下载中断：' + (e.message || e)]);
        return { ok: false, error: e.message || String(e) };
      }
      const digest = hash.digest('hex');
      if (digest !== sha) {
        try { fs.unlinkSync(part); } catch (_) { /* 更新下载失败时保留原文件 */ }
        ctx.notifyJs('onNativeUpdateError', ['SHA-256 校验失败，已删除下载文件']);
        return { ok: false, error: 'SHA-256 mismatch' };
      }
      try { fs.renameSync(part, dest); } catch (_) { try { fs.copyFileSync(part, dest); fs.unlinkSync(part); } catch (_) { /* 更新下载失败时保留原文件 */ } }
      ctx.notifyJs('onNativeUpdateProgress', ['100', String(done), String(total || done), 'verified']);
      await new Promise(r => setTimeout(r, 120));
      ctx.notifyJs('onNativeDesktopUpdateReady', [dest, safe]);
      return { ok: true, path: dest, name: safe, sha256: digest };
  }
  return { downloadDesktopUpdate };
}
module.exports = createDownloadModule;
