// Epic Games, Fab and Steam from the first request to the item history. The
// stand-ins for the stores answer in the shapes that they had on 2026-12-24.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, local, session, stores, visit, fresh, requests, asked, allowCookies, until, skip } from './fixtures/browser.mjs';
import { run, start, tell, choose, results, waitsFor, logged } from './fixtures/run.mjs';
import { handleCheckoutMessage } from '../src/lib/checkout.js';
import { getStatus } from '../src/lib/runner.js';

// The checkout script, which runs on the page of an order, tells how it went.
const checkout = (order) => (tab) => {
  const sender = { tab, frameId: 0 };
  const job = /\/purchase\b/.test(tab.url) && handleCheckoutMessage({ type: 'checkout:getJob' }, sender);
  if (job) setTimeout(async () => handleCheckoutMessage({ type: 'checkout:result', key: job.key, ...(await order(job)) }, sender));
};
const noConfirmation = { status: 'error', detail: { code: 'noConfirmation', buttons: ['Add to library'], page: 'Checkout' } };

/* ------------------------------ Epic Games ----------------------------- */

const offer = (id, more = {}) => ({ id, namespace: `ns-${id}`, title: `Game ${id}`, offerType: 'BASE_GAME', status: 'ACTIVE', offerMappings: [{ pageSlug: `game-${id}`, pageType: 'productHome' }], price: { totalPrice: { discountPrice: 0, originalPrice: 1999 } }, ...more });
const addon = (id, ns) => offer(id, { namespace: ns, title: `Add-on ${id}`, offerType: 'ADD_ON', offerMappings: [{ pageSlug: `add-on-${id}`, pageType: 'offer' }] });
const everything = [...'abcdefgh'].map((id) => offer(id));

// session: 'sent' with every request, only with those of a 'tab', or 'ended'
// until the store's page is loaded again. check: without a tab, in a tab for
// the first 'seconds' as well, or 'always'. bases: paid games, by namespace.
// slow: the page does not find out in time who is signed in.
function epic({ giveaway, games = [], addons = [], featured = [], owned = [], bases = {}, signedIn = true, slow = false, session: state = 'sent', check = false, order = () => ({ status: 'claimed' }) }) {
  const library = new Set(owned);
  const checkedUntil = { seconds: Date.now() + 15e3, always: Infinity }[check] || 0;
  let how = state;
  const all = [...everything, ...addons];
  const promotions = { promotionalOffers: [{ promotionalOffers: [{ startDate: '2020-01-01T00:00:00Z', endDate: '2099-01-01T00:00:00Z', discountSetting: { discountPercentage: 0 } }] }], upcomingPromotionalOffers: [] };
  const each = (query, field, id) => [...query.matchAll(new RegExp(`(\\w+): ${field}\\((?:namespace: "([^"]+)", )?${id}: "([^"]+)"`, 'g'))];
  const graphql = {
    fguEnt: ({ query }, inTab) => {
      const items = each(query, 'entitledOfferItems', 'offerId');
      if (!signedIn || how === 'ended' || (how === 'tab' && !inTab)) return { errors: [{ message: 'LauncherQuery/entitledOfferItems: Request failed with status code 401', status: 401 }], data: { Launcher: { e0: null } } };
      return { data: { Launcher: Object.fromEntries(items.map(([, name, namespace, offerId]) => [name, { namespace, offerId, entitledToAllItemsInOffer: library.has(offerId), entitledToAnyItemInOffer: library.has(offerId) }])) } };
    },
    fguSearch: ({ variables }) => {
      const elements = { 'games/edition/base': games, 'addons|digitalextras': addons }[variables.category] || [];
      return { data: { Catalog: { searchStore: { elements: elements.slice(variables.start), paging: { total: elements.length } } } } };
    },
    fguMap: ({ query }) => ({ data: { StorePageMapping: Object.fromEntries(each(query, 'mapping', 'pageSlug').map(([, name, , slug]) => [name, { pageSlug: slug, pageType: 'productHome', sandboxId: `ns-${slug.at(-1)}`, mappings: { offerId: slug.at(-1) } }])) } }),
    fguOffers: ({ query }) => ({ data: { Catalog: Object.fromEntries(each(query, 'catalogOffer', 'id').map(([, name, , id]) => [name, all.find((o) => o.id === id)])) } }),
    fguBase: ({ variables }) => ({ data: { Catalog: { searchStore: { elements: (bases[variables.namespace] || []).map((id) => ({ id })) } } } }),
  };
  visit({
    answer: ({ url, path, body, inTab, origin }) => {
      if (url.host === 'store-site-backend-static.ak.epicgames.com') return [200, { data: { Catalog: { searchStore: { elements: giveaway ? [{ ...offer(giveaway), promotions }] : [] } } } }];
      if (path === '/free-games') return [200, `<main>${featured.map((id) => `<a class="card" href="/en-US/p/game-${id}"><h6>Game ${id}</h6><span>Free</span></a>`).join('')}<a href="/en-US/p/game-z">$9.99</a></main>`];
      assert.deepEqual([path, origin], ['/graphql', 'https://store.epicgames.com']);
      if (check && !inTab) return [403, '<html>Just a moment</html>', { 'cf-mitigated': 'challenge' }];
      const [, name] = /^query (\w+)/.exec(body.query);
      requests.at(-1).what = name;
      return [200, graphql[name](body, inTab)];
    },
    page: () => (Date.now() < checkedUntil ? { title: 'Just a moment...' } : { querySelector: (what) => (what === 'egs-navigation' ? { getAttribute: (name) => ({ isloggedin: String(signedIn && !slow), displayname: signedIn && !slow ? 'Player' : null })[name] } : null) }),
    arrived: (tab) => {
      if (how === 'ended' && signedIn) how = 'sent';
      checkout(async (job) => {
        const result = await order(job);
        if (result.status === 'claimed') library.add(job.offerId);
        return result;
      })(tab);
    },
  });
  return library;
}

