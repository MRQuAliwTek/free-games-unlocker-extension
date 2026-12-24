// Pure helpers for Epic Games Store data (no chrome.* usage; unit tested).

import { parseDate, pictureUrl } from './util.js';
import { PICTURE_DOMAINS, ST } from './constants.js';

const ID_RX = /^[A-Za-z0-9_-]{1,64}$/;
const SLUG_RX = /^[A-Za-z0-9][\w.\p{Pd}]{0,150}$/u; // some have other dashes in them

export const offerKey = (ns, offerId) => `${ns}:${offerId}`;

export function purchaseUrl(ns, offerId) {
  const params = new URLSearchParams({
    highlightColor: '0078f2',
    offers: `1-${ns}-${offerId}`,
    orderId: '',
    purchaseToken: '',
    showNavigation: 'true',
    lang: 'en-US',
  });
  return `https://store.epicgames.com/purchase?${params}`;
}

export function productUrl(slug, pageType = 'p') {
  if (!slug) return null;
  return `https://store.epicgames.com/${pageType === 'bundles' ? 'bundles' : 'p'}/${encodeURIComponent(slug)}?lang=en-US`;
}

function cleanSlug(s) {
  if (typeof s !== 'string') return null;
  const v = s.replace(/\/home$/, '').trim();
  if (!v || v === '[]' || /^\[.*\]$/.test(v) || !SLUG_RX.test(v)) return null;
  return v;
}

// Best product-page slug for a catalog element (offer page first).
export function deriveSlug(el) {
  if (!el) return null;
  const fromList = (list, types) => {
    for (const m of list || []) {
      if (m && types.includes(m.pageType)) {
        const s = cleanSlug(m.pageSlug);
        if (s) return s;
      }
    }
    return null;
  };
  return (
    fromList(el.offerMappings, ['offer', 'addon--cms-hybrid', 'productHome']) ||
    fromList(el.catalogNs && el.catalogNs.mappings, ['productHome', 'offer']) ||
    cleanSlug(el.productSlug) ||
    cleanSlug(((el.customAttributes || []).find((a) => a && a.key === 'com.epicgames.app.productSlug') || {}).value) ||
    null
  );
}

function flattenPromos(list) {
  const out = [];
  for (const group of list || []) {
    for (const p of (group && group.promotionalOffers) || []) out.push(p);
  }
  return out;
}

function isVault(el) {
  if (el.isCodeRedemptionOnly) return true;
  return (el.categories || []).some((c) => c && /^freegames\/vaulted/.test(c.path || ''));
}

// Parses the freeGamesPromotions feed.
// current: giveaways running right now (price 0 during an active window)
// upcoming: announced giveaways (for display and scheduling)
// nextChange: earliest future start/end timestamp, to schedule the next run
export function parseWeeklyFeed(json, now = Date.now()) {
  const elements = (json && json.data && json.data.Catalog && json.data.Catalog.searchStore && json.data.Catalog.searchStore.elements) || [];
  const current = [];
  const upcoming = [];
  const boundaries = [];

  for (const el of elements) {
    if (!el || !el.id || !el.namespace) continue;
    const promos = el.promotions || {};
    const active = flattenPromos(promos.promotionalOffers);
    const future = flattenPromos(promos.upcomingPromotionalOffers);
    const slug = deriveSlug(el);
    const pageType = el.offerType === 'BUNDLE' ? 'bundles' : 'p';
    const image = pickImage(el.keyImages);
    const price = el.price && el.price.totalPrice;

    for (const p of [...active, ...future]) {
      const s = parseDate(p.startDate);
      const e = parseDate(p.endDate);
      if (s && s > now) boundaries.push(s);
      if (e && e > now) boundaries.push(e);
    }

    const running = active.find((p) => {
      const s = parseDate(p.startDate);
      const e = parseDate(p.endDate);
      return (!s || s <= now) && (!e || e > now);
    });
    const freeNow = running && price && price.discountPrice === 0;
    if (freeNow) {
      const vault = isVault(el);
      current.push({
        key: offerKey(el.namespace, el.id),
        ns: el.namespace,
        offerId: el.id,
        title: el.title,
        slug,
        pageType,
        vault, // placeholder offer: must be resolved through the product page slug
        endDate: running.endDate || null,
        image,
        originalPrice: price.originalPrice,
      });
      continue;
    }

    const next = future.find((p) => {
      const pct = p.discountSetting && p.discountSetting.discountPercentage;
      return pct === 0 && parseDate(p.startDate) > now;
    });
    if (next) {
      upcoming.push({
        title: el.title,
        slug,
        pageType,
        startDate: next.startDate,
        endDate: next.endDate,
        image,
        mystery: !slug || /mystery/i.test(el.title || ''),
      });
    }
  }

  boundaries.sort((a, b) => a - b);
  upcoming.sort((a, b) => (parseDate(a.startDate) || 0) - (parseDate(b.startDate) || 0));
  return { current, upcoming, nextChange: boundaries[0] || null };
}

