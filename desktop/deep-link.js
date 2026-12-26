/* v3.166 Desktop menuapp 深链解析：settings / recipe / draft / trash（纯 Node，供 main 与测试共用） */
'use strict';

const TABS = new Set(['general', 'appearance', 'data', 'api', 'about']);
const ID_RE = /^[A-Za-z0-9._-]{1,80}$/;

function validId(id){ return ID_RE.test(String(id || '')) && String(id).indexOf('..') < 0 && String(id).charAt(0) !== '.'; }

function parseUrl(raw){
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!/^menuapp:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'menuapp:') return null;
    if (u.search || u.hash || u.username || u.password) return null;
    const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    return { host: String(u.hostname || '').toLowerCase(), parts };
  } catch (_) {
    return null;
  }
}

function settingsHashFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || u.host !== 'settings' || u.parts.length > 2) return '';
  const tab = String(u.parts[0] || 'general').toLowerCase();
  if (!TABS.has(tab)) return '';
  const target = u.parts[1] || '';
  if (target && !validId(target)) return '';
  return '#settings/' + tab + (target ? '/' + target : '');
}

function contentHashFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u) return '';
  if (u.host === 'trash') return u.parts.length === 0 ? '#trash' : '';
  if (u.host !== 'recipe' && u.host !== 'draft') return '';
  if (u.parts.length !== 1 || !validId(u.parts[0])) return '';
  return '#' + u.host + '/' + u.parts[0];
}

function hashFromUrl(raw) {
  const s = settingsHashFromUrl(raw);
  if (s) return s;
  return contentHashFromUrl(raw);
}

function hashFromArgvWith(argv, fn) {
  const arr = Array.isArray(argv) ? argv : [];
  for (const arg of arr) {
    if (typeof arg === 'string' && /^menuapp:\/\//i.test(arg.trim())) {
      const hash = fn(arg);
      if (hash) return hash;
    }
  }
  return '';
}

function settingsHashFromArgv(argv) { return hashFromArgvWith(argv, settingsHashFromUrl); }
function contentHashFromArgv(argv) { return hashFromArgvWith(argv, contentHashFromUrl); }
function hashFromArgv(argv) { return hashFromArgvWith(argv, hashFromUrl); }

module.exports = { settingsHashFromUrl, contentHashFromUrl, hashFromUrl, settingsHashFromArgv, contentHashFromArgv, hashFromArgv };