test('Epic: a giveaway is claimed in a tab, and there is none when nothing is to be claimed', async () => {
  fresh();
  const library = epic({ giveaway: 'a' });
  const settings = { claimMode: 'discounted' };
  assert.deepEqual((await run('epic', settings)).claimed, ['Game a']);
  assert.deepEqual([[...library], results('epic')], [['a'], { 'ns-a:a': 'claimed' }]);
  assert.deepEqual(browser.created, ['https://store.epicgames.com/free-games?lang=en-US']);
  assert.equal(session.data['account:epic'], 'Player');
  assert.equal(local.data.stats.epic.claimed, 1);

  assert.deepEqual((await run('epic', settings)).claimed, []);
  assert.deepEqual(browser.created, []);
  assert.equal(session.data['account:epic'], 'Player', 'the name is still known');
});

test('Epic: the giveaways and what the store recommends are not held up by the limit', async () => {
  fresh();
  epic({ giveaway: 'a', featured: ['b', 'c'], games: ['c', 'd', 'e', 'f', 'g'].map((id) => offer(id)), owned: ['f'] });
  const summary = await run('epic', { epic: { maxClaimsPerRun: 1 } });
  assert.deepEqual([summary.claimed, summary.owned, summary.remaining], [['Game a', 'Game b', 'Game c', 'Game d'], 1, 2]);
  assert.deepEqual((await run('epic')).claimed, ['Game e', 'Game g'], 'the rest is next');
  assert.equal(asked(/fguSearch/).length, 3, 'and the catalog is not read again');
});

test('Epic: an add-on whose game is missing is no error', async () => {
  fresh();
  const addons = [addon('1', 'ns-paid'), addon('2', 'ns-paid'), addon('3', 'ns-paid'), addon('4', 'ns-paid'), addon('5', 'ns-bought')];
  epic({ addons, bases: { 'ns-paid': ['base'], 'ns-bought': ['mine'] }, owned: ['mine'], order: ({ offerId }) => (offerId === '5' ? { status: 'claimed' } : noConfirmation) });
  const summary = await run('epic');
  assert.deepEqual([summary.claimed, summary.failed, summary.stopped], [['Add-on 5'], 0, null]);
  assert.deepEqual(Object.values(results('epic')), ['requires_base', 'requires_base', 'requires_base', 'requires_base', 'claimed']);

  // With the game in the library it is an error like any other.
  fresh();
  epic({ addons: [addon('5', 'ns-bought')], bases: { 'ns-bought': ['mine'] }, owned: ['mine'], order: () => noConfirmation });
  assert.equal((await run('epic')).failed, 1);

  // Nor does a game miss itself.
  fresh();
  epic({ giveaway: 'a', bases: { 'ns-a': ['a'] }, order: () => noConfirmation });
  assert.equal((await run('epic')).failed, 1);
});

