// GOG: the giveaway on the home page and, in "all" mode, the permanently free
// games. The giveaway is claimed with the request its own button makes. Free
// games are put into an order of their own, so the user's cart is not touched,
// and the order is completed the way the site's checkout does it for a free
// one. That happens only when GOG itself calls the order free and its total is
// 0. Everything runs inside a www.gog.com tab.

import { GOG, PLATFORM_NAMES, ST } from './constants.js';
import { addLog, read, write, setAccountName, clearAttention } from './storage.js';
import { execInTab } from './browser.js';
import { requireLogin } from './attention.js';
import { openLedger, newSummary } from './ledger.js';
import { pageFetch, gogPageInfo } from './page-functions.js';
import { parseGiveaway, buildCatalogUrl, parseCatalog, parseOwned, checkOrder, orderState, classifyAnswer } from './gog-parse.js';
import { chunk, sleep, jitter } from './util.js';
import { t } from './i18n.js';

const BEARER = { Authorization: { global: 'gogAccessToken', prefix: 'Bearer ' } };
const CONFIRM_TRIES = 10;
// Why an order was not completed (see checkOrder).
const ORDER_TEXT = {
  owned: 'gog.orderOwned',
  refused: 'gog.orderRefused',
  otherItems: 'gog.orderOther',
  notFree: 'checkout.notFree',
  unreadable: 'checkout.noTotal',
};

export async function runGog(ctx) {
  const s = ctx.settings.gog;
  const summary = newSummary();

  ctx.setPhase(t('phase.openingStore'));
  const tabId = await ctx.openTab(GOG.HOME);
  try {
    const api = (url, opts) => execInTab(tabId, pageFetch, [url, opts || {}]);

    // 1) Session, and the giveaway, which the popup shows while signed out too.
    const info = await execInTab(tabId, gogPageInfo, [15000]).catch(() => null);
    if (!info || !info.loaded) {
      const what = info ? `“${info.title || t('common.untitled')}”` : t('common.scriptFailed');
      await addLog('warn', 'gog', t('log.pageNotLoaded', { name: PLATFORM_NAMES.gog, what }));
      summary.stopped = 'unreachable';
      return summary;
    }
    const giveaway = parseGiveaway(info.giveaway);
    if (info.sections === null) await addLog('warn', 'gog', t('gog.giveawayUnreadable'));
    else await write('gog:giveaways', { fetchedAt: Date.now(), items: giveaway ? [giveaway] : [] });

    await setAccountName('gog', info.loggedIn ? info.accountName : null);
    if (!info.loggedIn) {
      await requireLogin(ctx);
      summary.stopped = 'login';
      return summary;
    }
    await clearAttention('gog', ['login']);
    const ledger = await openLedger('gog', summary);

    // 2) The giveaway.
    if (giveaway && s.giveaways && !ledger.has(giveaway.key) && ledger.due(giveaway.key, { giveaway: true })) {
      ctx.setPhase(giveaway.title);
      const answer = await claimGiveaway(api);
      if (answer.kind === 'ok') await ledger.added(giveaway);
      else if (answer.kind === 'owned') await ledger.owned(giveaway);
      else if (answer.kind === 'auth') {
        await requireLogin(ctx);
        summary.stopped = 'auth';
        return summary;
      } else await ledger.failed(giveaway, answer.message);
    }

    // 3) The permanently free games.
    if (ctx.settings.claimMode === 'all' && !ctx.cancelled) await claimFreeGames(ctx, api, info, ledger, summary);
    if (ctx.cancelled) summary.stopped = 'cancelled';
    return summary;
  } finally {
    await ctx.closeTab(tabId);
  }
}

async function claimGiveaway(api) {
  const status = await api('/giveaway/status');
  const claimed = (r) => !!r && !!r.json && r.json.isClaimed === true;
  if (claimed(status)) return { kind: 'owned' };
  if (status && status.status === 401) return { kind: 'auth' };
  const answer = classifyAnswer(await api('/giveaway/claim', { method: 'POST', json: {}, tokenHeaders: BEARER }));
  if (answer.kind !== 'ok') return answer;
  // Counts only once GOG says so itself.
  return claimed(await api('/giveaway/status')) ? answer : { kind: 'failed', message: t('common.notConfirmed', { name: PLATFORM_NAMES.gog }) };
}

