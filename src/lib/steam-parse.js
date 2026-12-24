// Pure helpers for Steam store data (no chrome.* usage; unit tested).

import { decodeEntities, tags, attribute, textAfter } from './html.js';
import { pictureUrl } from './util.js';
import { PICTURE_DOMAINS } from './constants.js';

export const STEAM_STORE = 'https://store.steampowered.com';

export const appUrl = (appid) => `${STEAM_STORE}/app/${appid}/`;
export const subUrl = (subid) => `${STEAM_STORE}/sub/${subid}/`;

// Store search, the JSON behind the search page's infinite scroll.
//   kind 'discounted': price 0 through a sale (free-to-keep giveaways)
//   kind 'games':      every free game (category1=998)
// newest: newest releases first (default order is Steam's relevance).
// ndl=1 disables the "only my language" filter.
export function buildSearchUrl({ kind, start = 0, count = 100, newest = false }) {
  const p = new URLSearchParams();
  p.set('query', '');
  p.set('start', String(Math.max(0, Math.floor(start))));
  p.set('count', String(count));
  p.set('maxprice', 'free');
  if (kind === 'discounted') p.set('specials', '1');
  else p.set('category1', '998');
  if (newest) p.set('sort_by', 'Released_DESC');
  p.set('ndl', '1');
  p.set('infinite', '1');
  return `/search/results/?${p}`;
}

// A page of the store: who is signed in, and the session id that requests to
// add something need. Every page has both.
export function parseStorePage(html) {
  const sessionId = (/\bg_sessionID\s*=\s*"([^"]+)"/.exec(html) || [])[1] || null;
  const accountId = Number((/\bg_AccountID\s*=\s*(\d+)/.exec(html) || [])[1] || 0);
  const menu = tags(html, '[a-z]+').find((tag) => attribute(tag, 'id') === 'account_pulldown');
  return { loaded: !!sessionId, loggedIn: accountId > 0 || !!menu, accountName: textAfter(html, menu).slice(0, 60) || null, sessionId };
}

// The opening tag of an element that starts at the beginning of `s` (after
// "<a "): everything up to the first ">" outside double quotes.
function openingTag(s) {
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') quoted = !quoted;
    else if (ch === '>' && !quoted) return s.slice(0, i);
  }
  return null;
}

const toInt = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};