test('Epic: the button of the product page is the second way, which Epic has to confirm', async () => {
  const { executeScript } = chrome.scripting;
  // listed: after how many questions the game is in the library
  const attempt = async (listed, meanwhile = () => {}) => {
    fresh();
    let questions = null;
    const library = epic({ giveaway: 'a', order: () => ({ status: 'no_button' }) });
    library.has = () => questions !== null && (meanwhile(), (questions += 1) > listed);
    chrome.scripting.executeScript = async (what) => {
      if (what.func.name !== 'epicProductCta') return executeScript(what);
      const frame = { tab: browser.tabs.get(what.target.tabId), frameId: 7 };
      const { key } = handleCheckoutMessage({ type: 'checkout:getJob' }, frame);
      handleCheckoutMessage({ type: 'checkout:result', key, status: 'claimed' }, frame);
      questions = 0;
      return [{ result: { state: 'clicked' } }];
    };
    const { claimed, failed } = await run('epic', { claimMode: 'discounted' });
    chrome.scripting.executeScript = executeScript;
    return [claimed, failed];
  };
  assert.deepEqual(await attempt(3), [['Game a'], 0]);
  assert.deepEqual(await attempt(Infinity), [[], 1], 'the page has sold something else');
  assert.deepEqual(await attempt(Infinity, () => tell('ui:stop')), [['Game a'], 0], '"Stop" does not wait for that');
});

test('Epic: loading its page renews a session that has ended', async () => {
  fresh();
  epic({ giveaway: 'a', owned: ['a'], session: 'ended' });
  assert.equal((await run('epic', { claimMode: 'discounted' })).stopped, null);
  assert.equal(browser.created.length, 1);
  assert.deepEqual([logged(/without a tab/), requests.at(-1).tabs], [0, 0], 'after that it works without a tab');
  await run('epic', { claimMode: 'discounted' });
  assert.deepEqual(browser.created, []);
});

test('Epic: a browser that does not send the session along works in a tab', async () => {
  fresh();
  epic({ giveaway: 'a', session: 'tab' });
  assert.deepEqual((await run('epic', { claimMode: 'discounted' })).claimed, ['Game a']);
  assert.deepEqual((await run('epic', { claimMode: 'discounted' })).stopped, null);
  assert.equal(browser.created.length, 1);
  assert.equal(logged(/without a tab/), 1, 'the log says so once');
});

test('Epic: sent to the background during a checkout, it starts that one again out of sight', async () => {
  fresh();
  const orders = [];
  const order = ({ title }) => {
    const [tab] = browser.tabs.values();
    orders.push([title, tab.active, [...browser.groups.values()].map((group) => group.collapsed)]);
    return orders.length === 2 ? new Promise(() => {}) : { status: 'claimed' }; // the second one takes its time
  };
  const library = epic({ giveaway: 'a', games: ['b', 'c'].map((id) => offer(id)), order });
  const running = start('epic', { showWorkerTabs: true });
  await until(() => orders.length === 2);
  await choose({ background: true });
  assert.equal(browser.tabs.size, 0);
  const { results: byStore } = await running;
  assert.deepEqual(orders, [['Game a', true, [false]], ['Game b', true, [false]], ['Game b', false, [true]], ['Game c', false, [true]]]);
  assert.deepEqual([byStore.epic.claimed, byStore.epic.failed, [...library]], [['Game a', 'Game b', 'Game c'], 0, ['a', 'b', 'c']]);
  assert.deepEqual([logged(/^Run (started|finished)/), local.data.stats.epic.claimed, browser.tabs.size], [2, 3, 0], 'it is still the same run');
});

test('Epic: signed out, or behind a check of the browser', async () => {
  fresh();
  epic({ giveaway: 'a', signedIn: false });
  assert.equal((await run('epic')).stopped, 'login');
  assert.equal((await run('epic')).stopped, 'login');
  assert.deepEqual([browser.created, browser.notified.length], [[], 1], 'a tab confirms it once');
  await run('epic', {}, 'manual');
  assert.equal(browser.created.length, 1, 'unless the user starts the run');

  for (const check of ['no tab', 'seconds']) {
    fresh();
    epic({ giveaway: 'a', check });
    assert.deepEqual((await run('epic', { claimMode: 'discounted' })).claimed, ['Game a'], 'the browser passes it by itself');
  }

  fresh();
  epic({ giveaway: 'a', check: 'always' });
  assert.equal((await run('epic')).stopped, 'challenge');
  assert.equal(local.data.attention.epic.kind, 'challenge');
});

test('Epic: a page that has not found out who is signed in is no reason to ask the user', async () => {
  fresh();
  epic({ giveaway: 'a', slow: true, session: 'tab' });
  assert.deepEqual((await run('epic', { claimMode: 'discounted' })).claimed, ['Game a']);
  assert.deepEqual([waitsFor('epic'), browser.notified], [undefined, []]);
});

