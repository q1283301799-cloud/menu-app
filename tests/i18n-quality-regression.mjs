#!/usr/bin/env node
// v3.157 多语言回归：按需加载、占位符一致、复数/长句截断风险、缺失 key 回退
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = rel => fs.readFileSync(path.join(root, 'android/app/assets/js', rel), 'utf8');
let fail = 0;
const ok = (name, cond, detail='') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + detail)); if (!cond) fail++; };

const LANGS = ['en','ja','ko','es','fr','de','ru'];
// v3.178：7 语言共享 i18n-auto-keys.js 中文 key 数组，语言文件只含译文数组
const keysText = js('i18n-auto-keys.js');
const keysMatch = keysText.match(/__menuAutoI18nKeys\s*=\s*(\[[\s\S]*\])\s*;/);
const autoKeys = keysMatch ? JSON.parse(keysMatch[1]) : [];
const dicts = {};
for (const l of LANGS) {
  let got = null;
  const win = { __menuMergeI18n: m => { got = m; }, __menuAutoI18nKeys: autoKeys };
  win.__menuAutoI18nValues = (lang, vals) => {
    const d = {};
    for (let i = 0; i < autoKeys.length; i++) if (typeof vals[i] === 'string') d[autoKeys[i]] = vals[i];
    win.__menuMergeI18n({ [lang]: d });
  };
  const ctx = { window: win };
  vm.createContext(ctx);
  vm.runInContext(js('i18n-auto-'+l+'.js'), ctx);
  dicts[l] = (got && got[l]) || {};
}
ok('共享中文 key 表可解析且 7 语言按索引还原', Array.isArray(autoKeys) && autoKeys.length >= 3000 && LANGS.every(l => Object.keys(dicts[l]).length > 2000), 'keys=' + autoKeys.length);
const baseKeys = Object.keys(dicts.ja).sort();
ok('7 语言字典均加载且非空', LANGS.every(l => Object.keys(dicts[l]).length > 2000), JSON.stringify(Object.fromEntries(LANGS.map(l => [l, Object.keys(dicts[l]).length]))));
ok('非英语 6 语言 key 集合一致', ['ja','ko','es','fr','de','ru'].every(l => { const ks = Object.keys(dicts[l]).sort(); return ks.length === baseKeys.length && ks.every((k,i) => k === baseKeys[i]); }));
ok('无空译文', LANGS.every(l => Object.values(dicts[l]).every(v => typeof v === 'string' && v.trim().length > 0)));

const ph = s => (String(s).match(/\{[^{}\s]+\}|%[sd]|%\(\w+\)s/g) || []).sort().join(',');
let phBad = 0, longBad = 0, cjkBad = 0;
for (const l of LANGS) for (const k of Object.keys(dicts[l])) {
  const v = dicts[l][k];
  if (ph(k) !== ph(v)) phBad++;
  if (/\n|\r/.test(v)) longBad++;
  if (l !== 'ja' && /[\u3040-\u30ff]/.test(v)) cjkBad++;
}
ok('占位符跨语言一致', phBad === 0, 'mismatch=' + phBad);
ok('译文不含换行破坏布局', longBad === 0, 'newline=' + longBad);
ok('日语以外语言无假名泄漏', cjkBad === 0, 'kana=' + cjkBad);

// 截断风险仅统计，阈值 600（长句需要人工校对）
const trunc = baseKeys.filter(k => !/^[\x00-\x7f]*$/.test(k) && String(k).length > 24 && String(dicts.en[k]).length > 180).length;
ok('截断风险长句数量受控', trunc <= 600, 'trunc=' + trunc);

// 人工校对与术语表
const overrides = JSON.parse(fs.readFileSync(path.join(root, 'i18n/manual-overrides.json'), 'utf8'));
const ovMap = overrides.overrides || overrides; const nOverride = Object.keys(ovMap).length;
const glossary = JSON.parse(fs.readFileSync(path.join(root, 'i18n/glossary.json'), 'utf8'));
const glossaryTerms = glossary.terms || glossary;
ok('人工校对覆盖 >= 100 条且术语表存在', nOverride >= 100 && Object.keys(glossaryTerms).length > 0, 'overrides=' + nOverride);

// 按需加载器行为：首屏不内联 7 语言，调用后按语言注入脚本
const loader = js('i18n-auto.js');
ok('i18n 入口保持轻量（<8KB）', Buffer.byteLength(loader) < 8192, 'bytes=' + Buffer.byteLength(loader));
let appended = null, wrote = '';
const lc = {
  window: {},
  document: {
    documentElement: {},
    createElement: () => ({ set src(v) { this._src = v; }, get src() { return this._src; } }),
    head: { appendChild: s => { appended = s; } },
    write: x => { wrote += x; }
  },
  localStorage: { getItem: () => null },
  navigator: { languages: ['zh-CN'], language: 'zh-CN' }
};
vm.createContext(lc);
vm.runInContext(loader, lc);
ok('默认中文不额外加载脚本', !wrote.includes('i18n-auto-'));
let called = '';
lc.window.__menuLoadAutoI18n('en', l => { called = l; });
ok('切换英文时先注入共享 key 表 i18n-auto-keys.js', !!appended && /i18n-auto-keys\.js/.test(appended.src), appended && appended.src);
lc.window.__menuAutoI18nKeys = ['保存'];
appended.onload();
ok('共享 key 表加载后注入 i18n-auto-en.js', !!appended && /i18n-auto-en\.js/.test(appended.src), appended && appended.src);
appended.onload();
ok('加载完成回调触发', called === 'en' && lc.window.__menuAutoI18nLoaded.en === true);

// 缺失 key 回退原文：直接执行 app-core 中的 i18nText
const core = fs.readFileSync(path.join(root, 'android/app/assets/js/app-core.js'), 'utf8');
const m = core.match(/function i18nText\(text\)\{[\s\S]*?\n\}/);
let missingOut = '', hitOut = '';
if (m) {
  const c = { appCfg: { lang: 'en' }, LANG_DICTS: { en: { '保存': 'Save' } }, EN: {} };
  vm.createContext(c);
  vm.runInContext(m[0], c);
  missingOut = c.i18nText('不存在的中文key');
  hitOut = c.i18nText('保存');
}
ok('缺失 key 回退中文原文，命中 key 返回译文', m && missingOut === '不存在的中文key' && hitOut === 'Save', JSON.stringify({missingOut, hitOut}));
if (fail) { console.error('i18n regression failed: ' + fail); process.exit(1); }
console.log('PASS i18n quality regression (' + LANGS.length + ' langs, ' + baseKeys.length + ' keys)');
