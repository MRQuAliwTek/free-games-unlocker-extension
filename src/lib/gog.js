// GOG: the giveaway on the home page and, in "all" mode, the permanently free
// games. The giveaway is claimed with the request its own button makes. Free
// games are put into an order of their own, so the user's cart is not touched,
// and the order is completed the way the site's checkout does it for a free
// one. That happens only when GOG itself calls the order free and its total is
// 0.

import { GOG, PLATFORM_NAMES, ST } from './constants.js';
import { addLog, read, write, setAccountName } from './storage.js';
import { endStep } from './attention.js';
import { openLedger } from './ledger.js';
import { visitStore, readPage } from './site.js';
import { parseUser, parseHome, parseGiveaway, buildCatalogUrl, parseCatalog, parseOwned, checkOrder, orderState, classifyAnswer } from './gog-parse.js';
import { chunk, jitter } from './util.js';
import { t } from './i18n.js';

const CONFIRM_TRIES = 10;
// Why an order was not completed (see checkOrder).
const ORDER_TEXT = {
  owned: 'gog.orderOwned',
  refused: 'gog.orderRefused',
  otherItems: 'gog.orderOther',
  notFree: 'checkout.notFree',
  unreadable: 'checkout.noTotal',
};

export const store = {
  home: GOG.HOME,
  login: GOG.LOGIN_PAGE,
  renew: GOG.RENEW,
  origin: GOG.ORIGIN,
  look: (api) => readPage(api, '/userData.json', parseUser),
};

export const runGog = (ctx) =>
  visitStore(ctx, store, async (site, summary) => {
    // 1) The giveaway, which the popup shows while signed out too.
    const { ok, text } = await site.api(GOG.HOME, { maxText: 4e6 });
    const home = ok ? parseHome(text) : undefined;
    const giveaway = home ? parseGiveaway(home.properties) : null;
    if (home === undefined) await addLog('warn', 'gog', t('gog.giveawayUnreadable'));
    else await write('gog:giveaways', { fetchedAt: Date.now(), items: giveaway ? [giveaway] : [] });

    await setAccountName('gog', site.info.loggedIn ? site.info.accountName : null);
    if (!site.info.loggedIn) return endStep(ctx, 'login');
    const ledger = await openLedger('gog', summary);

    if (giveaway && ctx.settings.gog.giveaways && !ledger.has(giveaway.key) && ledger.due(giveaway.key, { giveaway: true })) {
      ctx.setPhase(giveaway.title);
      const answer = await site.claim(claimGiveaway);
      const why = await endStep(ctx, answer.kind);
      if (why) return why;
      if (answer.kind === 'ok') await ledger.added(giveaway);
      else if (answer.kind === 'owned') await ledger.owned(giveaway);
      else await ledger.failed(giveaway, answer.message);
    }

    // 2) The permanently free games.
    return ctx.settings.claimMode === 'all' ? claimFreeGames(ctx, site, ledger, summary) : null;
  });

// What changes something needs a token, which GOG gives to whoever is signed in.
async function authorize(api) {
  const { json, status, error } = await api(GOG.TOKEN, { method: 'POST' });
  if (json && json.accessToken) return { kind: 'ok', headers: { Authorization: `Bearer ${json.accessToken}` } };
  return status === 401 || status === 403 ? { kind: 'auth' } : { kind: 'retry', message: error || `HTTP ${status}` };
}

async function claimGiveaway(api) {
  const isClaimed = async () => {
    const { json } = await api('/giveaway/status');
    return !!json && json.isClaimed === true;
  };
  if (await isClaimed()) return { kind: 'owned' };
  const { kind, headers, message } = await authorize(api);
  if (kind !== 'ok') return { kind, message };
  const answer = classifyAnswer(await api('/giveaway/claim', { method: 'POST', json: {}, headers }));
  if (answer.kind !== 'ok') return answer;
  // Counts only once GOG says so itself.
  return (await isClaimed()) ? answer : { kind: 'failed', message: t('common.notConfirmed', { name: PLATFORM_NAMES.gog }) };
}