// The checkout sends the tab on to Epic's sign-in page, which has two pages.
//   leadsBack: they do so by themselves after a while. renews: once the sign-in
//   page of the store has been opened, everything works.
function signInAtCheckout({ leadsBack = false, renews = false, ...more } = {}) {
  const library = epic({ giveaway: 'a', order: () => new Promise((resolve) => setTimeout(() => resolve({ status: 'claimed' }), 20e3)), ...more });
  const { arrived } = stores;
  let insists = true;
  visit({
    ...stores,
    leadsTo: (url) => {
      if (!renews || !/\/login\?/.test(url)) return url;
      insists = false;
      return 'https://store.epicgames.com/free-games?lang=en-US';
    },
    arrived: (tab) => {
      if (!/\/purchase\b/.test(tab.url) || !insists) return arrived(tab);
      const signIn = () => handleCheckoutMessage({ type: 'epic:loginPage' }, { tab, frameId: 0 });
      handleCheckoutMessage({ type: 'checkout:getJob' }, { tab, frameId: 7 });
      signIn();
      return setTimeout(() => {
        signIn();
        setTimeout(() => (leadsBack ? arrived(tab) : setTimeout(() => {}, 10e3)), 13e3);
      }, 15e3);
    },
  });
  return library;
}

test('Epic: a checkout that takes the way over the sign-in page goes on', async () => {
  for (const how of [{ leadsBack: true }, { renews: true }]) {
    fresh();
    const library = signInAtCheckout(how);
    const { claimed } = await run('epic', { claimMode: 'discounted' });
    assert.deepEqual([claimed, [...library], waitsFor('epic'), browser.notified], [['Game a'], ['a'], undefined, []]);
  }
});

test('Epic: a checkout that insists on a sign-in is left to the user', async () => {
  const games = [offer('b'), offer('c')];
  fresh();
  signInAtCheckout({ games });
  const { claimed, stopped } = await run('epic');
  assert.deepEqual([claimed, stopped, waitsFor('epic'), results('epic')], [[], 'login', 'account', {}]);
  assert.equal(browser.opened.filter((url) => /purchase/.test(url)).length, 1, 'the next game would want the same');
  await run('epic');
  assert.deepEqual([waitsFor('epic'), browser.notified.length], ['account', 1], 'the user is told once');

  // The first checkout that works settles that, even if there is more to do.
  epic({ giveaway: 'a', games });
  const { remaining } = await run('epic', { epic: { maxClaimsPerRun: 1 } });
  assert.deepEqual([remaining, waitsFor('epic')], [1, undefined]);

  // The user has signed out at the store in the meantime.
  fresh();
  epic({ giveaway: 'a', signedIn: false });
  const { answer } = stores;
  signInAtCheckout();
  const { arrived } = stores;
  visit({ ...stores, arrived: (tab) => (/purchase/.test(tab.url) && Object.assign(stores, { answer }), arrived(tab)) });
  assert.equal((await run('epic', { claimMode: 'discounted' })).stopped, 'login');
  assert.equal(waitsFor('epic'), 'login');
});

/* ---------------------------------- Fab -------------------------------- */

const PER_PAGE = 24;
const listing = (uid, type, created, more = {}) => ({ uid, title: uid, type, created, ...more });
const license = (uid, priceTier) => ({ name: 'Personal', slug: 'personal', offerId: `offer-${uid}`, priceTier });
const models = (count, year) => Array.from({ length: count }, (_, i) => listing(`Model ${year}-${i}`, '3d-model', `${year}-06-01T00:00:${String(59 - (i % 60)).padStart(2, '0')}Z#${String(9999 - i)}`));

