/* v3.167 Desktop 深链解析：settings / recipe / draft / trash，同时支持 HTTPS App Links
   https://q1283301799-cloud.github.io/menu/...（只接受本地 ID，拒绝 query/fragment/userinfo）。 */
'use strict';

const TABS = new Set(['general', 'appearance', 'data', 'api', 'about']);
const ID_RE = /^[A-Za-z0-9._-]{1,80}$/;
const APP_LINK_HOST = 'q1283301799-cloud.github.io';
const APP_LINK_PREFIX = '/menu/';

function validId(id){ return ID_RE.test(String(id || '')) && String(id).indexOf('..') < 0 && String(id).charAt(0) !== '.'; }

function parseUrl(raw){
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  const isHttps = /^https:\/\//i.test(s);
  if (!/^menuapp:\/\//i.test(s) && !isHttps) return null;
  try {
    const u = new URL(s);
    if (u.search || u.hash || u.username || u.password) return null;
    if (isHttps) {
      if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== APP_LINK_HOST || u.port) return null;
      if (!u.pathname.startsWith(APP_LINK_PREFIX)) return null;
      const segs = u.pathname.slice(APP_LINK_PREFIX.length).split('/').filter(Boolean).map(decodeURIComponent);
      if (!segs.length) return null;
      return { scheme: 'https', host: String(segs[0] || '').toLowerCase(), parts: segs.slice(1) };
    }
    if (u.protocol !== 'menuapp:') return null;
    const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    return { scheme: 'menuapp', host: String(u.hostname || '').toLowerCase(), parts };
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
    if (typeof arg === 'string' && /^(?:menuapp:\/\/|https:\/\/q1283301799-cloud\.github\.io\/menu\/)/i.test(arg.trim())) {
      const hash = fn(arg);
      if (hash) return hash;
    }
  }
  return '';
}

function settingsHashFromArgv(argv) { return hashFromArgvWith(argv, settingsHashFromUrl); }
function contentHashFromArgv(argv) { return hashFromArgvWith(argv, contentHashFromUrl); }
function hashFromArgv(argv) { return hashFromArgvWith(argv, hashFromUrl); }

module.exports = { APP_LINK_HOST, APP_LINK_PREFIX, settingsHashFromUrl, contentHashFromUrl, hashFromUrl, settingsHashFromArgv, contentHashFromArgv, hashFromArgv };