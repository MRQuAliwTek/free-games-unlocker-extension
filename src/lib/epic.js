// Epic Games Store: discover free offers and claim them through the regular
// checkout page, driven by src/content/epic-purchase.js. Only that needs a tab.

import { EPIC, PLATFORM_NAMES, ST } from './constants.js';
import { addLog, countClaimed, read, write, recordItems, setAccountName, shouldAttempt, clearAttention } from './storage.js';
import { execInTab, navigate, TabClosedError, tabWhere } from './browser.js';
import { checkoutWorks, endStep, requireAccount } from './attention.js';
import { networkIsBack, visitStore } from './site.js';
import { epicPageInfo, epicProductCta, epicCheckoutFrames } from './page-functions.js';
import { startCheckoutJob, checkoutJobOfTab } from './checkout.js';
import {
  parseWeeklyFeed,
  purchaseUrl,
  productUrl,
  offerKey,
  isFreeClaimable,
  offerToCandidate,
  CATALOG_CATEGORIES,
  SEARCH_QUERY,
  buildMappingQuery,
  parseMappings,
  buildOffersQuery,
  parseOffers,
  buildEntitlementQuery,
  parseEntitlements,
  ownsAny,
  BASE_GAMES_QUERY,
  parseBaseGames,
  parseFreeLinks,
  retryThisRun,
} from './epic-parse.js';
import { sleep, jitter, chunk, countryFromLanguage, errorMessage } from './util.js';
import { t } from './i18n.js';
import { describeCheckout, kindLabel } from './messages.js';

const PRIORITY = { weekly: 0, featured: 1, games: 2, addons: 3, demos: 4 };
// Checkout results that can hide a successful order: the checkout may close
// itself right after the order, before its script reports.
const UNCLEAR = ['timeout', 'error', 'no_button'];

/* ------------------------------------------------------------------------ */

export function epicCountry(settingsEpic) {
  if (settingsEpic.country) return settingsEpic.country;
  let lang = 'en-US';
  try {
    lang = chrome.i18n.getUILanguage();
  } catch {
    lang = (self.navigator && self.navigator.language) || 'en-US';
  }
  return countryFromLanguage(lang);
}