function fab({ listings = [], limited = [], owned = [], signedIn = true, order = () => ({ status: 'claimed' }) } = {}) {
  const library = new Set(owned);
  const list = [...listings].sort((a, b) => (a.created < b.created ? 1 : -1));
  const search = (query) => {
    const types = query.getAll('listing_types');
    const cursor = query.get('cursor');
    const found = list.filter((l) => (!types.length || types.includes(l.type)) && (!cursor || l.created < cursor));
    if (query.get('count') === '0') return { aggregations: { totalListings: { value: found.length } }, results: [] };
    const results = found.slice(0, PER_PAGE).map((l) => ({ uid: l.uid, title: l.title, listingType: l.type, startingPrice: { offerId: `offer-${l.uid}`, price: 0 }, licenses: [{ name: 'Personal', priceTier: 'x_USD_0_1' }, { name: 'Professional', priceTier: 'x_USD_999_1' }] }));
    return { results, cursors: { next: found.length > PER_PAGE ? found[PER_PAGE - 1].created : null } };
  };
  visit({
    cookies: ({ host }) => (host === 'www.fab.com' ? { fab_csrftoken: 'csrf' } : {}),
    answer: ({ method, path, query, body, header, origin }) => {
      if (path === '/i/blades/free_content_blade') return [200, { tiles: limited.map((uid) => ({ listing: { uid, title: uid, licenses: [license(uid, { price: 20, discountedPrice: 0, discountStartDate: '2020-01-01T00:00:00Z', discountEndDate: '2099-01-01T00:00:00Z' })] } })) }];
      if (path === '/i/listings/search') return [200, search(query)];
      if (!signedIn) return [401, { detail: 'Authentication credentials were not provided.' }];
      if (path === '/i/users/me') return [200, { uid: 'me' }];
      if (path === '/i/users/me/listings-states') return [200, query.getAll('listing_ids').map((uid) => ({ uid, acquired: library.has(uid) }))];
      const [, uid, add] = /^\/i\/listings\/([^/]+)(\/add-to-library)?$/.exec(decodeURIComponent(path)) || [];
      if (method === 'GET' && uid) return list.some((l) => l.uid === uid) ? [200, { licenses: [license(uid, { price: 0 })] }] : [404, {}];
      assert.equal(method, 'POST');
      if (header('X-CSRFToken') !== 'csrf' || origin !== 'https://www.fab.com') return [403, { detail: 'CSRF Failed' }];
      if (path === '/i/cart/validate' || path === '/i/payment/finalize') return [200, {}];
      assert.deepEqual([add, body.offer_id], ['/add-to-library', `offer-${uid}`]);
      const { type, broken } = list.find((l) => l.uid === uid);
      if (type === 'bundle') return [400, { detail: 'Listing is a bundle.' }];
      if (broken) return [400, { detail: broken }];
      library.add(uid);
      return [200, {}];
    },
    arrived: checkout(async (job) => {
      const result = await order(job);
      if (result.status === 'claimed') library.add(job.listingUid);
      return result;
    }),
  });
  return library;
}

test('Fab: the few plug-ins, sprites and the like come before the thousands of 3D models', async () => {
  // A scan of version 1.7 that has got as far as 2024.
  const before = models(40, 2025);
  const sprites = listing('16 Bit Trees', 'sprites-and-flipbooks', '2023-09-10T00:00:00Z');
  const older = models(60, 2022);
  fresh({ 'fab:state': { failed: {}, scan: { fullScanDone: false, cursor: '2024-10-14T00:00:00Z', lastFullScanAt: 0, channel: '' } } });
  const library = fab({ listings: [...before, sprites, ...older], owned: before.map((l) => l.uid) });

  const first = await run('fab', { fab: { maxClaimsPerRun: 10 } });
  assert.equal(first.claimed[0], '16 Bit Trees');
  assert.deepEqual([first.claimed.length, first.stopped], [10, null]);
  const { fabScan } = await getStatus();
  assert.deepEqual([fabScan.total, fabScan.left, fabScan.part, fabScan.fullScanDone], [101, 61, 1, false], 'the popup shows how far it is');

  // The next runs go on from there, to the end.
  assert.equal((await run('fab', { fab: { maxClaimsPerRun: 40 } })).claimed.length, 40);
  assert.equal((await run('fab')).claimed.length, 11);
  assert.equal(library.size, 101);
  assert.deepEqual([local.data['fab:state'].scan.fullScanDone, local.data.stats.fab.claimed], [true, 61]);
  await run('fab');
  assert.deepEqual(browser.created, [], 'nothing is left to add, so no tab is opened');
});

test('Fab: one line in the log for each page of added listings', async () => {
  fresh();
  fab({ listings: models(30, 2025) });
  assert.equal((await run('fab')).claimed.length, 30);
  assert.deepEqual([logged(/library: Model 2025-0, Model 2025-1, Model 2025-2 \+21$/), logged(/^Added /)], [1, 2]);
});

test('Fab: limited-time items and bundles are ordered for 0, the bundles last', async () => {
  fresh();
  const orders = [];
  const library = fab({
    limited: ['Castle'],
    listings: [listing('Some Bundle', 'bundle', '2025-02-01T00:00:00Z'), listing('Sword', '3d-model', '2025-01-01T00:00:00Z')],
    order: (job) => orders.push(`${job.title} ${job.offerId}`) && { status: 'claimed' },
  });
  assert.deepEqual((await run('fab')).claimed, ['Castle', 'Sword', 'Some Bundle']);
  assert.deepEqual(orders, ['Castle offer-Castle', 'Some Bundle offer-Some Bundle']);
  assert.equal(library.size, 3);
  assert.equal(local.data['fab:limited'].items[0].status, 'claimed');
  for (const step of [/validate/, /finalize/]) assert.deepEqual(asked(step).map((r) => r.body), [{ offer_ids: 'offer-Castle' }, { offer_ids: 'offer-Some Bundle' }], 'each on its own');

  await run('fab');
  assert.deepEqual([orders.length, browser.created], [2, []]);

  // One that needs the user does not ask in every run.
  fresh();
  fab({ listings: [listing('Some Bundle', 'bundle', '2025-02-01T00:00:00Z')], order: (job) => orders.push(job.title) && { status: 'needs_user_timeout', detail: { kind: 'captcha' } } });
  assert.equal((await run('fab')).stopped, 'needs_user');
  await run('fab');
  assert.deepEqual([orders.length, browser.created], [3, []]);
});

