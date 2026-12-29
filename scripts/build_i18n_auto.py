#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Menu App v3.150 — 生成补全多语言所需的 i18n-auto.js（机器翻译初稿，核心页面保留人工校对）。

从 index.html / app-core.js / assets/js 中静态提取全部中文文案 key，按语言翻译后生成 android/app/assets/js/i18n-auto.js。
v3.150 实际使用本地离线翻译模型产出缓存后，通过 `--from-cache --cache <缓存文件>` 生成（不联网）；默认的在线 MyMemory 路径仅作备用。

说明：
- 这是构建期工具，不参与 App 运行时；App 运行时完全离线。
- 翻译结果为机器翻译初稿，用于消除深层页面中文残留；英文基础字典与核心导航仍保留人工校对词条（自动字典只补齐缺失 key）。
- 支持 --cache 指定缓存文件，断点续跑；可用 --langs en,ja 限制语言。
"""
import argparse
import json
import os
import re
import sys
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import i18n_audit as audit  # noqa: E402

LANGS = ['en', 'ja', 'ko', 'es', 'fr', 'de', 'ru']
PH_RE = re.compile(r'\{[A-Za-z0-9_]+\}|\{\{[^}]+\}\}|%(?:\d+\$)?[sd]|\$\{[^}]+\}')

def normalize_placeholders(src, dst):
    ph = set(PH_RE.findall(src))
    for p in ph:
        name = p.strip('{}')
        dst = re.sub(r'\{' + re.escape(name) + r'\}', p, dst, flags=re.I)
    return dst

def placeholders_ok(src, dst):
    return set(PH_RE.findall(src)) == set(PH_RE.findall(dst))
# v3.150 人工校正：机器翻译对单字量词/单位极不稳定（例如 份→Grandpa!），这里覆盖 25 个单字 key。
MANUAL_OVERRIDES = {
    '个': {'en': 'pcs', 'ja': '個', 'ko': '개', 'es': 'uds.', 'fr': 'pcs', 'de': 'Stk.', 'ru': 'шт.'},
    '份': {'en': 'servings', 'ja': '人前', 'ko': '인분', 'es': 'porciones', 'fr': 'portions', 'de': 'Portionen', 'ru': 'порции'},
    '位': {'en': 'seats', 'ja': '名', 'ko': '명', 'es': 'personas', 'fr': 'personnes', 'de': 'Personen', 'ru': 'мест'},
    '共': {'en': 'Total', 'ja': '合計', 'ko': '합계', 'es': 'Total', 'fr': 'Total', 'de': 'Gesamt', 'ru': 'Всего'},
    '到': {'en': 'To', 'ja': 'まで', 'ko': '까지', 'es': 'A', 'fr': 'À', 'de': 'Bis', 'ru': 'До'},
    '剩': {'en': 'Left', 'ja': '残り', 'ko': '남음', 'es': 'Restante', 'fr': 'Restant', 'de': 'Übrig', 'ru': 'Осталось'},
    '天': {'en': 'days', 'ja': '日', 'ko': '일', 'es': 'días', 'fr': 'jours', 'de': 'Tage', 'ru': 'дней'},
    '张': {'en': 'pcs', 'ja': '枚', 'ko': '장', 'es': 'uds.', 'fr': 'pcs', 'de': 'Stk.', 'ru': 'шт.'},
    '批': {'en': 'Batch', 'ja': 'バッチ', 'ko': '배치', 'es': 'Lote', 'fr': 'Lot', 'de': 'Charge', 'ru': 'Партия'},
    '星': {'en': 'Star', 'ja': '星', 'ko': '별', 'es': 'Estrella', 'fr': 'Étoile', 'de': 'Stern', 'ru': 'Звезда'},
    '有': {'en': 'Yes', 'ja': 'あり', 'ko': '있음', 'es': 'Sí', 'fr': 'Oui', 'de': 'Ja', 'ru': 'Да'},
    '本': {'en': 'Copies', 'ja': '冊', 'ko': '권', 'es': 'uds.', 'fr': 'ex.', 'de': 'Stk.', 'ru': 'шт.'},
    '条': {'en': 'items', 'ja': '件', 'ko': '개', 'es': 'elementos', 'fr': 'éléments', 'de': 'Einträge', 'ru': 'шт.'},
    '样': {'en': 'Type', 'ja': '種類', 'ko': '종류', 'es': 'Tipo', 'fr': 'Type', 'de': 'Art', 'ru': 'Тип'},
    '次': {'en': 'times', 'ja': '回', 'ko': '회', 'es': 'veces', 'fr': 'fois', 'de': 'Mal', 'ru': 'раз'},
    '灯': {'en': 'Light', 'ja': 'ライト', 'ko': '조명', 'es': 'Luz', 'fr': 'Lumière', 'de': 'Licht', 'ru': 'Свет'},
    '种': {'en': 'Types', 'ja': '種類', 'ko': '종류', 'es': 'Tipos', 'fr': 'Types', 'de': 'Arten', 'ru': 'Типы'},
    '秒': {'en': 'sec', 'ja': '秒', 'ko': '초', 'es': 'seg', 'fr': 's', 'de': 'Sek.', 'ru': 'сек'},
    '符': {'en': 'Symbol', 'ja': '記号', 'ko': '기호', 'es': 'Símbolo', 'fr': 'Symbole', 'de': 'Symbol', 'ru': 'Символ'},
    '第': {'en': 'No.', 'ja': '第', 'ko': '제', 'es': 'N.º', 'fr': 'N°', 'de': 'Nr.', 'ru': '№'},
    '约': {'en': 'Approx.', 'ja': '約', 'ko': '약', 'es': 'Aprox.', 'fr': 'Env.', 'de': 'Ca.', 'ru': 'Ок.'},
    '要': {'en': 'Need', 'ja': '必要', 'ko': '필요', 'es': 'Necesario', 'fr': 'Besoin', 'de': 'Nötig', 'ru': 'Нужно'},
    '起': {'en': 'Start', 'ja': '開始', 'ko': '시작', 'es': 'Inicio', 'fr': 'Début', 'de': 'Start', 'ru': 'Старт'},
    '道': {'en': 'Dishes', 'ja': '品', 'ko': '요리', 'es': 'Platos', 'fr': 'Plats', 'de': 'Gerichte', 'ru': 'Блюда'},
    '项': {'en': 'Items', 'ja': '項目', 'ko': '항목', 'es': 'Elementos', 'fr': 'Éléments', 'de': 'Einträge', 'ru': 'Пункты'},
}
JS_DIR = os.path.join(ROOT, 'android', 'app', 'assets', 'js')
OUT = os.path.join(JS_DIR, 'i18n-auto.js')
GLOSSARY = os.path.join(ROOT, 'i18n', 'glossary.json')
CACHE = os.path.join(ROOT, 'i18n', 'translation-cache.json')
MANUAL_OVERRIDES_FILE = os.path.join(ROOT, 'i18n', 'manual-overrides.json')
LANG_FILE = lambda lang: os.path.join(JS_DIR, 'i18n-auto-%s.js' % lang)
KEYS_FILE = os.path.join(JS_DIR, 'i18n-auto-keys.js')
KEYS_HEAD = (
    '/* v3.178 自动生成：7 语言共享中文 key 表（离线，由 build_i18n_auto.py 生成）。\n'
    '   各 i18n-auto-<lang>.js 只保存对应译文数组，加载时按同一索引还原；按英文译文分组排序以提升 Brotli 压缩率。 */\n'
)
LOADER_HEAD = (
    '/* v3.151 多语言按需加载器（离线）：不再一次性加载 7 语言 1.6MB 字典。\n'
    '   首屏仅用 document.write 同步加载当前语言 i18n-auto-keys.js + i18n-auto-<lang>.js；切换语言或进入新语言时\n'
    '   通过 window.__menuLoadAutoI18n(lang, callback) 动态注入脚本并缓存已加载语言。\n'
    '   自动字典为本地离线翻译模型生成的机器翻译初稿，人工术语表见 i18n/glossary.json。 */\n'
)
LOADER_JS = r'''(function(){
  var LANGS = ['en','ja','ko','es','fr','de','ru'];
  var loaded = {};
  var pending = {};
  var keysLoading = false;
  var keysWaiters = [];
  window.__menuAutoI18nLoaded = loaded;
  function norm(tag){
    var s = String(tag || '').toLowerCase().replace('_','-');
    if(s.indexOf('zh') === 0) return 'zh-CN';
    for(var i=0;i<LANGS.length;i++){ if(s === LANGS[i] || s.indexOf(LANGS[i] + '-') === 0) return LANGS[i]; }
    return '';
  }
  function detectInitial(){
    var lang = '';
    try{
      var chosen = localStorage.getItem('menu-locale-chosen') === '1';
      var follow = localStorage.getItem('menu-locale-follow') === '1';
      var saved = norm(localStorage.getItem('menu-locale-value'));
      if(chosen && !follow && saved) return saved;
      if(chosen && follow) saved = '';
      else if(saved) lang = saved;
    }catch(e){ /* ignore */ }
    if(!lang){
      try{ if(typeof appCfg !== 'undefined' && appCfg.lang) lang = norm(appCfg.lang); }catch(e){ /* ignore */ }
    }
    if(!lang){
      try{
        var list = navigator.languages || [navigator.language || 'zh-CN'];
        for(var i=0;i<list.length;i++){ var n = norm(list[i]); if(n){ lang = n; break; } }
      }catch(e){ /* ignore */ }
    }
    return lang || 'zh-CN';
  }
  function scriptVersion(){
    var v = '';
    try{ v = typeof APP_VERSION !== 'undefined' ? APP_VERSION : (typeof APP_VERSION_FALLBACK !== 'undefined' ? APP_VERSION_FALLBACK : ''); }catch(e){ /* ignore */ }
    return v || '3.151';
  }
  function keysUrl(){ return '/js/i18n-auto-keys.js?v=' + scriptVersion(); }
  function scriptUrl(lang){ return '/js/i18n-auto-' + lang + '.js?v=' + scriptVersion(); }
  window.__menuAutoI18nValues = function(lang, vals){
    var ks = window.__menuAutoI18nKeys || [];
    var d = {};
    for(var i=0;i<ks.length;i++){ var v = vals && vals[i]; if(v !== null && v !== undefined) d[ks[i]] = v; }
    if(window.__menuMergeI18n){ var o = {}; o[lang] = d; window.__menuMergeI18n(o); }
  };
  function ensureKeys(cb){
    if(window.__menuAutoI18nKeys){ cb(); return; }
    keysWaiters.push(cb);
    if(keysLoading) return;
    keysLoading = true;
    var s = document.createElement('script');
    s.src = keysUrl();
    s.async = false;
    s.onload = s.onerror = function(){
      keysLoading = false;
      if(!window.__menuAutoI18nKeys) window.__menuAutoI18nKeys = [];
      var q = keysWaiters;
      keysWaiters = [];
      for(var i=0;i<q.length;i++){ try{ q[i](); }catch(e){ /* ignore */ } }
    };
    (document.head || document.documentElement).appendChild(s);
  }
  window.__menuLoadAutoI18n = function(lang, cb){
    var l = norm(lang);
    if(!l || l === 'zh-CN' || LANGS.indexOf(l) < 0 || loaded[l]){
      if(typeof cb === 'function') cb(l || 'zh-CN');
      return;
    }
    if(pending[l]){ if(typeof cb === 'function') pending[l].push(cb); return; }
    pending[l] = (typeof cb === 'function') ? [cb] : [];
    ensureKeys(function(){
      var s = document.createElement('script');
      s.src = scriptUrl(l);
      s.async = false;
      s.onload = function(){
        loaded[l] = true;
        var q = pending[l] || [];
        delete pending[l];
        for(var i=0;i<q.length;i++){ try{ q[i](l); }catch(e){ /* ignore */ } }
      };
      s.onerror = function(){
        loaded[l] = true;
        var q = pending[l] || [];
        delete pending[l];
        for(var i=0;i<q.length;i++){ try{ q[i](l); }catch(e){ /* ignore */ } }
      };
      (document.head || document.documentElement).appendChild(s);
    });
  };
  var initial = detectInitial();
  if(initial !== 'zh-CN' && LANGS.indexOf(initial) >= 0){
    document.write('<script src="' + keysUrl() + '"><\/script><script src="' + scriptUrl(initial) + '"><\/script>');
    loaded[initial] = true;
  }
})();
'''
LANG_HEAD = (
    '/* v3.151 自动生成：由 scripts/build_i18n_auto.py 基于本地离线翻译模型生成的机器翻译初稿（构建期生成，App 运行时完全离线）。\n'
    '   本文件只包含 %s 一种语言，由 i18n-auto.js 按需加载；人工校对基础字典（app-core.js EN/LANG_DICTS）优先，本文件只补齐缺失 key。\n'
    '   高频 UI 术语由仓库内 i18n/glossary.json 覆盖；如发现译法需要调整，请修改术语表或 app-core.js 基础字典。 */\n'
)
EMAIL = 'q1283301799-cloud@users.noreply.github.com'
UA = 'MenuApp-i18n-Builder/1.0'


def collect_keys():
    src = audit.read(audit.INDEX)
    core = audit.read(audit.CORE)
    keys = set(audit.base_lang_keys(core).get('en', set()))
    keys.update(audit.strip_html(src))
    keys.update(audit.js_chinese_literals(core))
    for path in audit.js_module_files():
        keys.update(audit.js_chinese_literals(audit.read(path)))
    # 跳过含模板表达式 ${...} 的片段：它们不是稳定的界面文案 key
    return sorted((k for k in keys if k and '${' not in k), key=lambda x: (len(x), x))


def translate_batch(text, lang, timeout=35):
    data = urllib.parse.urlencode({'q': text, 'langpair': 'zh-CN|' + lang, 'de': EMAIL}).encode('utf-8')
    req = urllib.request.Request('https://api.mymemory.translated.net/get', data=data,
                                 headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode('utf-8'))
    status = payload.get('responseStatus')
    if status != 200:
        raise RuntimeError('status=%s detail=%s' % (status, str(payload.get('responseDetails'))[:120]))
    if payload.get('quotaFinished'):
        raise RuntimeError('quota finished')
    return payload.get('responseData', {}).get('translatedText', '')


def translate_items(items, lang, cache, lock, stats):
    """items: list[str] 未命中缓存的 key。返回 dict key->translation。"""
    out = {}
    i = 0
    n = len(items)
    failures = 0
    while i < n:
        batch = []
        size = 0
        while i < n and len(batch) < 16:
            it = items[i]
            add = len(it) + 1
            if batch and size + add > 460:
                break
            batch.append(it)
            size += add
            i += 1
        q = '\n'.join(batch)
        try:
            text = translate_batch(q, lang)
            lines = [ln.strip() for ln in text.replace('\r', '').split('\n') if ln.strip() != '']
            if len(lines) != len(batch):
                raise RuntimeError('line mismatch %d != %d' % (len(lines), len(batch)))
            for src, dst in zip(batch, lines):
                if not dst:
                    dst = src
                out[src] = dst
            failures = 0
            with lock:
                cache.setdefault(lang, {}).update(out)
                stats['ok'] += len(batch)
        except Exception as e:
            failures += 1
            if len(batch) > 1:
                # 整批失败（例如换行对齐不一致）时改为逐条翻译
                for src in batch:
                    for attempt in range(3):
                        try:
                            t = translate_batch(src, lang).strip().split('\n')[0]
                            out[src] = t or src
                            with lock:
                                cache.setdefault(lang, {})[src] = out[src]
                                stats['ok'] += 1
                            break
                        except Exception as e2:
                            if 'quota' in str(e2).lower():
                                raise
                            time.sleep(1.2 * (attempt + 1))
                    else:
                        out[src] = src
                        with lock:
                            cache.setdefault(lang, {})[src] = src
                            stats['skip'] += 1
                failures = 0
            else:
                if 'quota' in str(e).lower():
                    raise
                for src in batch:
                    out[src] = src
                    with lock:
                        cache.setdefault(lang, {})[src] = src
                        stats['skip'] += 1
                time.sleep(1.5)
        time.sleep(0.08)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cache', default=CACHE)
    ap.add_argument('--glossary', default=GLOSSARY)
    ap.add_argument('--langs', default=','.join(LANGS))
    ap.add_argument('--check-coverage', action='store_true')
    ap.add_argument('--check', action='store_true', help='只校验生成结果与仓库内容一致，不写入文件（CI 一致性门禁）')
    ap.add_argument('--from-cache', action='store_true', help='不联网，直接用已有缓存生成按语言拆分的 i18n-auto-<lang>.js 与加载器')
    args = ap.parse_args()
    langs = [x.strip() for x in args.langs.split(',') if x.strip()]
    keys = collect_keys()
    print('keys=%d chars=%d' % (len(keys), sum(len(k) for k in keys)), flush=True)
    cache = {}
    if os.path.exists(args.cache):
        try:
            cache = json.load(open(args.cache, encoding='utf-8'))
        except Exception:
            cache = {}
    glossary_terms = {}
    if os.path.exists(args.glossary):
        try:
            glossary_terms = json.load(open(args.glossary, encoding='utf-8')).get('terms', {})
        except Exception as e:
            print('glossary load failed: %s' % e, flush=True)
            glossary_terms = {}
    if not args.from_cache:
        lock = threading.Lock()
        stats = {'ok': 0, 'skip': 0}

        def job(lang):
            done = cache.get(lang, {})
            missing = [k for k in keys if k not in done]
            if not missing:
                print('%s: all cached (%d)' % (lang, len(keys)), flush=True)
                return
            print('%s: translating %d keys...' % (lang, len(missing)), flush=True)
            try:
                translate_items(missing, lang, cache, lock, stats)
            except Exception as e:
                print('%s: ABORT %s' % (lang, e), flush=True)
            print('%s: cached %d/%d' % (lang, len(cache.get(lang, {})), len(keys)), flush=True)
            with open(args.cache, 'w', encoding='utf-8') as f:
                json.dump(cache, f, ensure_ascii=False)

        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(job, langs))
        with open(args.cache, 'w', encoding='utf-8') as f:
            json.dump(cache, f, ensure_ascii=False)

    # 生成按语言拆分的 i18n-auto-<lang>.js 与按需加载器 i18n-auto.js（保留人工校对基础字典优先）
    core = audit.base_dict_source(audit.read(audit.CORE))
    base_keys = {lang: set() for lang in LANGS}
    en = audit.base_lang_keys(core).get('en', set())
    base_keys['en'] = en
    m = re.search(r'const LANG_DICTS\s*=\s*\{(.*?)\n\};', core, flags=re.S)
    if m:
        body = m.group(1)
        for lang in LANGS:
            if lang == 'en':
                continue
            lm = re.search(r'\n  ' + lang + r':\s*\{(.*?)\n  \}', body, flags=re.S)
            if lm:
                base_keys[lang] = set(re.findall(r"(?:'((?:\\.|[^'\\])*)'|\"((?:\\.|[^\"\\])*)\")\s*:", lm.group(1)))
                base_keys[lang] = {a or b for a, b in base_keys[lang]}
    manual_file = {}
    if os.path.exists(MANUAL_OVERRIDES_FILE):
        try:
            manual_file = json.load(open(MANUAL_OVERRIDES_FILE, encoding='utf-8')).get('overrides', {})
        except Exception as e:
            print('WARN manual overrides load failed: %s' % e)
    d_by_lang = {}
    covers = {}
    for lang in LANGS:
        entries = cache.get(lang, {})
        base = base_keys.get(lang, set())
        d = {}
        for k in keys:
            if k in base:
                continue
            v = entries.get(k)
            if k in MANUAL_OVERRIDES and lang in MANUAL_OVERRIDES[k]:
                v = MANUAL_OVERRIDES[k][lang]
            if k in glossary_terms and isinstance(glossary_terms[k], dict) and glossary_terms[k].get(lang):
                v = glossary_terms[k][lang]
            if k in manual_file and isinstance(manual_file[k], dict) and manual_file[k].get(lang):
                v = manual_file[k][lang]
            fallback = False
            if isinstance(v, str):
                v = re.sub(r'\.{4,}', ' ', v)
                v = re.sub(r'\.{3,}\s*$', '', v).strip()
                if not v:
                    v = k
                    fallback = True
                if PH_RE.search(k):
                    v = normalize_placeholders(k, v)
                if not placeholders_ok(k, v):
                    v = k  # v3.152：占位符不一致的机翻不可用，回退中文原文避免运行时花括号错乱
                    fallback = True
            if v and (v != k or lang == 'ja' or fallback):
                d[k] = v
        d_by_lang[lang] = d
        covered = base | set(d)
        covers[lang] = sum(1 for k in keys if k in covered)
    # v3.178：共享 key 表按英文译文分组排序：同一语义/前缀的 key 相邻，7 个语言数组与 key 表一起获得更好的 Brotli 局部性
    # （union keys 集合不变，仅重排索引顺序；运行时按同一索引还原，译文内容完全一致）。
    union_keys = sorted(set().union(*[set(d) for d in d_by_lang.values()]),
                        key=lambda x: ((d_by_lang.get('en', {}).get(x) or ''), x))
    files = {
        OUT: LOADER_HEAD + LOADER_JS,
        KEYS_FILE: KEYS_HEAD + 'window.__menuAutoI18nKeys=' + json.dumps(union_keys, ensure_ascii=False, separators=(',', ':')) + ';\n',
    }
    for lang in LANGS:
        vals = [d_by_lang[lang].get(k) for k in union_keys]
        body = json.dumps(vals, ensure_ascii=False, separators=(',', ':'))
        files[LANG_FILE(lang)] = (LANG_HEAD % lang) + 'window.__menuAutoI18nValues && window.__menuAutoI18nValues("' + lang + '",' + body + ');\n'
    missing_any = {lang: len(keys) - covers[lang] for lang in LANGS if covers[lang] < len(keys)}
    if args.check or args.check_coverage:
        bad = []
        for path, content in files.items():
            old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
            if old != content:
                bad.append(os.path.relpath(path, ROOT))
        print('i18n check: files=%d bad=%s missing=%s covered=%s' % (len(files), bad, missing_any, covers), flush=True)
        if bad:
            print('运行 python scripts/build_i18n_auto.py --from-cache 以重新生成；禁止手工修改生成文件', flush=True)
            return 1
        if args.check_coverage and missing_any:
            return 1
        print('i18n consistency check passed', flush=True)
        return 0
    for path, content in files.items():
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(content)
    total = sum(os.path.getsize(p) for p in files)
    print('written loader %s + keys %s + %d per-language files (%d bytes total); covered keys per lang: %s; missing: %s' % (
        OUT, KEYS_FILE, len(LANGS), total, covers, missing_any), flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())