async function fetchWeeklyFeed(country) {
  const url = `${EPIC.PROMO_FEED}?locale=en-US&country=${country}&allowCountries=${country}`;
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(3000 * attempt); // network hiccups (seen right after browser start)
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseWeeklyFeed(await res.json());
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

async function saveWeeklyCache(weekly, keyBySlug = new Map()) {
  await write('epic:weekly', {
    fetchedAt: Date.now(),
    current: weekly.current.map((w) => ({
      title: w.title,
      endDate: w.endDate,
      url: productUrl(w.slug, w.pageType),
      key: w.vault ? keyBySlug.get(w.slug) || null : w.key,
      offer: [w.ns, w.offerId],
      image: w.image,
    })),
    upcoming: weekly.upcoming.map((u) => ({
      title: u.title,
      startDate: u.startDate,
      endDate: u.endDate,
      url: u.mystery ? null : productUrl(u.slug, u.pageType),
      mystery: u.mystery,
    })),
  });
}

function graphQLError(json) {
  const e = json && json.errors && json.errors[0];
  return e ? e.message || t('epic.graphqlError') : null;
}

// What one request did not find out is left out, unless the user stopped the run.
async function leftOut(ctx, e, key, params) {
  if (ctx.cancelled) throw e;
  await addLog('warn', 'epic', t(key, { ...params, error: errorMessage(e) }));
}

async function fetchOffers(ctx, gql, pairs, country) {
  const out = new Map();
  for (const part of chunk(pairs, 20)) {
    try {
      const json = await gql(buildOffersQuery(part, country));
      for (const o of parseOffers(json)) out.set(offerKey(o.namespace, o.id), o);
    } catch (e) {
      await leftOut(ctx, e, 'epic.offersFailed');
    }
  }
  return out;
}

// Product page slugs -> free offers (giveaways, "Free" items on the free games page).
async function resolveSlugs(ctx, gql, list, country) {
  const bySlug = new Map();
  for (const x of list) if (x.slug && !bySlug.has(x.slug)) bySlug.set(x.slug, x);
  const mapped = new Map();
  for (const part of chunk([...bySlug.keys()], 20)) {
    try {
      const json = await gql(buildMappingQuery(part));
      for (const [slug, m] of parseMappings(json)) mapped.set(slug, m);
    } catch (e) {
      await leftOut(ctx, e, 'epic.mappingFailed');
    }
  }
  const pairs = [...new Map([...mapped.values()].map((m) => [offerKey(m.ns, m.offerId), [m.ns, m.offerId]])).values()];
  const offers = await fetchOffers(ctx, gql, pairs, country);
  const out = [];
  const now = Date.now();
  for (const [slug, m] of mapped) {
    const offer = offers.get(offerKey(m.ns, m.offerId));
    const meta = bySlug.get(slug);
    if (offer && isFreeClaimable(offer, now)) {
      out.push(offerToCandidate(offer, meta.source, { slug, pageType: meta.pageType, title: meta.title }));
    }
  }
  return out;
}

// A free offer as the catalog keeps it.
const toRow = (c) => [c.ns, c.offerId, c.title, c.slug, c.pageType];

// What the free games page recommends. These come before the rest of the catalog.
async function fetchFeatured(ctx, site, gql, country) {
  const { ok, text, status, error } = await site.api(EPIC.FREE_GAMES_PAGE, { maxText: 4e6 });
  if (!ok) throw new Error(error || `HTTP ${status}`);
  const links = parseFreeLinks(text).map((link) => ({ ...link, source: 'featured' }));
  return (await resolveSlugs(ctx, gql, links, country)).map(toRow);
}

async function fetchCatalogGroup(ctx, gql, group, country) {
  const rows = [];
  const seen = new Set();
  const now = Date.now();
  for (const category of CATALOG_CATEGORIES[group]) {
    let start = 0;
    let total = Infinity;
    let pages = 0;
    while (start < total && pages < 80) {
      const json = await gql(SEARCH_QUERY, { category, count: 40, country, locale: 'en-US', start, freeGame: true });
      const ss = json && json.data && json.data.Catalog && json.data.Catalog.searchStore;
      if (!ss) throw new Error(graphQLError(json) || t('epic.catalogUnreadable'));
      total = (ss.paging && ss.paging.total) || 0;
      const elements = ss.elements || [];
      for (const el of elements) {
        if (!isFreeClaimable(el, now)) continue;
        const key = offerKey(el.namespace, el.id);
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push(toRow(offerToCandidate(el, group)));
      }
      if (!elements.length) break;
      start += elements.length;
      pages += 1;
      await ctx.sleep(jitter(300, 700));
    }
  }
  return rows;
}

// Permanently free games / add-ons / demos, cached for a while (the catalog
// changes slowly and paging through it costs ~50 requests).
// wanted: subset of ['featured', 'games', 'addons', 'demos'].
async function loadCatalog(ctx, site, gql, country, wanted) {
  if (!wanted.length) return [];
  const cache = await read('epic:catalog', null);
  const fresh = !!cache && cache.country === country && Date.now() - cache.at < ctx.settings.epic.catalogCacheHours * 3600e3;
  const lists = fresh ? { ...cache.lists } : {};
  let refreshed = false;
  for (const group of wanted) {
    if (fresh && Array.isArray(lists[group])) continue;
    try {
      lists[group] = await (group === 'featured' ? fetchFeatured(ctx, site, gql, country) : fetchCatalogGroup(ctx, gql, group, country));
      refreshed = true;
    } catch (e) {
      await leftOut(ctx, e, 'epic.catalogFailed', { group });
      if (cache && cache.lists && cache.lists[group]) lists[group] = cache.lists[group];
    }
  }
  if (refreshed) {
    await write('epic:catalog', { at: Date.now(), country, lists });
    const counts = wanted.map((g) => `${g}: ${(lists[g] || []).length}`).join(', ');
    await addLog('info', 'epic', t('epic.catalogUpdated', { counts }));
  }
  const out = [];
  for (const group of wanted) {
    for (const row of lists[group] || []) {
      out.push({ key: offerKey(row[0], row[1]), ns: row[0], offerId: row[1], title: row[2], slug: row[3] || null, pageType: row[4] || 'p', source: group });
    }
  }
  return out;
}

async function checkEntitlements(ctx, gql, candidates) {
  const owned = new Map();
  let authError = false;
  for (const part of chunk(candidates, 25)) {
    try {
      const json = await gql(buildEntitlementQuery(part.map((c) => [c.ns, c.offerId])));
      const res = parseEntitlements(json);
      if (res.authError && res.owned.size === 0) {
        authError = true;
        break;
      }
      for (const [k, v] of res.owned) owned.set(k, v);
    } catch (e) {
      if (ctx.cancelled) throw e;
      authError = true;
      break;
    }
    await ctx.sleep(jitter(150, 400));
  }
  return { owned, authError };
}

function resultToStatus(res) {
  switch (res.status) {
    case 'claimed':
      return ST.CLAIMED;
    case 'owned':
      return ST.OWNED;
    case 'unavailable':
      return ST.UNAVAILABLE;
    case 'requires_base':
      return ST.REQUIRES_BASE;
    case 'not_free':
      return ST.NOT_FREE;
    case 'needs_user_timeout':
      return ST.NEEDS_USER;
    case 'login_required':
    case 'tab_closed':
    case 'cancelled':
      return null;
    default:
      return ST.FAILED;
  }
}

// Asks Epic directly whether the offer is in the library (true/false/null).
async function verifyOwned(gql, c) {
  try {
    const { owned } = parseEntitlements(await gql(buildEntitlementQuery([[c.ns, c.offerId]])));
    return owned.has(c.key) ? owned.get(c.key) : null;
  } catch {
    return null;
  }
}

// Epic's answer, retried for a while: the library can lag a few seconds
// behind an order (true / false / null).
async function confirmOwned(ctx, gql, c, ms = 20e3) {
  const until = Date.now() + ms;
  for (;;) {
    const owned = await verifyOwned(gql, c);
    if (owned === true || ctx.cancelled || Date.now() >= until) return owned;
    await ctx.sleep(4000).catch(() => {}); // the run was stopped
  }
}

// Whether the item belongs to a game that the account does not have. Epic does
// not give it to such an account, but its checkout does not always say why.
async function needsBaseGame(gql, c, country) {
  try {
    const games = parseBaseGames(await gql(BASE_GAMES_QUERY, { namespace: c.ns, country }));
    if (!games.length || games.includes(c.offerId)) return false;
    return ownsAny(await gql(buildEntitlementQuery(games.map((id) => [c.ns, id])))) === false;
  } catch {
    return false;
  }
}

// Waits for a checkout job while asking Epic every few seconds whether the
// item is in the library: the checkout frame the product page opens closes
// itself after the order, often before its script can report.
async function waitForJobOrOwned(job, gql, c) {
  let waiting = true;
  (async () => {
    await sleep(8000);
    while (waiting && !job.done) {
      if ((await verifyOwned(gql, c)) === true) job.resolve({ status: 'claimed', via: 'verify' });
      else await sleep(5000);
    }
  })().catch(() => {});
  try {
    return await job.promise;
  } finally {
    waiting = false;
  }
}

// Where the tab was when no checkout script answered, for the log: the page
// and the checkout frames on it.
async function whereIs(tabId) {
  const page = (await tabWhere(tabId)) || t('checkout.unseenAddress');
  const frames = await execInTab(tabId, epicCheckoutFrames, [], 'ISOLATED').catch(() => null);
  return Array.isArray(frames) && frames.length ? `${page}; ${frames.join(', ')}` : page;
}

async function describeResult(tabId, res) {
  const text = describeCheckout(res);
  return res.status === 'timeout' && !res.contacted ? t('checkout.where', { message: text, where: await whereIs(tabId) }) : text;
}

async function claimOne(ctx, tabId, gql, c) {
  const s = ctx.settings.epic;
  const spec = { platform: 'epic', tabId, key: c.key, ns: c.ns, offerId: c.offerId, title: c.title, autoAccept: s.autoAcceptAgreements };
  try {
    // Route 1: the offer's checkout page, opened directly.
    let job = startCheckoutJob(spec);
    await navigate(tabId, purchaseUrl(c.ns, c.offerId), { wait: false });
    let res = await job.promise;
    if (UNCLEAR.includes(res.status) && (await verifyOwned(gql, c)) === true) {
      return { status: 'claimed', via: 'verify' };
    }
    const noScript = res.status === 'timeout' && !res.contacted;
    if (!c.slug || !(res.status === 'no_button' || noScript)) {
      return noScript ? { status: 'timeout', message: await describeResult(tabId, res) } : res;
    }

    // Route 2: the product page's "Get" button. The store opens its checkout
    // in a frame (payment-website-pci.ol.epicgames.com), where the same
    // content script runs. A DLC without a page of its own opens its game's
    // page, so a result there only counts once Epic lists this very item.
    const first = await describeResult(tabId, res);
    job = startCheckoutJob({ ...spec, contactTimeoutMs: 75e3 }); // page load + "Get" + checkout frame
    await navigate(tabId, productUrl(c.slug, c.pageType), { wait: true });
    const cta = await execInTab(tabId, epicProductCta, [true, 20000], 'ISOLATED');
    if (!cta || cta.state !== 'clicked') {
      job.resolve({ status: 'cancelled' });
      if (cta && (cta.state === 'requires_base' || cta.state === 'unavailable')) return { status: cta.state };
      if (cta && cta.state === 'owned') {
        const owned = await verifyOwned(gql, c);
        if (owned === true) return { status: 'owned' };
        if (owned === false) return { status: 'error', message: t('epic.otherItem', { first }) };
      }
      return { status: 'error', message: t('epic.noButtonAnywhere', { first }).trim() };
    }
    res = await waitForJobOrOwned(job, gql, c);
    if ((res.status === 'claimed' || res.status === 'owned') && res.via !== 'verify') {
      return (await confirmOwned(ctx, gql, c)) === false ? { status: 'error', message: t('epic.otherItem', { first }) } : res;
    }
    if (UNCLEAR.includes(res.status)) {
      if ((await verifyOwned(gql, c)) === true) return { status: 'claimed', via: 'verify' };
      return { status: 'error', message: t('epic.routes', { first, second: await describeResult(tabId, res) }) };
    }
    return res;
  } catch (e) {
    if (e instanceof TabClosedError) return { status: 'tab_closed' };
    return { status: 'error', message: errorMessage(e) };
  } finally {
    const job = checkoutJobOfTab(tabId);
    if (job && job.key === c.key) job.resolve({ status: 'cancelled' });
  }
}

/* ------------------------------------------------------------------------ */

// An offer to ask about: a current giveaway, or else a game of the catalog.
async function anyOffer() {
  const { current = [] } = await read('epic:weekly', {});
  const { offer } = current.find((w) => w.key) || current[0] || {};
  if (offer) return offer;
  const { lists = {} } = await read('epic:catalog', {});
  const [row] = Object.values(lists).flat();
  return row ? [row[0], row[1]] : null;
}

// Who is signed in: Epic tells by its answer to whether an offer is in the
// library, which it gives to nobody else. In a tab the page says it as well, but
// a "signed out" there can also mean that it has not found out yet.
async function look(api, tabId) {
  const page = tabId === null ? null : await execInTab(tabId, epicPageInfo, [15000]);
  if (tabId !== null) {
    if (!page) throw new Error(t('common.scriptFailed')); // it was loaded again in the meantime
    if (!page.loaded && !page.challenge) return { ...page, error: `“${page.title || t('common.untitled')}”` };
    if (page.challenge || page.loggedIn) return page;
  }
  const offer = await anyOffer();
  if (!offer) return page || { loaded: false };
  const { ok, json, status, challenge, error } = await api('/graphql', { method: 'POST', json: { query: buildEntitlementQuery([offer]), variables: {} } });
  const { owned, authError } = parseEntitlements(json);
  return { ...page, loaded: owned.size > 0 || authError || (!!page && ok), loggedIn: owned.size > 0, status, challenge, error };
}

export const store = { home: EPIC.FREE_GAMES_PAGE, login: EPIC.LOGIN_PAGE, renew: EPIC.LOGIN_PAGE, look };

export async function runEpic(ctx) {
  const s = ctx.settings.epic;
  const allFree = ctx.settings.claimMode === 'all';
  const country = epicCountry(s);

  // 1) Giveaway feed (public endpoint; also used to schedule the next run).
  let weekly = null;
  try {
    weekly = await fetchWeeklyFeed(country).catch(async (e) => {
      if (await networkIsBack(ctx, EPIC.STORE)) return fetchWeeklyFeed(country);
      throw e;
    });
    await saveWeeklyCache(weekly);
    ctx.hintNextChange(weekly.nextChange);
  } catch (e) {
    await addLog('warn', 'epic', t('epic.feedFailed', { error: errorMessage(e) }));
  }

  return visitStore(ctx, store, async (site, summary) => {
    // The name is only on the page, so it stays as it is while no tab is needed.
    const saveName = () => (site.info.displayName ? setAccountName('epic', site.info.displayName) : undefined);
    if (!site.info.loggedIn) {
      await setAccountName('epic', null);
      return endStep(ctx, 'login');
    }
    await saveName();

    const gql = async (query, variables = {}) => {
      const { json, status, error } = await site.api('/graphql', { method: 'POST', json: { query, variables } });
      if (!json) throw new Error(t('epic.graphqlFailed', { status: status || error }));
      return json;
    };

    // 2) Candidates.
    ctx.setPhase(t('phase.collecting'));
    const cands = new Map();
    const add = (c) => {
      if (c && c.ns && c.offerId && !cands.has(c.key)) cands.set(c.key, c);
    };
    const toResolve = (site.info.freeNow || []).map((link) => ({ ...link, source: 'weekly', title: '' }));
    for (const w of weekly ? weekly.current : []) {
      if (!w.vault) add({ key: w.key, ns: w.ns, offerId: w.offerId, title: w.title, slug: w.slug, pageType: w.pageType, source: 'weekly' });
      else if (w.slug) toResolve.unshift({ slug: w.slug, pageType: w.pageType, source: 'weekly', title: w.title });
    }
    const resolved = await resolveSlugs(ctx, gql, toResolve, country);
    resolved.forEach(add);
    if (weekly) await saveWeeklyCache(weekly, new Map(resolved.map((c) => [c.slug, c.key])));
    const catalogGroups = allFree ? ['featured', 'games', ...(s.freeAddons ? ['addons'] : []), ...(s.demos ? ['demos'] : [])] : [];
    (await loadCatalog(ctx, site, gql, country, catalogGroups)).forEach(add);

    // 3) Skip what we already handled, then ask Epic (in batches, priority
    //    first) what is already owned, until this run's queue is full.
    const now = Date.now();
    const items = await read('epic:items', {});
    const isCapped = (c) => c.source !== 'weekly' && c.source !== 'featured';
    const todo = [...cands.values()].filter((c) => retryThisRun(c.source, items[c.key]) || shouldAttempt(items[c.key], now));
    todo.sort((a, b) => (PRIORITY[a.source] ?? 9) - (PRIORITY[b.source] ?? 9));
    const queue = [];
    let room = s.maxClaimsPerRun;
    let later = 0;
    let checked = 0;
    let entitlementsWork = true;
    for (const part of chunk(todo, 25)) {
      if (room <= 0 && part.every(isCapped)) break;
      ctx.setPhase(t('phase.ownership', { done: checked + part.length, total: todo.length }));
      let owned = new Map();
      if (entitlementsWork) {
        const ent = await checkEntitlements(ctx, gql, part);
        if (ent.authError) {
          entitlementsWork = false;
          await addLog('warn', 'epic', t('epic.noEntitlements'));
        }
        owned = ent.owned;
      }
      const alreadyOwned = part.filter((c) => owned.get(c.key) === true);
      if (alreadyOwned.length) {
        await recordItems('epic:items', alreadyOwned.map((c) => ({ id: c.key, title: c.title, status: ST.OWNED })));
        summary.owned += alreadyOwned.length;
      }
      for (const c of part) {
        if (owned.get(c.key) === true) continue;
        if (!isCapped(c)) queue.push(c);
        else if (room > 0) {
          room -= 1;
          queue.push(c);
        } else later += 1;
      }
      checked += part.length;
    }
    summary.remaining = later + todo.length - checked;

    // 4) Claim through the checkout page, one by one.
    let stopped = null;
    let consecutiveErrors = 0;
    if (queue.length) {
      if ((await site.openTab()).challenge) return endStep(ctx, 'challenge');
      await saveName();
    }
    for (const [i, c] of queue.entries()) {
      ctx.setPhase(c.title || c.offerId);
      let res = await claimOne(ctx, site.tabId, gql, c);
      if (res.status === 'login_required' && (await site.renew())) res = await claimOne(ctx, site.tabId, gql, c);
      if (resultToStatus(res) === ST.FAILED && (await needsBaseGame(gql, c, country))) res = { status: 'requires_base' };
      if (!['needs_user_timeout', 'login_required'].includes(res.status)) await checkoutWorks('epic');
      const status = resultToStatus(res);
      const message = describeCheckout(res);
      if (status) await recordItems('epic:items', [{ id: c.key, title: c.title, status, message: status === ST.CLAIMED || status === ST.OWNED ? '' : message }]);
      const url = c.slug ? productUrl(c.slug, c.pageType) : null;

      if (res.status === 'claimed') {
        summary.claimed.push(c.title);
        consecutiveErrors = 0;
        await countClaimed('epic');
        await addLog('success', 'epic', t('log.added', { title: c.title }), { url });
      } else if (res.status === 'owned') {
        summary.owned += 1;
        consecutiveErrors = 0;
        await addLog('info', 'epic', t('log.owned', { title: c.title }), { url });
      } else if (res.status === 'login_required') {
        stopped = 'login';
        if (await site.hasEnded()) await endStep(ctx, 'login');
        else await requireAccount(ctx);
        break;
      } else if (res.status === 'tab_closed') {
        if (!ctx.cancelled) await addLog('warn', 'epic', t('log.tabClosed', { name: PLATFORM_NAMES.epic }));
        stopped = 'tab_closed';
        break;
      } else if (res.status === 'needs_user_timeout') {
        await addLog('warn', 'epic', t('log.needsUserTimeout', { what: kindLabel(res.message), title: c.title }), { url });
        stopped = 'needs_user';
        break;
      } else if (res.status === 'cancelled') {
        stopped = 'cancelled';
        break;
      } else if (['unavailable', 'requires_base', 'not_free'].includes(res.status)) {
        consecutiveErrors = 0;
        const why = t({ unavailable: 'why.unavailable', requires_base: 'why.requiresBase', not_free: 'why.notFreeCheckout' }[res.status]);
        await addLog(res.status === 'not_free' ? 'warn' : 'info', 'epic', t('log.skipped', { reason: why, title: c.title }), { url });
      } else {
        summary.failed += 1;
        consecutiveErrors += 1;
        await addLog('warn', 'epic', t('log.failed', { title: c.title, reason: message }), { url });
        if (consecutiveErrors >= 3) {
          stopped = await endStep(ctx, 'errors');
          break;
        }
      }
      if (i < queue.length - 1) await ctx.sleep(jitter(s.minDelaySec * 1000, s.maxDelaySec * 1000));
    }
    if (!stopped && !summary.remaining) await clearAttention('epic');
    return stopped;
  });
}