test('Fab: the tab goes while there is only something to look at', async () => {
  fresh();
  const known = models(1500, 2024);
  fab({ listings: [listing('Sword', '3d-model', '2025-01-01T00:00:00Z'), ...known], owned: known.map((l) => l.uid) });
  assert.deepEqual((await run('fab')).claimed, ['Sword']);
  const open = asked(/search/).map((r) => r.tabs);
  assert.deepEqual([browser.created.length, open.includes(1), open.at(-1)], [1, true, 0]);
});

test('Fab: a listing that failed is tried again on its own a day later', async () => {
  fresh();
  const rock = listing('Rock', '3d-model', '2022-01-01T00:00:00Z', { broken: 'Something went wrong' });
  fab({ listings: [...models(100, 2025), rock] });
  assert.equal((await run('fab')).failed, 1);
  const { fabFailed } = await getStatus();
  assert.deepEqual(fabFailed.map((f) => [f.title, f.message, f.url]), [['Rock', 'Something went wrong', 'https://www.fab.com/listings/Rock']]);
  assert.equal((await run('fab')).failed, 0, 'not before that');

  delete rock.broken;
  local.data['fab:state'].failed.Rock.retryAt = 0;
  assert.deepEqual((await run('fab')).claimed, ['Rock'], 'although it is far down in the list');
  assert.deepEqual((await getStatus()).fabFailed, []);

  fresh({ 'fab:state': { failed: { Gone: { n: 1, t: 'Gone', m: 'Something went wrong', retryAt: 0 } } } });
  fab();
  await run('fab');
  assert.deepEqual((await getStatus()).fabFailed, [], 'it is no longer free');
});

test('Fab: without tabs the token comes from its cookie, and a tab is what is left otherwise', async () => {
  fresh();
  fab({ listings: models(3, 2025) });
  allowCookies(true);
  assert.equal((await run('fab', { background: true })).claimed.length, 3);
  assert.deepEqual([browser.created, asked(/POST/).length], [[], 3]);

  fresh();
  fab({ limited: ['Castle'], listings: models(3, 2025) });
  allowCookies(true);
  assert.equal((await run('fab', { background: true })).claimed.length, 4);
  assert.deepEqual([browser.created.length, asked(/add-to-library/).map((r) => r.tabs)], [1, [0, 0, 0]], 'only the order needs a tab, which is gone right after it');

  fresh();
  fab({ listings: models(3, 2025) });
  assert.equal((await run('fab', { background: true })).claimed.length, 3, 'the browser does not let the extension read cookies');
  assert.deepEqual([browser.created.length, logged(/without a tab/)], [1, 1]);

  fresh();
  fab({ listings: models(3, 2025) });
  chrome.cookies = {
    get() {
      throw new Error("'cookies.get' is not available in this context.");
    },
  };
  assert.equal((await run('fab')).claimed.length, 3, 'the user has gone back to tabs, which ended the permission');
  assert.equal(logged(/without a tab/), 0);
});

test('Fab: sent to the background in the middle of a run, it goes on there without a tab', async () => {
  fresh();
  const library = fab({ listings: models(60, 2025) });
  const running = start('fab');
  await until(() => library.size >= 5);
  allowCookies(true);
  await choose({ background: true });
  assert.equal(browser.tabs.size, 0);
  const before = asked(/add-to-library/).length;
  const { results: byStore } = await running;
  const later = asked(/add-to-library/).slice(before);
  assert.deepEqual([library.size, byStore.fab.claimed.length, byStore.fab.stopped], [60, 60, null]);
  assert.ok(later.length >= 50 && later.every((r) => !r.inTab && !r.tabs));
  assert.deepEqual([browser.created.length, logged(/^Run started/), logged(/ stopped/)], [1, 1, 0]);

  // Back again: the tabs are used from the next claim on.
  fresh();
  const more = fab({ listings: models(60, 2025) });
  allowCookies(true);
  const again = start('fab', { background: true });
  await until(() => more.size >= 5);
  await choose({ background: false });
  await again;
  assert.deepEqual([more.size, browser.created.length, asked(/users\/me$/).length], [60, 1, 2], 'nothing had to be interrupted for that');
});

