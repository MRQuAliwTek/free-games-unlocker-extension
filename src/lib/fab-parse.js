// Pure helpers for Fab (www.fab.com) API data (no chrome.* usage; unit tested).

import { parseDate, pictureUrl } from './util.js';
import { PICTURE_DOMAINS } from './constants.js';

export const listingUrl = (uid) => `https://www.fab.com/listings/${uid}`;
export const bundleUrl = (uid) => `https://www.fab.com/bundles/${uid}`;

// Every free listing, newest first. types: only listings of these types.
// count: asks how many there are from the cursor on, and for none of them.
export function buildSearchUrl({ channel = '', cursor = null, types = [], count = false } = {}) {
  const p = new URLSearchParams();
  p.set('is_free', '1');
  p.set('sort_by', '-createdAt');
  if (channel) p.set('channels', channel);
  for (const type of types) p.append('listing_types', type);
  if (cursor) p.set('cursor', cursor);
  if (count) {
    p.set('aggregate_on', 'category_per_listing_type');
    p.set('count', '0');
  }
  return `/i/listings/search?${p}`;
}

export function parseCount(json) {
  const total = json && json.aggregations && json.aggregations.totalListings;
  return total && Number.isFinite(total.value) ? total.value : null;
}

export function buildStatesUrl(uids) {
  const p = new URLSearchParams();
  for (const uid of uids) p.append('listing_ids', uid);
  return `/i/users/me/listings-states?${p}`;
}

// listings-states answers with [{ uid, acquired, ... }]. Returns Map(uid -> bool)
// or null if the shape is not recognised.
export function parseStates(json) {
  const list = Array.isArray(json) ? json : json && Array.isArray(json.results) ? json.results : null;
  if (!list) return null;
  const out = new Map();
  for (const it of list) {
    if (!it || !it.uid) continue;
    const v = it.acquired ?? it.isAcquired ?? it.owned ?? false;
    out.set(it.uid, !!v);
  }
  return out;
}

// How a license can be had for free right now:
//   'library'  - its price is 0: POST /i/listings/{uid}/add-to-library
//   'checkout' - a time-limited 100% discount: fab.com only sells it for 0
//                through Epic's checkout ("Buy now"), add-to-library rejects it
//   null       - not free
// A price tier is either an object (listing detail / blade) or an id string
// like "<hash>_USD_0_<ts>" (search results, which carry no discount data).
export function licenseMode(tier, now = Date.now()) {
  if (!tier) return null;
  if (typeof tier === 'string') return /_[A-Z]{3}_0_/.test(tier) ? 'library' : null;
  if (Number(tier.price) === 0) return 'library';
  if (tier.discountedPrice !== null && tier.discountedPrice !== undefined && Number(tier.discountedPrice) === 0) {
    const start = parseDate(tier.discountStartDate);
    const end = parseDate(tier.discountEndDate);
    return (!start || start <= now) && (!end || end > now) ? 'checkout' : null;
  }
  return null;
}

export function tierIsFreeNow(tier, now = Date.now()) {
  return licenseMode(tier, now) !== null;
}

function licenseRank(l, preferProfessional) {
  const s = `${l.slug || ''} ${l.name || ''}`.toLowerCase();
  if (/professional|profesyonel/.test(s)) return preferProfessional ? 0 : 2;
  if (/standard|standart/.test(s)) return 1;
  if (/personal|ki[sş]isel/.test(s)) return preferProfessional ? 2 : 0;
  return 3;
}

// Picks a license that is free right now: { offerId, mode, slug } or null.
// The preferred license wins; between equals, add-to-library beats checkout.
export function pickLicense(licenses, preferProfessional = true, now = Date.now()) {
  const free = [];
  for (const l of licenses || []) {
    const mode = l && l.offerId ? licenseMode(l.priceTier, now) : null;
    if (mode) free.push({ l, mode });
  }
  if (!free.length) return null;
  free.sort((a, b) => licenseRank(a.l, preferProfessional) - licenseRank(b.l, preferProfessional) || (a.mode === 'library' ? 0 : 1) - (b.mode === 'library' ? 0 : 1));
  return { offerId: free[0].l.offerId, mode: free[0].mode, slug: free[0].l.slug || null };
}

// Offer id of a license that is free right now (see pickLicense).
export function chooseOffer(licenses, preferProfessional = true, now = Date.now()) {
  const pick = pickLicense(licenses, preferProfessional, now);
  return pick ? pick.offerId : null;
}