// results_html -> rows. kind: 'app' | 'sub' | 'bundle'.
export function parseSearchResults(json) {
  const html = (json && typeof json.results_html === 'string' && json.results_html) || '';
  const rows = [];
  for (const part of html.split(/<a\s/).slice(1)) {
    const tag = openingTag(part);
    if (!tag || !/search_result_row/.test(tag)) continue;
    const body = part.slice(tag.length + 1);
    const attr = (name) => {
      const m = tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`));
      return m ? decodeEntities(m[1]) : null;
    };
    const href = attr('href') || '';
    const url = href.split('?')[0];
    const kind = /\/sub\/\d+/.test(url) ? 'sub' : /\/bundle\/\d+/.test(url) ? 'bundle' : /\/app\/\d+/.test(url) ? 'app' : null;
    if (!kind) continue;
    const appid = toInt((attr('data-ds-appid') || '').split(',')[0]);
    const subid = toInt((attr('data-ds-packageid') || '').split(',')[0]);
    const bundleid = toInt(attr('data-ds-bundleid') || '');
    const title = decodeEntities((body.match(/<span class="title">([\s\S]*?)<\/span>/) || [])[1] || '').trim();
    const discount = toInt((body.match(/data-discount="(\d+)"/) || [])[1]);
    const priceFinal = toInt((body.match(/data-price-final="(\d+)"/) || [])[1]);
    const image = pictureUrl(decodeEntities((body.match(/<img\s[^>]*?\bsrc="([^"]+)"/) || [])[1] || ''), PICTURE_DOMAINS.steam);
    rows.push({ kind, appid, subid, bundleid, title: title || url, url, discount, priceFinal, image });
  }
  return { rows, total: json && Number.isFinite(Number(json.total_count)) ? Number(json.total_count) : null };
}

// A sale row that makes the item free right now.
export function isFreeToKeepRow(row) {
  return !!row && row.discount === 100 && row.priceFinal === 0 && row.kind !== 'bundle';
}

// /api/appdetails entry ({ success, data }) -> the free license to add:
//   { subid, promo, type, name, baseAppId, baseName } or null.
// A "Limited Free Promotional Package" (-100%) is preferred; with promoOnly
// a permanently free license (free-to-play) does not count.
export function pickFreeSub(entry, { promoOnly = false } = {}) {
  const d = entry && entry.success && entry.data;
  if (!d) return null;
  const subs = [];
  for (const g of d.package_groups || []) for (const s of (g && g.subs) || []) if (s) subs.push(s);
  const free = subs.filter((s) => s.packageid && s.is_free_license === true && Number(s.price_in_cents_with_discount) === 0);
  const isPromo = (s) => /-100\s*%/.test(s.percent_savings_text || '') || /free promotional package/i.test(s.option_text || '');
  const chosen = free.find(isPromo) || (promoOnly ? null : free[0]);
  if (!chosen) return null;
  return {
    subid: chosen.packageid,
    promo: isPromo(chosen),
    type: d.type || null,
    name: d.name || null,
    baseAppId: d.fullgame && d.fullgame.appid ? toInt(d.fullgame.appid) : null,
    baseName: (d.fullgame && d.fullgame.name) || null,
  };
}

// dynamicstore/userdata -> { apps: Set, packages: Set } or null.
export function parseUserData(json) {
  if (!json || !Array.isArray(json.rgOwnedApps) || !Array.isArray(json.rgOwnedPackages)) return null;
  return { apps: new Set(json.rgOwnedApps.map(Number)), packages: new Set(json.rgOwnedPackages.map(Number)) };
}

// EPurchaseResultDetail values (SteamKit) that need special handling.
const DETAIL = { INVALID_PACKAGE: 5, ALREADY_PURCHASED: 9, RESTRICTED_COUNTRY: 13, REGION_NOT_SUPPORTED: 19, NEEDS_BASE: 24, EXCEEDED_LIMIT: 46, RATE_LIMITED: 53 };

// Response of POST /freelicense/addfreelicense/<subid>. Success is a 2xx
// (body "[]"); failures carry { purchaseresultdetail: n } or { error: "..." }
// (ArchiSteamFarm notes the shapes vary).
export function classifyLicenseResult(r) {
  if (!r) return { kind: 'retry', code: 'noResponse' };
  const j = r.json && typeof r.json === 'object' && !Array.isArray(r.json) ? r.json : null;
  const detail = j ? Number(j.purchaseresultdetail) : NaN;
  const error = j && typeof j.error === 'string' ? j.error : '';
  if (Number.isFinite(detail) && detail !== 0) {
    switch (detail) {
      case DETAIL.ALREADY_PURCHASED:
        return { kind: 'owned', detail };
      case DETAIL.NEEDS_BASE:
        return { kind: 'requires_base', detail, code: 'needsBase' };
      case DETAIL.RESTRICTED_COUNTRY:
      case DETAIL.REGION_NOT_SUPPORTED:
        return { kind: 'unavailable', detail, code: 'region' };
      case DETAIL.INVALID_PACKAGE:
        return { kind: 'unavailable', detail, code: 'invalidPackage' };
      case DETAIL.RATE_LIMITED:
      case DETAIL.EXCEEDED_LIMIT:
        return { kind: 'rate', detail, code: 'rateLimited' };
      default:
        return { kind: 'failed', detail, code: 'code' };
    }
  }
  if (/rate limit/i.test(error)) return { kind: 'rate', code: 'rateLimited', message: error };
  if (r.status === 401) return { kind: 'auth', code: 'noSession' };
  if (r.status === 429) return { kind: 'rate', code: 'rateLimited', message: 'HTTP 429' };
  if (r.ok) return error ? { kind: 'failed', message: error.slice(0, 200) } : { kind: 'ok' };
  if (r.status === 0 || r.status === 502 || r.status === 503 || r.status === 504) return { kind: 'retry', message: r.error || `HTTP ${r.status}` };
  if (r.status === 403) return { kind: 'failed', code: 'forbidden' };
  return { kind: 'failed', message: error || `HTTP ${r.status}` };
}

// Activation timestamps still inside Steam's rolling window.
export function recentActivations(timestamps, now, windowMs) {
  return (Array.isArray(timestamps) ? timestamps : []).filter((t) => Number.isFinite(t) && now - t < windowMs && t <= now);
}