test('Fab: a checkout that insists on a sign-in at Epic is left to the user', async () => {
  fresh();
  const listings = [listing('Some Bundle', 'bundle', '2025-02-01T00:00:00Z'), listing('Other Bundle', 'bundle', '2025-01-01T00:00:00Z')];
  let tried = 0;
  fab({ listings, order: () => ((tried += 1), { status: 'login_required' }) });
  assert.deepEqual([(await run('fab')).stopped, waitsFor('fab'), tried, results('fab')], ['auth', 'account', 1, {}]);

  // With the sign-in at Epic both of them can be ordered.
  const library = fab({ listings });
  await run('fab');
  assert.deepEqual([library.size, waitsFor('fab')], [2, undefined]);
});

test('Fab: when its library does not answer, that is not always about the sign-in', async () => {
  for (const [ended, stopped, card] of [[false, 'states', undefined], [true, 'auth', 'login']]) {
    fresh();
    fab({ listings: models(3, 2025) });
    const { answer } = stores;
    let signedIn = true;
    visit({
      ...stores,
      answer: (request) => {
        if (request.path === '/i/users/me/listings-states') {
          signedIn = !ended;
          return [403, {}];
        }
        return request.path === '/i/users/me' && !signedIn ? [401, {}] : answer(request);
      },
    });
    assert.deepEqual([(await run('fab')).stopped, waitsFor('fab')], [stopped, card]);
  }
});

test('Fab: signed out, its free list is shown and nothing is claimed', async () => {
  fresh();
  fab({ limited: ['Castle'], listings: models(3, 2025), signedIn: false });
  assert.equal((await run('fab')).stopped, 'login');
  assert.equal(local.data['fab:limited'].items.length, 1);
  assert.deepEqual(asked(/POST/), []);
});

test('Fab: "Stop" ends a run at once, and what it has added counts', async () => {
  fresh();
  const library = fab({ listings: models(60, 2025) });
  const running = start('fab');
  await until(() => library.size >= 5);
  await tell('ui:stop', { platform: 'fab' });
  const added = library.size;
  const { results: byStore } = await running;
  assert.ok(byStore.fab.claimed.length >= 5 && byStore.fab.claimed.length <= added + 1);
  assert.equal(local.data.stats.fab.claimed, byStore.fab.claimed.length);
  assert.equal(logged(/Fab.*stopped|stopped.*Fab/i) > 0, true);
  assert.deepEqual([browser.tabs.size, local.data.run.active], [0, {}]);
});

test('"Stop" waits neither for a store nor for the end of a pause', async () => {
  for (const answer of [() => new Promise(() => {}), () => [429, {}, { 'Retry-After': '120' }]]) {
    fresh();
    visit({ answer: (request) => (request.path === '/i/users/me' ? [200, {}] : answer()) });
    const running = start('fab');
    await until(() => asked(/blades/).length);
    await new Promise((r) => setTimeout(r));
    await tell('ui:stop', { platform: 'fab' });
    assert.equal((await running).results.fab.error, 'Stopped');
  }
});

/* --------------------------------- Steam ------------------------------- */

const row = (id, { discount = 0 } = {}) => `<a href="https://store.steampowered.com/app/${id}/" data-ds-appid="${id}" class="search_result_row ds_collapse_flag"><span class="title">App ${id}</span><div class="discount_block" data-price-final="0" data-discount="${discount}"></div></a>`;

// refuses: what the store says to a request without a tab, or to any request
// packages: licenses of the account, without the games they belong to
// session: whether the user is signed in, which can change
function steam({ giveaways = [], games = [], owned = [], packages = [], session: user = { signedIn: true }, refuses = () => null }) {
  const library = new Set(owned);
  visit({
    answer: ({ method, path, query, body, inTab, origin }) => {
      if (path === '/about/' || path === '/') return [200, `<script>\n\t\tvar g_AccountID = ${user.signedIn ? 42 : 0};\n\t\tvar g_sessionID = "abc";</script>${user.signedIn ? '<span class="pulldown" id="account_pulldown">Player</span>' : '<a class="global_action_link" href="/login/">login</a>'}`];
      if (path === '/search/results/') {
        const rows = query.get('specials') ? giveaways.map((id) => row(id, { discount: 100 })) : games.map((id) => row(id));
        const start = Number(query.get('start'));
        return [200, { success: 1, results_html: rows.slice(start, start + Number(query.get('count'))).join(''), total_count: rows.length }];
      }
      if (path === '/dynamicstore/userdata/') return [200, { rgOwnedApps: [...library], rgOwnedPackages: packages }];
      if (path === '/api/appdetails') {
        const id = Number(query.get('appids'));
        return [200, { [id]: { success: true, data: { type: 'game', name: `App ${id}`, package_groups: [{ subs: [{ packageid: id + 1000, is_free_license: true, price_in_cents_with_discount: 0, percent_savings_text: giveaways.includes(id) ? '-100% ' : ' ' }] }] } } }];
      }
      const [, subid] = /^\/freelicense\/addfreelicense\/(\d+)$/.exec(path);
      assert.deepEqual([method, body, origin], ['POST', { ajax: 'true', sessionid: 'abc' }, 'https://store.steampowered.com']);
      const no = refuses(inTab);
      if (no) return no;
      library.add(Number(subid) - 1000);
      return [200, []];
    },
  });
  return library;
}

