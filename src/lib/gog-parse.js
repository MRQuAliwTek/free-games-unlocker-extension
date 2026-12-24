// Pure helpers for GOG's data (no chrome.* usage; unit tested).

import { GOG, PICTURE_DOMAINS } from './constants.js';
import { decodeEntities, tags, attribute } from './html.js';
import { isPlainObject, parseDate, pictureUrl } from './util.js';

export const gameUrl = (slug) => (slug ? `${GOG.ORIGIN}/en/game/${encodeURIComponent(slug)}` : GOG.HOME);

// GOG serves every picture in many sizes, named after the picture's id.
export function pictureOf(url) {
  const m = /\/([0-9a-f]{64})(?:[._][^/]*)?$/i.exec(typeof url === 'string' ? url : '');
  return m ? pictureUrl(`https://images.gog-statics.com/${m[1]}_product_tile_extended_432x243.jpg`, PICTURE_DOMAINS.gog) : null;
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');

const titleFromSlug = (slug) =>
  slug
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

// GET /userData.json -> who is signed in, and where GOG places them.
export function parseUser(json) {
  if (!isPlainObject(json)) return { loaded: false };
  return {
    loaded: true,
    loggedIn: json.isLoggedIn === true,
    accountName: text(json.username).slice(0, 60) || null,
    country: text(json.country) || null,
    currency: text(json.selectedCurrency && json.selectedCurrency.code) || null,
  };
}

// The home page holds the data of its sections as JSON -> { properties } of its
// giveaway section, null without one. undefined: the data is not where it was.
export function parseHome(html) {
  try {
    const state = JSON.parse(/<script id="gogcom-store-state"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]);
    const keys = Object.keys(state);
    const { sections } = state[keys.find((k) => /\/v1\/pages\/[^/?]+(\?|$)/.test(k))].body;
    const section = sections.find((s) => s && s.sectionType === 'GIVEAWAY_SECTION');
    if (!section) return null;
    const { properties } = state[keys.find((k) => k.split('?')[0].endsWith(`/sections/${section.sectionId}`))].body;
    return isPlainObject(properties) ? { properties } : undefined;
  } catch {
    return undefined;
  }
}

// The home page's giveaway section -> { key, title, url, image, endDate }, or
// null when no giveaway is running.
export function parseGiveaway(properties, now = Date.now()) {
  const product = isPlainObject(properties) && isPlainObject(properties.product) ? properties.product : null;
  if (!product) return null;
  const slug = text(product.slug);
  const title = text(product.title) || titleFromSlug(slug);
  if (!title) return null;
  const endDate = parseDate(properties.endDate);
  if (endDate && endDate <= now) return null;
  return { key: `giveaway:${slug || title}`, title, url: gameUrl(slug), image: pictureOf(product.coverHorizontal || product.image), endDate };
}

// The catalog, cut down to games that cost nothing.
export function buildCatalogUrl({ page = 1, country, currency } = {}) {
  const p = new URLSearchParams();
  p.set('limit', String(GOG.PAGE_SIZE));
  p.set('price', 'between:0,0');
  p.set('order', 'desc:trending');
  p.set('productType', 'in:game,pack');
  p.set('page', String(page));
  p.set('countryCode', country || 'US');
  p.set('locale', 'en-US');
  p.set('currencyCode', currency || 'USD');
  return `${GOG.CATALOG}?${p}`;
}

const isDemo = (p) => (Array.isArray(p.tags) && p.tags.some((tag) => tag && tag.slug === 'demo')) || /\b(demo|playtest|free trial)\b/i.test(p.title);

// A catalog page -> { pages, games: [{ key, title, url, pack, demo }] }, or null
// when the answer is not a catalog page. Only what costs exactly nothing is
// kept, whatever the search was asked for. key: the product's id.
export function parseCatalog(json) {
  if (!isPlainObject(json) || !Array.isArray(json.products)) return null;
  const games = [];
  for (const p of json.products) {
    if (!isPlainObject(p) || !/^\d+$/.test(String(p.id)) || !text(p.title)) continue;
    const amount = p.price && p.price.finalMoney && p.price.finalMoney.amount;
    if (amount === undefined || amount === null || amount === '' || Number(amount) !== 0) continue;
    if (/coming|preorder|tba/i.test(text(p.productState))) continue;
    games.push({ key: String(p.id), title: text(p.title), url: gameUrl(text(p.slug)), pack: p.productType === 'pack', demo: isDemo(p) });
  }
  return { pages: Number(json.pages) || 1, games };
}