async function claimFreeGames(ctx, api, info, ledger, summary) {
  const s = ctx.settings.gog;
  const catalog = await freeCatalog(ctx, api, info);
  const owned = parseOwned(((await api('/user/data/games')) || {}).json);
  if (!owned) {
    await addLog('warn', 'gog', t('gog.libraryFailed'));
    return;
  }

  const wanted = catalog.filter((g) => s.demos || !g.demo);
  // A pack appears in the library as the games in it, so the item history
  // counts as well.
  const has = (g) => owned.has(g.key) || ledger.has(g.key);
  const saveScan = () => write('gog:scan', { total: wanted.length, done: wanted.filter(has).length, at: Date.now() });
  await saveScan();

  const todo = wanted.filter((g) => !has(g) && ledger.due(g.key));
  const now = todo.slice(0, s.maxClaimsPerRun);
  if (todo.length > now.length) summary.remaining = todo.length - now.length;

  // What could spoil an order for the others gets one of its own.
  const alone = (g) => g.pack || ledger.knows(g.key);
  const orders = [...chunk(now.filter((g) => !alone(g)), GOG.ORDER_SIZE), ...now.filter(alone).map((g) => [g])];
  for (const games of orders) {
    if (ctx.cancelled) return;
    ctx.setPhase(games.length === 1 ? games[0].title : t('phase.gogOrder', { count: games.length }));
    const { kind, message, missing = [] } = await order(api, info, games);
    if (kind === 'auth') {
      await requireLogin(ctx);
      summary.stopped = 'auth';
      return;
    }
    if (kind === 'retry') {
      await addLog('warn', 'gog', t('gog.orderLater', { reason: message || t('common.noResponse') }));
      return;
    }
    for (const g of missing) await ledger.skipped(g, ST.UNAVAILABLE, t('why.unavailable'));
    const rest = games.filter((g) => !missing.includes(g));
    if (kind === 'ok') for (const g of rest) await ledger.added(g, 'log.addedFreeOrder');
    else if (rest.length === 1) await (kind === 'owned' ? ledger.owned(rest[0]) : ledger.failed(rest[0], message));
    else {
      summary.failed += rest.length;
      for (const g of rest) await ledger.note(g, ST.FAILED, message);
      await addLog('warn', 'gog', t('gog.orderFailed', { count: rest.length, reason: message }));
    }
    await saveScan();
    await sleep(jitter(3000, 6000));
  }
}

// Every free game of the catalog, asked for once a day.
async function freeCatalog(ctx, api, info) {
  const cached = await read('gog:catalog', null);
  if (cached && Date.now() - cached.fetchedAt < GOG.CATALOG_CACHE_MS) return cached.items;
  const games = new Map();
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    if (ctx.cancelled) return [];
    ctx.setPhase(t('phase.collecting'));
    // The catalog answers a page's script only without cookies.
    const r = await api(buildCatalogUrl({ page, country: info.country, currency: info.currency }), { anonymous: true });
    const found = r && r.ok ? parseCatalog(r.json) : null;
    if (!found) {
      await addLog('warn', 'gog', t('gog.catalogFailed', { status: r ? r.status : '?' }));
      return cached ? cached.items : [...games.values()];
    }
    for (const g of found.games) games.set(g.key, g);
    pages = Math.min(found.pages, GOG.MAX_PAGES);
    await sleep(jitter(500, 1000));
  }
  const items = [...games.values()];
  await write('gog:catalog', { fetchedAt: Date.now(), items });
  return items;
}

// Orders free games together, with the requests of the site's own checkout.
//   -> { kind: 'ok' | 'owned' | 'auth' | 'retry' | 'failed', message, missing }
// missing: the games that GOG did not put into the order.
async function order(api, info, games) {
  const place = new URLSearchParams({ locale: 'en-US', countryCode: info.country || 'US', currencyCode: info.currency || 'USD' });
  const post = (path, json) => api(`${GOG.CHECKOUT}${path}${path.includes('?') ? '&' : '?'}${place}`, { method: 'POST', json, tokenHeaders: BEARER });

  const created = await post('?empty=1', {}); // empty: without what is in the user's cart
  const id = created && created.ok && created.json && created.json.publicOrderId;
  if (!id) {
    const { kind, message } = classifyAnswer(created);
    return kind === 'auth' ? { kind } : { kind: 'retry', message };
  }
  const path = `/${encodeURIComponent(id)}`;
  const show = () => api(`${GOG.CHECKOUT}${path}?${place}`, { tokenHeaders: BEARER });

  const missing = [];
  for (const g of games) {
    const answer = classifyAnswer(await post(`${path}/add/${g.key}`));
    if (answer.kind === 'auth' || answer.kind === 'retry') return answer;
    if (answer.kind !== 'ok') missing.push(g);
    await sleep(jitter(400, 900));
  }
  const inOrder = games.filter((g) => !missing.includes(g));
  if (!inOrder.length) return { kind: 'ok', missing };

  const shown = await show();
  if (!shown || !shown.ok) {
    const answer = classifyAnswer(shown);
    return answer.kind === 'ok' ? { kind: 'retry' } : answer;
  }
  const check = checkOrder(shown.json, inOrder.map((g) => g.key));
  if (!check.ok) return { kind: check.code === 'owned' ? 'owned' : 'failed', message: t(ORDER_TEXT[check.code], { message: check.message || '?', total: check.message || '?' }), missing };
  missing.push(...inOrder.filter((g) => !check.ids.includes(g.key)));

  const paid = classifyAnswer(await post(`${path}/payment`, { method: 'free', checksum: check.checksum, gift: null, issuer: { useWalletFunds: false } }));
  if (paid.kind !== 'ok' && paid.kind !== 'pending') return { ...paid, missing };
  for (let i = 0; i < CONFIRM_TRIES; i += 1) {
    const state = orderState(((await show()) || {}).json);
    if (state.kind === 'done') return { kind: 'ok', missing };
    if (state.kind === 'failed') return { kind: 'failed', message: t('gog.orderRefused', { message: state.message }), missing };
    await sleep(3000);
  }
  return { kind: 'retry', message: t('common.notConfirmed', { name: PLATFORM_NAMES.gog }) };
}