test('Steam: giveaways and free games are added in a tab that goes away afterwards', async () => {
  fresh();
  const library = steam({ giveaways: [10], games: [20, 30, 40], owned: [30] });
  const summary = await run('steam');
  assert.deepEqual(summary.claimed, ['App 10', 'App 20', 'App 40']);
  assert.equal(library.size, 4);
  assert.deepEqual([browser.created, local.data.stats.steam.claimed], [['https://store.steampowered.com/'], 3]);
  assert.equal(local.data['steam:state'].activations.length, 3, 'counted for the limit of the store');
  assert.equal(session.data['account:steam'], 'Player');
  await run('steam');
  assert.deepEqual(browser.created, []);

  // It is not needed for games that turn out to be there already.
  fresh();
  const others = Array.from({ length: 40 }, (_, i) => i + 100);
  steam({ games: [20, ...others], packages: others.map((id) => id + 1000) });
  assert.deepEqual((await run('steam')).claimed, ['App 20']);
  assert.deepEqual([browser.created.length, asked(/appdetails/).at(-1).tabs], [1, 0]);
});

test('Steam: goes without a tab, unless the store wants one', async () => {
  fresh();
  steam({ games: [20, 30] });
  assert.equal((await run('steam', { background: true })).claimed.length, 2);
  assert.deepEqual([browser.created, logged(/without a tab/)], [[], 0]);

  fresh();
  steam({ games: [20, 30, 40, 50], refuses: (inTab) => !inTab && [401, 'null'] });
  assert.equal((await run('steam', { background: true, steam: { maxClaimsPerRun: 2 } })).claimed.length, 2);
  assert.deepEqual([browser.created.length, logged(/without a tab/), asked(/POST/).length], [1, 1, 3], 'asks without a tab only once');
  await run('steam', { background: true });
  assert.deepEqual([logged(/without a tab/), asked(/POST/).length], [1, 5], 'nor in the next run');
});

test('Steam: a refusal that has nothing to do with the tab is not worked around', async () => {
  fresh();
  steam({ games: [20], refuses: () => [200, { purchaseresultdetail: 53 }] });
  const summary = await run('steam', { background: true });
  assert.deepEqual([summary.claimed, summary.stopped, browser.created, asked(/POST/).length], [[], 'rate', [], 1]);

  // Where one has been added without a tab, it is about the game.
  fresh();
  steam({ games: [20, 30], refuses: () => asked(/POST/).length > 1 && [200, { purchaseresultdetail: 2 }] });
  const { claimed, failed } = await run('steam', { background: true });
  assert.deepEqual([claimed, failed, browser.created, asked(/POST/).length], [['App 20'], 1, [], 2]);

  fresh();
  steam({ games: [20], session: { signedIn: false } });
  assert.equal((await run('steam', { background: true })).stopped, 'login');
  assert.deepEqual(asked(/POST/), []);
});

test('Steam: a session that ends in the middle of a run is renewed, or the user is asked', async () => {
  for (const renews of [true, false]) {
    fresh();
    const user = { signedIn: true };
    let ended = false;
    steam({
      giveaways: [10, 20],
      session: user,
      refuses: () => {
        if (!ended) user.signedIn = !(ended = true);
        return user.signedIn ? null : [401, []];
      },
    });
    // The page for that leads back to the store in any case.
    visit({
      ...stores,
      leadsTo: (url) => {
        if (!/jwt\/refresh/.test(url)) return url;
        user.signedIn = renews;
        return 'https://store.steampowered.com/';
      },
    });
    const { claimed } = await run('steam');
    assert.deepEqual([claimed, waitsFor('steam')], renews ? [['App 10', 'App 20'], undefined] : [[], 'login']);
    assert.equal(asked(/addfreelicense/).length, renews ? 3 : 1);
  }
});
