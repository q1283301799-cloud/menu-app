/* Menu App Desktop v3.155：更新清单与外部营养 JSON 拉取（域名白名单）模块 */
'use strict';
function createUpdateModule(ctx){
  const { APP_VERSION } = ctx;
  async function fetchUpdateJson(args) {
    const url = String(args[0] || '');
    try {
      const r = await ctx.fetchChecked(url, ['api.github.com', 'github.com', 'raw.githubusercontent.com', 'gh-proxy.com', 'ghproxy.net'], { 'User-Agent': 'MenuApp-Desktop/' + APP_VERSION, 'Accept': 'application/vnd.github+json' });
      ctx.notifyJs('onNativeUpdateJson', [url, r.ok ? '1' : '0', r.ok ? r.body : '']);
    } catch (e) { ctx.notifyJs('onNativeUpdateJson', [url, '0', e.message || '网络失败']); }
    return true;
  }
  async function fetchExternalJson(args) {
    const url = String(args[0] || '');
    try {
      const r = await ctx.fetchChecked(url, ['world.openfoodfacts.org', 'api.openfoodfacts.org', 'www.themealdb.com', 'themealdb.com', 'api.github.com'], { 'User-Agent': 'MenuApp-Desktop/' + APP_VERSION, 'Accept': 'application/json' });
      ctx.notifyJs('onNativeExternalJson', [url, r.ok ? '1' : '0', r.ok ? r.body : '']);
    } catch (e) { ctx.notifyJs('onNativeExternalJson', [url, '0', e.message || '网络失败']); }
    return true;
  }
  return { fetchUpdateJson, fetchExternalJson };
}
module.exports = createUpdateModule;
