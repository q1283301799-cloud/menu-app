// v3.177：读取共享 key 表 + 各语言译文数组，还原成 {en:{key:value}, ...}（与运行时合并结果一致）。
import fs from 'node:fs';
import path from 'node:path';

export const AUTO_I18N_LANGS = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];

export function readAutoI18nDicts(root) {
  const jsDir = path.join(root, 'android/app/assets/js');
  const out = {};
  const keysPath = path.join(jsDir, 'i18n-auto-keys.js');
  let keys = null;
  if (fs.existsSync(keysPath)) {
    const ktxt = fs.readFileSync(keysPath, 'utf8');
    const km = ktxt.match(/__menuAutoI18nKeys\s*=\s*(\[[\s\S]*\])\s*;/);
    if (km) keys = JSON.parse(km[1]);
  }
  if (Array.isArray(keys)) {
    for (const l of AUTO_I18N_LANGS) {
      const p = path.join(jsDir, 'i18n-auto-' + l + '.js');
      if (!fs.existsSync(p)) continue;
      const txt = fs.readFileSync(p, 'utf8');
      const m = txt.match(/__menuAutoI18nValues\(\s*["']([a-z]+)["']\s*,\s*(\[[\s\S]*\])\s*\)\s*;/);
      if (!m) continue;
      const vals = JSON.parse(m[2]);
      const d = {};
      for (let i = 0; i < keys.length; i++) {
        if (typeof vals[i] === 'string') d[keys[i]] = vals[i];
      }
      out[m[1]] = d;
    }
    return out;
  }
  // 兼容旧格式（每语言完整 key:value 对象）
  for (const l of AUTO_I18N_LANGS) {
    const p = path.join(jsDir, 'i18n-auto-' + l + '.js');
    if (!fs.existsSync(p)) continue;
    const txt = fs.readFileSync(p, 'utf8');
    const m = txt.match(/__menuMergeI18n\(\s*(\{[\s\S]*\})\s*\)\s*;/);
    if (!m) continue;
    const part = JSON.parse(m[1]);
    out[l] = part[l] || {};
  }
  return out;
}