// GET /user/data/games -> the ids the account owns, or null.
export function parseOwned(json) {
  return isPlainObject(json) && Array.isArray(json.owned) ? new Set(json.owned.map(String)) : null;
}

// 'You are required to own <a href="/en/game/base">Base</a> to be able to play
// <a href="/en/game/addon">Add-on</a>' -> the add-on, if it is one of `games`
function withoutBase(message, games) {
  if (!/required to own/i.test(message)) return null;
  const page = (attribute(tags(message, 'a').at(-1), 'href') || '').split('/').pop();
  return games.find((g) => page && g.url === gameUrl(page)) || null;
}

// The order as GOG shows it. It may only be completed when GOG itself calls it
// free, its total is 0 and nothing but `games` is in it.
//   -> { ok: true, checksum, ids } or { ok: false, code, message, needBase }
// needBase: the games that GOG refuses because they need another one.
export function checkOrder(json, games) {
  const no = (code, message = '', needBase = []) => ({ ok: false, code, message, needBase });
  if (!isPlainObject(json)) return no('unreadable');
  // GOG wants an order to be a gift when the account has something of it already.
  if (json.gift && json.gift.giftStatus === 'forced') return no('owned');
  const errors = (Array.isArray(json.checkoutMessages) ? json.checkoutMessages : []).filter((m) => m && m.level === 'ERROR').map((m) => text(m.message) || text(m.content) || text(m.type));
  if (errors.length) return no('refused', decodeEntities(errors[0].replace(/<[^>]*>/g, '')), [...new Set(errors.map((m) => withoutBase(m, games)).filter(Boolean))]);
  const wanted = new Set(games.map((g) => g.key));
  const found = (Array.isArray(json.itemsInCart) ? json.itemsInCart : []).map((i) => String(i && i.id));
  if (!found.length) return no('unreadable');
  if (found.some((id) => !wanted.has(id))) return no('otherItems');
  const total = json.orderSummary && json.orderSummary.totalRaw ? json.orderSummary.totalRaw.value : undefined;
  const flags = json.orderFlags || {};
  if (flags.isFree !== true || total !== 0) return no('notFree', text(json.orderSummary && json.orderSummary.total));
  if (!text(json.checksum)) return no('unreadable');
  return { ok: true, checksum: json.checksum, ids: found };
}

// How far the order is: 'done' | 'open' | 'failed'.
export function orderState(json) {
  const state = isPlainObject(json) ? text(json.orderStatus) : '';
  if (state === 'COMPLETED_SUCCESSFULLY') return { kind: 'done' };
  return state === 'IN_PROGRESS' || !state ? { kind: 'open' } : { kind: 'failed', message: state };
}

// The answer to a request that adds something: 'ok' | 'owned' | 'auth' |
// 'pending' (GOG is still working on it) | 'retry' (never got through) |
// 'failed'.
export function classifyAnswer(r) {
  if (!r) return { kind: 'retry' };
  const message = isPlainObject(r.json) ? text(r.json.message) || text(r.json.error_description) : '';
  if (/already (claimed|own)/i.test(message)) return { kind: 'owned' };
  if (r.ok) return { kind: 'ok' };
  if (r.status === 401) return { kind: 'auth' };
  if (r.status === 423) return { kind: 'pending' };
  if (r.status === 0 || r.status === 429) return { kind: 'retry', message: r.error || 'HTTP 429' };
  // An answer without words is quoted, so that the log says what GOG minds.
  const quote = r.json && Object.keys(r.json).length ? `: ${JSON.stringify(r.json)}` : '';
  return { kind: 'failed', message: (message || `HTTP ${r.status}${quote}`).slice(0, 200) };
}