// Search results -> claim candidates. Search results only carry the offer id
// of the cheapest license (startingPrice); when a free Professional license
// also exists and is preferred, the listing detail is needed for its offer id.
// A bundle cannot be added to the library; its page only sells it, for 0.
export function parseSearch(json, preferProfessional = true) {
  const results = (json && Array.isArray(json.results) && json.results) || [];
  const items = [];
  for (const r of results) {
    if (!r || !r.uid) continue;
    const sp = r.startingPrice;
    const startOffer = sp && Number(sp.price) === 0 && sp.offerId ? sp.offerId : null;
    const licenses = Array.isArray(r.licenses) ? r.licenses : [];
    const proFree = licenses.some((l) => /professional|profesyonel/i.test(`${l.slug || ''} ${l.name || ''}`) && tierIsFreeNow(l.priceTier));
    const otherLicenses = licenses.length > 1;
    const item = { uid: r.uid, title: r.title || r.uid, offerId: startOffer };
    if (startOffer && r.listingType === 'bundle') items.push({ ...item, mode: 'checkout', needsDetail: false, bundle: true });
    else items.push({ ...item, mode: startOffer ? 'library' : null, needsDetail: !startOffer || (preferProfessional && proFree && otherLicenses) });
  }
  const next = (json && json.cursors && json.cursors.next) || null;
  return { items, next };
}

// The smallest version of the first picture that is wide enough for the popup.
function pickThumbnail(thumbnails) {
  const first = Array.isArray(thumbnails) && thumbnails[0];
  const images = ((first && first.images) || []).filter((i) => i && i.width > 0).sort((a, b) => a.width - b.width);
  const img = images.find((i) => i.width >= 320) || images.at(-1);
  return img ? pictureUrl(img.url, PICTURE_DOMAINS.fab) : null;
}

// The "limited-time free" blade on the Fab home page.
export function parseBlade(json, preferProfessional = true, now = Date.now()) {
  const tiles = (json && Array.isArray(json.tiles) && json.tiles) || [];
  const items = [];
  for (const t of tiles) {
    const l = t && t.listing;
    if (!l || !l.uid) continue;
    const pick = pickLicense(l.licenses, preferProfessional, now);
    const ends = (l.licenses || [])
      .map((x) => x && x.priceTier && x.priceTier.discountEndDate)
      .filter(Boolean)
      .sort();
    items.push({
      uid: l.uid,
      title: l.title || l.uid,
      offerId: pick ? pick.offerId : null,
      mode: pick ? pick.mode : null,
      needsDetail: !pick,
      endDate: ends[0] || null,
      image: pickThumbnail(l.thumbnails),
    });
  }
  return items;
}

/* ------------------------------ checkout ------------------------------ */

// fab.com's "Buy now" opens Epic's checkout with these parameters
// (WebPurchaseIntegration requestPurchaseV2: offers are
// "<qty>-<namespace>-<offerId>-<membershipId>-<giftId>").
export function fabCheckoutUrl(offerId, { base, namespace, merchantGroup, salesChannel, lang = 'en-US' }) {
  const p = new URLSearchParams();
  p.set('highlightColor', '26bbff');
  p.set('lang', lang);
  p.set('merchantGroup', merchantGroup);
  p.set('offers', `1-${namespace}-${offerId}--`);
  p.set('salesChannel', salesChannel);
  p.set('showNavigation', 'true');
  return `${base}?${p}`;
}

// "<OS>-Store-FabWeb", as the site derives it from the user agent.
export function fabSalesChannel(userAgent = '') {
  const os = /iPhone|iPad|iPod/.test(userAgent)
    ? 'iOS'
    : /Android/.test(userAgent)
      ? 'Android'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(userAgent)
          ? 'Mac'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : 'Other';
  return `${os}-Store-FabWeb`;
}

// The live offer namespace from the page's embedded config, if present.
export function namespaceFromConfig(html) {
  const m = typeof html === 'string' && html.match(/"epicFabLiveNamespace"\s*:\s*"([0-9a-f]{32})"/);
  return m ? m[1] : null;
}

export function retryAfterMs(header, fallbackMs = 30e3) {
  if (!header) return fallbackMs;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.min(10 * 60e3, Math.max(1e3, secs * 1000));
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.min(10 * 60e3, Math.max(1e3, at - Date.now())) : fallbackMs;
}

function messageOf(r) {
  const j = r && r.json;
  if (j && typeof j === 'object') {
    const m = j.detail || j.message || j.error || (Array.isArray(j.errors) && j.errors[0] && (j.errors[0].message || j.errors[0]));
    if (m) return typeof m === 'string' ? m : JSON.stringify(m);
  }
  return (r && (r.text || r.error)) || '';
}

// Classifies the response of POST /i/listings/{uid}/add-to-library.
// message: the server's own text; code: our own reasons, worded by the caller.
export function classifyAddResult(r) {
  if (!r) return { kind: 'retry', code: 'noResponse', message: '' };
  if (r.error === 'csrf_missing') return { kind: 'auth', code: 'csrfMissing', message: '' };
  if (r.ok) return { kind: 'ok' };
  if (r.challenge) return { kind: 'challenge', message: '' };
  const message = String(messageOf(r)).slice(0, 200);
  if (r.status === 429) return { kind: 'rate', waitMs: retryAfterMs(r.retryAfter), message };
  if (/already|zaten/i.test(message)) return { kind: 'owned', message };
  if (r.status === 401) return { kind: 'terms', message };
  if (r.status === 403) return { kind: 'auth', message };
  if (r.status === 0 || r.status >= 500) return { kind: 'retry', message: message || `HTTP ${r.status}` };
  return { kind: 'failed', message: message || `HTTP ${r.status}` };
}