async function claimFreeGames(ctx, site, ledger, summary) {
  const s = ctx.settings.gog;
  const catalog = await freeCatalog(ctx, site);
  const owned = parseOwned((await site.api('/user/data/games')).json);
  if (!owned) {
    await addLog('warn', 'gog', t('gog.libraryFailed'));
    return null;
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
  while (orders.length) {
    const games = orders.shift();
    ctx.setPhase(games.length === 1 ? games[0].title : t('phase.gogOrder', { count: games.length }));
    const { kind, message, missing = [], needBase = [] } = await site.claim((api) => order(ctx, api, site.info, games));
    const why = await endStep(ctx, kind);
    if (why) return why;
    if (kind === 'retry') {
      await addLog('warn', 'gog', t('gog.orderLater', { reason: message || t('common.noResponse') }));
      return null;
    }
    for (const g of missing) await ledger.skipped(g, ST.UNAVAILABLE, t('why.unavailable'));
    for (const g of needBase) await ledger.skipped(g, ST.REQUIRES_BASE, t('why.requiresBase'));
    const rest = games.filter((g) => !missing.includes(g) && !needBase.includes(g));
    if (needBase.length) {
      if (rest.length) orders.unshift(rest); // it was only about those
    } else if (kind === 'ok') for (const g of rest) await ledger.added(g, 'log.addedFreeOrder');
    else if (rest.length === 1) await (kind === 'owned' ? ledger.owned(rest[0]) : ledger.failed(rest[0], message));
    else {
      summary.failed += rest.length;
      for (const g of rest) await ledger.note(g, ST.FAILED, message);
      await addLog('warn', 'gog', t('gog.orderFailed', { count: rest.length, reason: message }));
    }
    await saveScan();
    await ctx.sleep(jitter(3000, 6000));
  }
  return null;
}

// Every free game of the catalog, asked for once a day.
async function freeCatalog(ctx, site) {
  const cached = await read('gog:catalog', null);
  if (cached && Date.now() - cached.fetchedAt < GOG.CATALOG_CACHE_MS) return cached.items;
  const { country, currency } = site.info;
  const games = new Map();
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    ctx.setPhase(t('phase.collecting'));
    // The catalog answers a page's script only without cookies.
    const { ok, status, json } = await site.api(buildCatalogUrl({ page, country, currency }), { anonymous: true });
    const found = ok ? parseCatalog(json) : null;
    if (!found) {
      await addLog('warn', 'gog', t('gog.catalogFailed', { status }));
      return cached ? cached.items : [...games.values()];
    }
    for (const g of found.games) games.set(g.key, g);
    pages = Math.min(found.pages, GOG.MAX_PAGES);
    await ctx.sleep(jitter(500, 1000));
  }
  const items = [...games.values()];
  await write('gog:catalog', { fetchedAt: Date.now(), items });
  return items;
}

// Orders free games together, with the requests of the site's own checkout.
//   -> { kind: 'ok' | 'owned' | 'auth' | 'retry' | 'refused' | 'failed',
//        message, missing, needBase }
// missing: the games that GOG did not put into the order. needBase: those that
// need a game the account does not have, which makes GOG refuse the whole order.
async function order(ctx, api, { country, currency }, games) {
  const { headers, ...access } = await authorize(api);
  if (!headers) return access;
  const place = new URLSearchParams({ locale: 'en-US', countryCode: country || 'US', currencyCode: currency || 'USD' });
  const ask = (path, opts) => api(`${GOG.CHECKOUT}${path}${path.includes('?') ? '&' : '?'}${place}`, { ...opts, headers });
  const post = (path, json) => ask(path, { method: 'POST', json });

  const created = await post('?empty=1', {}); // empty: without what is in the user's cart
  const id = created.ok && created.json && created.json.publicOrderId;
  if (!id) {
    const { kind, message } = classifyAnswer(created);
    return kind === 'auth' ? { kind } : { kind: 'retry', message };
  }
  const path = `/${encodeURIComponent(id)}`;

  const missing = [];
  for (const g of games) {
    const answer = classifyAnswer(await post(`${path}/add/${g.key}`));
    if (answer.kind === 'auth' || answer.kind === 'retry') return answer;
    if (answer.kind !== 'ok') missing.push(g);
    await ctx.sleep(jitter(400, 900));
  }
  const inOrder = games.filter((g) => !missing.includes(g));
  if (!inOrder.length) return { kind: 'ok', missing };

  const shown = await ask(path);
  if (!shown.ok) {
    const answer = classifyAnswer(shown);
    return answer.kind === 'ok' ? { kind: 'retry' } : answer;
  }
  const check = checkOrder(shown.json, inOrder);
  if (!check.ok) {
    const message = t(ORDER_TEXT[check.code], { message: check.message || '?', total: check.message || '?' });
    if (check.needBase.length) return { kind: 'refused', message, missing, needBase: check.needBase };
    return { kind: check.code === 'owned' ? 'owned' : 'failed', message, missing };
  }
  missing.push(...inOrder.filter((g) => !check.ids.includes(g.key)));

  const paid = classifyAnswer(await post(`${path}/payment`, { method: 'free', checksum: check.checksum, gift: null, issuer: { useWalletFunds: false } }));
  if (paid.kind !== 'ok' && paid.kind !== 'pending') return { ...paid, missing };
  for (let i = 0; i < CONFIRM_TRIES; i += 1) {
    const state = orderState((await ask(path)).json);
    if (state.kind === 'done') return { kind: 'ok', missing };
    if (state.kind === 'failed') return { kind: 'failed', message: t('gog.orderRefused', { message: state.message }), missing };
    await ctx.sleep(3000);
  }
  return { kind: 'retry', message: t('common.notConfirmed', { name: PLATFORM_NAMES.gog }) };
}