// The products that the free games page calls free, from its text. The current
// giveaways are not among them: a script puts them there, out of the feed.
//   -> [{ slug, pageType }]
export function parseFreeLinks(html) {
  const links = new Map();
  for (const part of String(html || '').split(/<a\s/).slice(1)) {
    const m = /^[^>]*?\bhref="(?:https:\/\/store\.epicgames\.com)?(?:\/[a-z]{2}(?:-[A-Z]{2})?)?\/(p|bundles)\/([\w.-]+)/.exec(part);
    const inside = part.slice(part.indexOf('>') + 1).split('</a>')[0].replace(/<[^>]*>/g, ' ');
    if (m && /\bfree\b/i.test(inside)) links.set(`${m[1]}/${m[2]}`, { slug: m[2], pageType: m[1] });
  }
  return [...links.values()];
}

// The originals are 2560 px wide; the store scales them on request.
function pickImage(images) {
  const list = images || [];
  const pref = ['OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail', 'OfferImageTall'];
  for (const type of pref) {
    const img = list.find((i) => i && i.type === type && i.url);
    const url = img && pictureUrl(img.url, PICTURE_DOMAINS.epic);
    if (url) return url.includes('?') ? url : `${url}?resize=1&w=640&quality=medium`;
  }
  return null;
}

// Is a catalog offer claimable for free right now?
export function isFreeClaimable(offer, now = Date.now()) {
  if (!offer || !offer.id || !offer.namespace) return false;
  if (offer.isCodeRedemptionOnly) return false;
  if (offer.status && offer.status !== 'ACTIVE') return false;
  const price = offer.price && offer.price.totalPrice;
  if (!price || price.discountPrice !== 0) return false;
  const eff = parseDate(offer.effectiveDate);
  if (eff && eff > now) return false; // "coming soon"
  const exp = parseDate(offer.expiryDate);
  if (exp && exp <= now) return false;
  return true;
}

// Items on the free games page that failed get this many tries on consecutive
// runs before the normal back-off applies.
export const FEATURED_QUICK_RETRIES = 4;

// Should an item tried before be tried again in this run, regardless of the
// back-off? Giveaways (source 'weekly') only last a day or a week and are only
// candidates while they run: one that failed, or whose checkout did not look
// free yet, is tried on every run until it is claimed or over.
export function retryThisRun(source, record) {
  if (!record) return false;
  if (source === 'weekly') return record.s === ST.FAILED || record.s === ST.NOT_FREE;
  if (source === 'featured') return record.s === ST.FAILED && (record.n || 0) < FEATURED_QUICK_RETRIES;
  return false;
}

export function offerToCandidate(offer, source, extra = {}) {
  return {
    key: offerKey(offer.namespace, offer.id),
    ns: offer.namespace,
    offerId: offer.id,
    title: offer.title || extra.title || '',
    slug: extra.slug || deriveSlug(offer),
    pageType: offer.offerType === 'BUNDLE' ? 'bundles' : extra.pageType || 'p',
    offerType: offer.offerType || null,
    source,
  };
}

/* ------------------------------ GraphQL ------------------------------- */

export const CATALOG_CATEGORIES = {
  games: ['games/edition/base', 'bundles/games|editors|software/edition/base'],
  addons: ['addons|digitalextras'],
  demos: ['games/demo'],
};

