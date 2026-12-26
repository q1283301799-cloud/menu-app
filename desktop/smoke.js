'use strict';
/* v3.167 桌面真实启动 smoke + 启动性能基线报告（由 --smoke-test 触发） */
function attachSmoke(win, ctx, startAt) {
  const wc = win.webContents;
  wc.once('did-finish-load', async () => {
    const report = { ok: false, at: new Date().toISOString(), platform: process.platform, version: ctx.APP_VERSION, didFinishLoadMs: Date.now() - startAt, page: null, error: '' };
    try {
      const expr = `(async()=>{
        const wait = ms => new Promise(r=>setTimeout(r,ms));
        for(let i=0;i<40 && (document.readyState!=='complete' || typeof window.__menuBootInit!=='function');i++) await wait(50);
        await wait(300);
        const nav = performance.getEntriesByType('navigation')[0];
        const paints = performance.getEntriesByType('paint') || [];
        const firstPaint = paints.find(x=>x.name==='first-contentful-paint') || paints[0] || null;
        return JSON.stringify({
          href: location.href, readyState: document.readyState,
          version: (window.AndroidBridge && AndroidBridge.getAppVersion) ? String(AndroidBridge.getAppVersion()) : '',
          nav: nav ? { domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), loadEventMs: Math.round(nav.loadEventEnd), transferSize: nav.transferSize || 0 } : null,
          firstPaintMs: firstPaint ? Math.round(firstPaint.startTime) : null,
          modules: { MenuMedia: typeof window.MenuMedia, MenuDraftExtras: typeof window.MenuDraftExtras, MenuDataHealth: typeof window.MenuDataHealth, MenuAppDeepLinks: typeof window.MenuAppDeepLinks, ReleaseSignature: typeof window.ReleaseSignature },
          hasState: typeof state === 'object' && !!(state && Array.isArray(state.dishes)),
          dishes: (typeof state === 'object' && state && Array.isArray(state.dishes)) ? state.dishes.length : 0,
          bootMs: Math.round(performance.now())
        });
      })()`;
      const raw = await wc.executeJavaScript(expr, true);
      report.page = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const mods = report.page && report.page.modules ? report.page.modules : {};
      if (!report.page || report.page.readyState !== 'complete') throw new Error('page not complete');
      if (!report.page.hasState) throw new Error('state missing');
      if (!['object'].includes(mods.MenuMedia) || !['object'].includes(mods.MenuDraftExtras) || !['object'].includes(mods.MenuDataHealth) || !['object'].includes(mods.MenuAppDeepLinks) || !['object'].includes(mods.ReleaseSignature)) {
        throw new Error('required modules missing: ' + JSON.stringify(mods));
      }
      report.ok = true;
    } catch (e) {
      report.error = String(e && e.message || e);
    }
    try {
      if (process.env.MENU_SMOKE_REPORT) ctx.fs.writeFileSync(process.env.MENU_SMOKE_REPORT, JSON.stringify(report, null, 2));
    } catch (_e) { /* ignore */ }
    console.log(report.ok ? 'DESKTOP_SMOKE_OK' : 'DESKTOP_SMOKE_FAIL');
    console.log('DESKTOP_SMOKE_REPORT ' + JSON.stringify(report));
    setTimeout(() => { try { ctx.app.quit(); } catch (_e) { /* ignore */ } }, 200);
  });
}
module.exports = { attachSmoke };