export const SEARCH_QUERY = `query fguSearch($category: String, $count: Int, $country: String!, $locale: String, $start: Int, $freeGame: Boolean) {
  Catalog {
    searchStore(category: $category, count: $count, country: $country, allowCountries: $country, locale: $locale, start: $start, sortBy: "releaseDate", sortDir: "DESC", freeGame: $freeGame) {
      elements {
        title id namespace offerType status isCodeRedemptionOnly effectiveDate expiryDate productSlug urlSlug
        catalogNs { mappings(pageType: "productHome") { pageSlug pageType } }
        offerMappings { pageSlug pageType }
        price(country: $country) { totalPrice { discountPrice originalPrice currencyCode } }
      }
      paging { count total }
    }
  }
}`;

export function buildMappingQuery(slugs) {
  const fields = slugs
    .filter((s) => SLUG_RX.test(s))
    .map((s, i) => `m${i}: mapping(pageSlug: ${JSON.stringify(s)}) { pageSlug pageType sandboxId productId mappings { offerId } }`);
  return `query fguMap { StorePageMapping { ${fields.join(' ')} } }`;
}

export function parseMappings(json) {
  const data = json && json.data && json.data.StorePageMapping;
  const out = new Map();
  if (!data) return out;
  for (const m of Object.values(data)) {
    if (m && m.pageSlug && m.sandboxId && m.mappings && m.mappings.offerId) {
      out.set(m.pageSlug, { ns: m.sandboxId, offerId: m.mappings.offerId, pageType: m.pageType });
    }
  }
  return out;
}

export function buildOffersQuery(pairs, country) {
  const c = JSON.stringify(/^[A-Z]{2}$/.test(country) ? country : 'US');
  const fields = pairs
    .filter(([ns, id]) => ID_RX.test(ns) && ID_RX.test(id))
    .map(
      ([ns, id], i) =>
        `o${i}: catalogOffer(namespace: ${JSON.stringify(ns)}, id: ${JSON.stringify(id)}, locale: "en-US") { title id namespace offerType status isCodeRedemptionOnly effectiveDate expiryDate offerMappings { pageSlug pageType } catalogNs { mappings(pageType: "productHome") { pageSlug pageType } } price(country: ${c}) { totalPrice { discountPrice originalPrice currencyCode } } }`,
    );
  return `query fguOffers { Catalog { ${fields.join(' ')} } }`;
}

export function parseOffers(json) {
  const data = json && json.data && json.data.Catalog;
  return data ? Object.values(data).filter(Boolean) : [];
}

// The games that the add-ons of a namespace belong to.
export const BASE_GAMES_QUERY = `query fguBase($namespace: String!, $country: String!) {
  Catalog {
    searchStore(namespace: $namespace, category: "games/edition/base", count: 20, country: $country, allowCountries: $country, locale: "en-US") { elements { id } }
  }
}`;

export function parseBaseGames(json) {
  const found = json && json.data && json.data.Catalog && json.data.Catalog.searchStore;
  return ((found && found.elements) || []).map((el) => el && el.id).filter(Boolean);
}

export function buildEntitlementQuery(pairs) {
  const fields = pairs
    .filter(([ns, id]) => ID_RX.test(ns) && ID_RX.test(id))
    .map(
      ([ns, id], i) =>
        `e${i}: entitledOfferItems(namespace: ${JSON.stringify(ns)}, offerId: ${JSON.stringify(id)}) { namespace offerId entitledToAllItemsInOffer entitledToAnyItemInOffer }`,
    );
  return `query fguEnt { Launcher { ${fields.join(' ')} } }`;
}

// Returns { owned: Map(key -> boolean), authError: boolean }.
export function parseEntitlements(json) {
  const owned = new Map();
  const errors = (json && json.errors) || [];
  const authError = errors.some((e) => e && (e.status === 401 || e.status === 403 || /authentication|401/i.test(e.message || '')));
  const data = json && json.data && json.data.Launcher;
  if (data) {
    for (const e of Object.values(data)) {
      if (e && e.namespace && e.offerId) owned.set(offerKey(e.namespace, e.offerId), !!e.entitledToAllItemsInOffer);
    }
  }
  return { owned, authError };
}

// Whether anything of these offers is in the library, or null when Epic does
// not say.
export function ownsAny(json) {
  const offers = Object.values((json && json.data && json.data.Launcher) || {}).filter(Boolean);
  return offers.length ? offers.some((e) => e.entitledToAllItemsInOffer || e.entitledToAnyItemInOffer) : null;
}
