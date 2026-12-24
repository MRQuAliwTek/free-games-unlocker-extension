// GOG, IndieGala, Prime Gaming, itch.io and Humble Bundle from the first request
// to the item history. The stand-ins for the sites answer in the shapes that
// the sites had on 2026-12-24.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browser, local, session, stores, visit, fresh, requests, asked, allowCookies } from './fixtures/browser.mjs';
import { run, start, tell, choose, results, waitsFor, logged } from './fixtures/run.mjs';
import { openCodes } from '../src/lib/prime.js';
import { openAttention } from '../src/lib/runner.js';

const inTabs = () => requests.filter((r) => r.inTab).map((r) => r.what);

/* ---------------------------------- GOG -------------------------------- */

const TOKEN = 'token-of-the-account';
const freeGame = (id, more = {}) => ({ id: String(id), slug: `game_${id}`, title: `Game ${id}`, productType: 'game', productState: 'default', price: { finalMoney: { amount: '0.00' } }, tags: [], ...more });

// token: whether GOG gives one to somebody who is signed in. expires: when it is
// asked for one, the session has just ended. mixes: whether an order comes with
// what is in the cart, although it was asked for without.
function gog({ catalog = [], owned = [], giveaway = null, refuses = [], needBase = [], total = 0, signedIn = true, token = true, expires = false, claimed = false, confirms = true, mixes = false } = {}) {
  const state = { signedIn, claimed, orders: [], owned: new Set(owned), cart: ['999'] };
  const sections = [{ sectionType: 'BANNER', sectionId: 'b' }, ...(giveaway ? [{ sectionType: 'GIVEAWAY_SECTION', sectionId: 'g' }] : [])];
  const store = { 'https://sections.gog.com/v1/pages/2f?locale=en-US': { body: { sections } } };
  if (giveaway) store['https://sections.gog.com/v1/pages/2f/sections/g?locale=en-US'] = { body: { properties: { endDate: '2099-01-01T00:00:00Z', product: giveaway } } };
  const refusal = (id) => ({ level: 'ERROR', message: `Please note that you are required to own <a href="/en/game/base">Base</a> on GOG.com to be able to purchase and play <a href="/en/game/game_${id}">Game ${id}</a>` });

  const answer = ({ method, what, path, body, header, query, cookies, origin }) => {
    const place = what.split(' ')[1].replace('www.gog.com', '');
    if (place === '/en/') return [200, `<html><script id="gogcom-store-state" type="application/json">${JSON.stringify(store)}</script></html>`];
    if (place === '/userData.json') return [200, { isLoggedIn: state.signedIn, username: state.signedIn ? 'Player' : '', country: 'TR', selectedCurrency: { code: 'TRY' }, email: 'player@example.com' }];
    if (place === '/giveaway/status') return [200, { isClaimed: state.claimed }];
    if (place === '/user/data/games') return [200, { owned: [...state.owned].map(Number) }];
    if (place === 'catalog.gog.com/v1/catalog') {
      assert.equal(cookies, false, 'the catalog is asked without cookies');
      assert.deepEqual([query.get('countryCode'), query.get('currencyCode')], ['TR', 'TRY']);
      const page = Number(query.get('page'));
      return [200, { pages: Math.ceil(catalog.length / 100) || 1, products: catalog.slice((page - 1) * 100, page * 100) }];
    }
    if (method === 'POST') assert.equal(origin, 'https://www.gog.com');
    if (place === 'api.gog.com/user/accessToken.json') {
      if (expires) state.signedIn = expires = false;
      return state.signedIn && token ? [200, { accessToken: TOKEN }] : [403, {}];
    }
    if (header('Authorization') !== `Bearer ${TOKEN}`) return [401, { message: 'Unauthorized' }];
    if (method === 'POST' && place === '/giveaway/claim') {
      state.claimed = confirms;
      return [201, {}];
    }
    const [, id, , gameId] = /^api\.gog\.com\/v1\/checkout(?:\/([^/]+)(\/add\/(\d+)|\/payment)?)?$/.exec(place) || [];
    if (method === 'POST' && place === 'api.gog.com/v1/checkout') {
      const order = { items: query.get('empty') === '1' && !mixes ? [] : [...state.cart], status: 'IN_PROGRESS', paid: false };
      return [201, { publicOrderId: `o${state.orders.push(order)}` }];
    }
    const order = state.orders[Number(id.slice(1)) - 1];
    if (gameId) {
      if (refuses.includes(gameId)) return [400, { message: 'Product is not available' }];
      order.items.push(gameId);
      return [200, {}];
    }
    if (path.endsWith('/payment')) {
      if (!('gift' in body)) return [400, {}]; // which GOG wants to see even when it is none
      assert.deepEqual([body.method, body.checksum, body.issuer], ['free', `sum${order.items.length}`, { useWalletFunds: false }]);
      Object.assign(order, { paid: true, looks: 0 });
      return [200, {}];
    }
    if (order.paid && !confirms) order.status = 'FAILED';
    else if (order.paid && (order.looks += 1) === 2) {
      order.status = 'COMPLETED_SUCCESSFULLY'; // takes GOG a moment
      for (const item of order.items) state.owned.add(item);
    }
    return [200, { checksum: `sum${order.items.length}`, orderStatus: order.status, itemsInCart: order.items.map((x) => ({ id: Number(x) })), orderSummary: { total: `${total}.00`, totalRaw: { value: total * 100 } }, orderFlags: { isFree: total === 0 }, checkoutMessages: order.items.filter((x) => needBase.includes(x)).map(refusal), gift: { giftStatus: 'none' } }];
  };
  visit({ answer });
  return state;
}

test('GOG: the giveaway is claimed once and counts when GOG confirms it', async () => {
  const giveaway = { slug: 'some_game', title: 'Some Game' };
  fresh();
  const state = gog({ giveaway });
  const settings = { claimMode: 'discounted' };
  assert.deepEqual((await run('gog', settings)).claimed, ['Some Game']);
  assert.equal(state.claimed, true);
  assert.deepEqual(results('gog'), { 'giveaway:some_game': 'claimed' });
  assert.equal(session.data['account:gog'], 'Player');
  assert.doesNotMatch(JSON.stringify(local.data), /Player|player@|token-of/, 'nothing about the account is saved');
  assert.deepEqual(asked(/checkout|catalog/), [], 'giveaways only: nothing is ordered');
  assert.deepEqual(browser.created, ['https://www.gog.com/en/'], 'a tab is opened to claim something');
  assert.ok(asked(/POST/).every((r) => r.inTab));

  requests.length = 0;
  assert.deepEqual((await run('gog', settings)).claimed, []);
  assert.deepEqual(asked(/giveaway/), [], 'not asked for again');
  assert.deepEqual(browser.created, [], 'and there is no tab when there is nothing to claim');

  fresh();
  gog({ giveaway });
  await run('gog', { ...settings, gog: { giveaways: false } });
  assert.deepEqual(asked(/giveaway/), [], 'switched off in the settings: GOG gets no agreement');
  assert.equal(local.data['gog:giveaways'].items.length, 1, 'but the popup shows it');

  fresh();
  gog({ giveaway, claimed: true });
  assert.equal((await run('gog', settings)).owned, 1);
  assert.deepEqual(asked(/POST/), []);
});

test('GOG: what it does not confirm has not been added', async () => {
  fresh();
  gog({ giveaway: { slug: 'some_game', title: 'Some Game' }, catalog: [freeGame(1)], confirms: false });
  const summary = await run('gog');
  assert.deepEqual([summary.claimed, summary.failed], [[], 2]);
  assert.deepEqual(results('gog'), { 'giveaway:some_game': 'failed', 1: 'failed' });
});

test('GOG: free games are ordered ten at a time, outside of the user’s cart', async () => {
  const games = Array.from({ length: 13 }, (_, i) => freeGame(i + 1));
  const catalog = [...games, freeGame(50, { productType: 'pack' }), freeGame(60, { title: 'Game Demo' }), freeGame(70, { price: { finalMoney: { amount: '4.99' } } })];
  fresh();
  const state = gog({ catalog, owned: ['1'], refuses: ['2'] });
  const summary = await run('gog', { gog: { maxClaimsPerRun: 100 } });
  assert.deepEqual(state.orders.map((o) => [o.items.length, o.paid]), [[9, true], [2, true], [1, true]], '12 games, one of them refused, and the pack on its own');
  assert.equal(summary.claimed.length, 12);
  assert.ok(!state.orders.some((o) => o.items.includes('60') || o.items.includes('70') || o.items.includes('999')));
  assert.deepEqual(state.cart, ['999']);
  assert.equal(results('gog')['2'], 'unavailable');
  assert.equal(results('gog')['50'], 'claimed');
  assert.deepEqual([local.data['gog:scan'].done, local.data['gog:scan'].total], [13, 14]);
  assert.equal(local.data.stats.gog.claimed, 12);

  requests.length = 0;
  assert.deepEqual((await run('gog')).claimed, []);
  assert.deepEqual([asked(/checkout|catalog/), browser.created], [[], []], 'nothing is left, and the catalog is asked once a day');
});

test('GOG: a game that needs another one does not keep the rest of its order back', async () => {
  fresh();
  const state = gog({ catalog: [1, 2, 3, 4, 5].map((id) => freeGame(id)), needBase: ['2', '4'] });
  const summary = await run('gog');
  assert.deepEqual(state.orders.map((o) => [o.items, o.paid]), [[['1', '2', '3', '4', '5'], false], [['1', '3', '5'], true]]);
  assert.deepEqual([summary.claimed, summary.failed], [['Game 1', 'Game 3', 'Game 5'], 0]);
  assert.deepEqual(results('gog'), { 1: 'claimed', 2: 'requires_base', 3: 'claimed', 4: 'requires_base', 5: 'claimed' });
});

test('GOG: what is over the limit of a run waits for the next one', async () => {
  fresh();
  const state = gog({ catalog: Array.from({ length: 30 }, (_, i) => freeGame(i + 1)) });
  const summary = await run('gog', { gog: { maxClaimsPerRun: 20 } });
  assert.deepEqual([state.orders.length, summary.claimed.length, summary.remaining], [2, 20, 10]);
  assert.equal((await run('gog', { gog: { maxClaimsPerRun: 20 } })).claimed.length, 10);
});

test('GOG: an order that is not free is never completed', async () => {
  fresh();
  const state = gog({ catalog: [freeGame(1), freeGame(2)], total: 5 });
  const summary = await run('gog');
  assert.deepEqual(asked(/payment/), []);
  assert.deepEqual([summary.claimed, summary.failed, state.orders.length], [[], 2, 1]);
  assert.deepEqual(results('gog'), { 1: 'failed', 2: 'failed' });

  // Afterwards each game has an order of its own.
  for (const r of Object.values(local.data['gog:items'])) r.at = 0;
  await run('gog');
  assert.deepEqual(state.orders.map((o) => o.items), [['1', '2'], ['1'], ['2']]);
  assert.deepEqual(asked(/payment/), []);
});

test('GOG: an order with something out of the cart in it is never completed', async () => {
  fresh();
  const state = gog({ catalog: [freeGame(1), freeGame(2)], mixes: true });
  const summary = await run('gog');
  assert.deepEqual(state.orders.map((o) => [o.items, o.paid]), [[['999', '1', '2'], false]]);
  assert.deepEqual([asked(/payment/), summary.claimed, summary.failed], [[], [], 2]);
  assert.equal(logged(/contained something else/), 1);
});

test('GOG: without a sign-in nothing is claimed, and the user is told once', async () => {
  fresh();
  gog({ giveaway: { slug: 'some_game', title: 'Some Game' }, catalog: [freeGame(1)], signedIn: false });
  assert.equal((await run('gog')).stopped, 'login');
  assert.deepEqual(asked(/POST|catalog/), []);
  assert.equal(local.data.attention.gog.kind, 'login');
  assert.equal(browser.created.length, 1, 'the tab says the same');
  await run('gog');
  assert.equal(browser.notified.length, 1);
  assert.deepEqual(browser.created, [], 'and is not asked again for a while');
  await openAttention('gog'); // the user goes to sign in
  browser.tabs.clear();
  await run('gog');
  assert.equal(browser.created.length, 1, 'now it may say something else');

  // In a tab the form of the sign-in page is gone before anything else is read.
  fresh({ 'gog:access': { lookInTab: Date.now() } });
  gog({ giveaway: { slug: 'some_game', title: 'Some Game' }, signedIn: false });
  visit({ ...stores, leadsTo: (url) => (/\/auth\?/.test(url) ? 'https://login.gog.com/login' : url) });
  assert.equal((await run('gog')).stopped, 'login');
  assert.equal(local.data['gog:giveaways'].items.length, 1, 'the popup shows it anyway');
});

test('GOG: a session that ends in the middle of a run is renewed, or the user is asked', async () => {
  const catalog = Array.from({ length: 20 }, (_, i) => freeGame(i + 1));
  fresh();
  gog({ catalog, expires: true });
  assert.deepEqual([(await run('gog')).stopped, waitsFor('gog')], ['auth', 'login']);
  assert.deepEqual(results('gog'), {}, 'which is not the fault of the games');

  fresh();
  const state = gog({ catalog, expires: true });
  visit({
    ...stores,
    leadsTo: (url) => {
      if (!/\/auth\?/.test(url)) return url;
      state.signedIn = true;
      return 'https://www.gog.com/en/';
    },
  });
  const summary = await run('gog');
  assert.deepEqual([summary.claimed.length, summary.failed, summary.stopped, waitsFor('gog')], [20, 0, null, undefined]);
});

test('GOG: a refusal is no reason to sign in while the user still is', async () => {
  const catalog = Array.from({ length: 60 }, (_, i) => freeGame(i + 1)); // six orders
  const settings = { gog: { maxClaimsPerRun: 60 } };
  fresh();
  gog({ catalog, token: false });
  let summary = await run('gog', settings);
  assert.deepEqual([summary.claimed, summary.stopped, waitsFor('gog')], [[], 'errors', undefined]);
  assert.equal(asked(/accessToken/).length, 3, 'and it is not tried for ever');

  // Only those in a row are too many.
  fresh();
  gog({ catalog });
  let { answer } = stores;
  visit({ ...stores, answer: (r) => (/accessToken/.test(r.path) && asked(/accessToken/).length % 3 ? [403, {}] : answer(r)) });
  summary = await run('gog', settings);
  assert.deepEqual([summary.claimed.length, summary.failed, summary.stopped], [20, 40, null]);

  // Nor does it say anything when GOG does not answer the question.
  fresh();
  gog({ catalog, token: false });
  ({ answer } = stores);
  visit({ ...stores, answer: (r) => (r.path === '/userData.json' && asked(/accessToken/).length ? [500, 'sorry'] : answer(r)) });
  assert.deepEqual([(await run('gog', settings)).stopped, waitsFor('gog')], ['errors', undefined]);
});

test('GOG: an order says the same from a tab as without one', async () => {
  for (const background of [false, true]) {
    fresh();
    gog({ catalog: [freeGame(1), freeGame(2)] });
    assert.equal((await run('gog', { background })).claimed.length, 2);
    // What GOG's own checkout sends for an order that costs nothing.
    assert.deepEqual(asked(/payment/).map((r) => [r.inTab, r.body]), [[!background, { method: 'free', checksum: 'sum2', gift: null, issuer: { useWalletFunds: false } }]]);
  }
});

test('GOG: when it refuses an order, the log says why', async () => {
  fresh();
  gog({ catalog: [freeGame(1), freeGame(2)] });
  const { answer } = stores;
  visit({ ...stores, answer: (r) => (r.path.endsWith('/payment') ? [400, { errors: ['too many games'] }] : answer(r)) });
  assert.equal((await run('gog')).failed, 2);
  assert.equal(logged(/HTTP 400: \{"errors":\["too many games"\]\}/), 1);
  assert.match(local.data['gog:items']['1'].m, /too many games/);
});

test('GOG: works without any tab when the user wants that', async () => {
  fresh();
  gog({ giveaway: { slug: 'some_game', title: 'Some Game' }, catalog: [freeGame(1), freeGame(2)] });
  assert.deepEqual((await run('gog', { background: true })).claimed, ['Some Game', 'Game 1', 'Game 2']);
  assert.deepEqual([browser.created, inTabs()], [[], []]);
});

/* ------------------------------- IndieGala ----------------------------- */

const uuid = (n) => `9303ce41-0000-4000-8000-00000000000${n}`;
const card = (n) =>
  `<div class="col-3 products-col"><div class="products-col-inner box-shadow-1 relative"><a class="fit-click" href="https://freebies.indiegala.com/game-${n}" title="Go to Game ${n} page"></a><figure class="product-img"><img alt="Game ${n}" class="display-none async-img-load" data-img-src="https://www.indiegalacdn.com/imgs/devs/x/products/${uuid(n)}/prodcover/a.jpg"/></figure><figcaption class="product-title-cont"><div class="left product-title">Game ${n}</div><div class="right product-get-btn">get</div></figcaption></div></div>`;

// cookie, field: the token in the cookie and in the page, which is from a cache.
function indiegala({ count = 3, owned = [], signedIn = true, cookie = 'csrf', field = 'of somebody else', added } = {}) {
  const library = new Set(owned);
  const home = `<html><script>\n\tconst userIsLogged = ${signedIn};\n</script><input name="csrfmiddlewaretoken" type="hidden" value="${field}"/>${Array.from({ length: count }, (_, i) => card(i + 1)).join('')}</html>`;
  const answer = ({ method, path, header, cookies, origin }) => {
    assert.equal(cookies, true);
    if (path === '/') return [200, home];
    const page = /^\/game-(\d)$/.exec(path);
    if (method === 'GET' && page) return [200, `<script>dataToSend['gala_page_id'] = '${uuid(page[1])}';</script>`];
    const [, id, slug] = /^\/developers\/ajax\/add-to-library\/([\w-]+)\/([\w-]+)\/freebies$/.exec(path) || [];
    if (method !== 'POST' || header('X-CSRFToken') !== 'csrf' || origin !== 'https://freebies.indiegala.com') return [403, 'no'];
    if (added) return added;
    assert.equal(id, uuid(slug.slice(-1)));
    if (library.has(slug)) return [200, { status: 'added' }];
    library.add(slug);
    return [200, { status: 'ok' }];
  };
  visit({ answer, cookies: () => (cookie ? { csrftoken: cookie } : {}) });
  return library;
}

test('IndieGala: every game of the freebies page is added once', async () => {
  for (const background of [false, true]) {
    fresh();
    const library = indiegala({ owned: ['game-2'] });
    allowCookies(background);
    const summary = await run('indiegala', { background });
    assert.deepEqual([summary.claimed, summary.owned], [['Game 1', 'Game 3'], 1]);
    assert.equal(library.size, 3);
    assert.deepEqual(results('indiegala'), { 'game-1': 'claimed', 'game-2': 'owned', 'game-3': 'claimed' });
    assert.equal(browser.created.length, background ? 0 : 1);

    requests.length = 0;
    await run('indiegala', { background });
    assert.deepEqual(requests.map((r) => r.what), ['GET freebies.indiegala.com/'], 'nothing is asked for twice');
    assert.deepEqual(browser.created, []);
  }
});

test('IndieGala: the token in the page is what is left without the cookie', async () => {
  fresh();
  indiegala({ cookie: null, field: 'csrf' });
  assert.equal((await run('indiegala')).claimed.length, 3);

  fresh();
  indiegala();
  assert.equal((await run('indiegala', { background: true })).claimed.length, 3, 'the extension may not read the cookie');
  assert.equal(browser.created.length, 1, 'so a tab does it');
});

test('IndieGala: stops for a sign-in and for the site’s own browser check', async () => {
  fresh();
  indiegala({ signedIn: false });
  assert.equal((await run('indiegala')).stopped, 'login');
  assert.deepEqual(asked(/POST/), []);
  assert.equal(local.data['indiegala:giveaways'].items.length, 3, 'the popup shows them anyway');
  assert.equal(local.data.attention.indiegala.kind, 'login');
  indiegala();
  assert.equal((await run('indiegala')).claimed.length, 3);
  assert.equal(local.data.attention.indiegala, null, 'the user has signed in');

  fresh();
  indiegala({ added: [403, '<html>Just a moment</html>', { 'cf-mitigated': 'challenge' }] });
  assert.equal((await run('indiegala')).stopped, 'challenge');
  assert.equal(local.data.attention.indiegala.kind, 'challenge');
  assert.equal(asked(/POST/).length, 1, 'and does not go on');

  fresh();
  indiegala({ count: 1, added: [200, { status: 'not_available' }] });
  assert.equal((await run('indiegala')).failed, 1);
  assert.deepEqual(results('indiegala'), { 'game-1': 'failed' });
});

/* ------------------------------ Prime Gaming --------------------------- */

function prime({ games, signedIn = true, member = true, slow = 0, host = 'luna.amazon.com' }) {
  const state = Object.fromEntries(games.map((g) => [g.name, { canClaim: member, claimed: false, needsLink: false, code: null, ...g }]));
  let left = slow;
  const list = () =>
    Object.values(state).map((g) => ({
      id: `item.${g.name}`,
      isFGWP: true,
      assets: { title: `Game ${g.name}`, externalClaimLink: `https://gaming.amazon.com/${g.name}/dp/item.${g.name}?ref_=x`, cardMedia: { defaultMedia: { src1x: 'https://m.media-amazon.com/images/I/a.jpg', type: 'IMAGE' } } },
      offers: [
        {
          id: `offer.${g.name}`,
          startTime: '2020-01-01T00:00:00Z',
          endTime: '2099-01-01T00:00:00Z',
          offerSelfConnection: { eligibility: { isClaimed: g.claimed, canClaim: g.canClaim && !g.claimed && !g.needsLink, offerState: 'LIVE', missingRequiredAccountLink: g.needsLink }, orderInformation: g.claimed ? [{ id: 'o', claimCode: g.code, orderState: 'FULFILLED' }] : null },
        },
      ],
    }));
  const answer = ({ method, path, url, body, header, origin }) => {
    if (path === '/claims/home') return [200, `<html><head>\n    <input type='hidden' name='csrf-key' value='csrf' />\n</head></html>`, { url: `https://${host}${path}` }];
    assert.deepEqual([method, url.href, header('csrf-token'), origin], ['POST', `https://${host}/graphql`, 'csrf', `https://${host}`]);
    requests.at(-1).what = body.operationName;
    if (body.operationName === 'FreeGames') {
      for (const g of Object.values(state)) if (g.ordered && left-- <= 0) g.claimed = true;
      return [200, { data: { currentUser: { isSignedIn: signedIn, isAmazonPrime: signedIn && member, isTwitchPrime: false }, games: { items: list() } } }];
    }
    const g = Object.values(state).find((x) => `offer.${x.name}` === body.variables.input.offerIds[0]);
    assert.ok(g.canClaim && !g.needsLink, 'only what may be claimed is asked for');
    g.ordered = true;
    return [200, { data: { placeOrders: { error: null, orderInformation: [{ id: 'o', claimCode: null, orderState: 'IN_PROGRESS' }] } } }];
  };
  visit({ answer, leadsTo: (url) => url.replace('luna.amazon.com', host) });
  return state;
}
const placed = () => asked(/^placeOrders/).length;

test('Prime Gaming: claims what the membership includes and keeps the codes', async () => {
  fresh();
  const state = prime({ games: [{ name: 'one-aga' }, { name: 'two-gog', code: 'ABCD-1234-EFGH' }, { name: 'three-epic', needsLink: true }, { name: 'four-aga', canClaim: false }, { name: 'five-epic', claimed: true, canClaim: false }], slow: 2 });
  const summary = await run('prime');
  assert.deepEqual([summary.claimed, summary.owned, summary.failed], [['Game one-aga', 'Game two-gog'], 1, 0]);
  assert.equal(placed(), 2);
  assert.deepEqual(results('prime'), { 'item.one-aga': 'claimed', 'item.two-gog': 'claimed', 'item.three-epic': 'needs_user', 'item.four-aga': 'unavailable', 'item.five-epic': 'owned' });
  assert.deepEqual((await openCodes()).map((c) => [c.title, c.store, c.code]), [['Game two-gog', 'GOG', 'ABCD-1234-EFGH']]);
  assert.deepEqual([local.data.attention.prime.kind, local.data.attention.prime.params], ['link', { titles: 'Game three-epic', store: 'Epic Games' }]);
  assert.equal(browser.notified.length, 1);
  assert.doesNotMatch(JSON.stringify(local.data.log), /ABCD-1234/, 'the log does not show codes');

  // The user closed the note: the same game does not bring it back.
  local.data.attention.prime = null;
  requests.length = 0;
  await run('prime');
  assert.deepEqual([placed(), browser.notified.length, local.data.attention.prime, browser.created], [0, 1, null, []]);

  // Once the accounts are linked, the game is claimed by itself.
  state['three-epic'].needsLink = false;
  assert.deepEqual((await run('prime')).claimed, ['Game three-epic']);
});

test('Prime Gaming: without Prime or a sign-in nothing is claimed', async () => {
  fresh();
  prime({ games: [{ name: 'one-aga' }], member: false });
  const summary = await run('prime');
  assert.deepEqual([summary.claimed, placed(), local.data['prime:giveaways'].member, results('prime')], [[], 0, false, {}]);
  assert.equal(logged(/no Prime membership/), 1);
  assert.equal((local.data.attention || {}).prime ?? null, null, 'that is no reason to bother the user');
  assert.deepEqual(browser.created, [], 'nor to open a tab');

  fresh();
  prime({ games: [{ name: 'one-aga' }], signedIn: false });
  assert.equal((await run('prime')).stopped, 'login');
  assert.equal(placed(), 0);
  assert.equal(local.data.attention.prime.params.name, 'Amazon');
});

test('Prime Gaming: an order that is confirmed late counts in the next run', async () => {
  fresh();
  prime({ games: [{ name: 'one-gog', code: 'LATE-CODE-1' }], slow: 6 });
  assert.equal((await run('prime')).failed, 1);
  assert.deepEqual((await run('prime')).claimed, ['Game one-gog']);
  assert.equal(placed(), 1, 'it is not ordered twice');
  assert.equal((await openCodes())[0].code, 'LATE-CODE-1');
});

test('Prime Gaming: an order that a run did not see through counts as well', async () => {
  for (const slow of [0, 1]) {
    for (const act of [() => choose({ background: true }), () => tell('ui:stop')]) {
      fresh();
      prime({ games: [{ name: 'one-gog', code: 'KEPT-CODE-1' }], slow });
      const { answer } = stores;
      let acting;
      stores.answer = (request) => {
        if (request.body && request.body.operationName === 'placeOrdersDetailPage') acting = act();
        return answer(request);
      };
      await start('prime');
      await acting;
      if (!(await openCodes()).length) await run('prime'); // it was stopped
      assert.equal((await openCodes())[0].code, 'KEPT-CODE-1');
      assert.deepEqual([placed(), results('prime'), local.data.stats.prime.claimed], [1, { 'item.one-gog': 'claimed' }, 1]);
    }
  }

  fresh();
  prime({ games: [{ name: 'one-gog' }] });
  stores.arrived = () => tell('ui:stop');
  await start('prime');
  assert.deepEqual([browser.created.length, placed(), results('prime')], [1, 0, {}], 'nothing has been ordered yet');
});

test('Prime Gaming: goes on at the address that Amazon sends the country to', async () => {
  for (const background of [false, true]) {
    fresh();
    prime({ games: [{ name: 'one-aga' }], host: 'luna.amazon.de' });
    assert.deepEqual((await run('prime', { background })).claimed, ['Game one-aga']);
    assert.equal(browser.created.length, background ? 0 : 1);
    assert.equal(local.data['prime:giveaways'].items[0].url, 'https://luna.amazon.de/claims/one-aga/dp/item.one-aga');
  }
});

/* -------------------------------- itch.io ------------------------------ */

// games: name -> { off: percent, keep: may be added to the library, owned, ends }
// expires: the session ends while the first game is being added.
function itch({ games, others = {}, perPage = 36, signedIn = true, expires = false, confirms = true, downloadAt = 'https://dev.itch.io', formAt = downloadAt }) {
  const state = structuredClone(games);
  const lists = { games: Object.keys(games), ...others };
  const panel = (inside) => `<div id="user_panel_1" class="user_panel_widget base_widget">${inside ? '<a class="user_link" href="https://player.itch.io"><span class="user_name">Player</span></a>' : '<a data-register_action="header" class="panel_button" href="https://itch.io/login" data-label="log_in">Log in</a>'}</div></div><div data-target="site_promotion" class="header_dropdown"><a href="/login">not about the account</a></div>`;
  const gamePage = ({ owned }) => `<head><meta name="csrf_token" value="csrf" /></head>${owned ? '<div class="purchase_banner"><h2 class="ownership_reason">You own this</h2></div>' : ''}`;
  const form = (name) => `<div class="claim_to_download_box warning_box"><form method="post" action="${formAt}/${name}/claim-key?sig=abc"><input type="hidden" name="csrf_token" value="csrf of the form"/><button class="button">Claim</button></form></div>`;
  const downloadPage = (name, { keep, owned }) => `${panel(signedIn)}<div class="game_download_page page_widget base_widget">${keep && !owned ? form(name) : ''}</div>`;
  const item = (name) => {
    const { off = 100, ends = '2099-01-05' } = games[name] || {};
    return `<item><plainTitle>Game ${name}</plainTitle><imageurl>https://img.itch.zone/x/315x250%23c/x.png</imageurl><price>$${off === 100 ? '0.00' : '1.50'}</price><discountpercent>${off}</discountpercent><fullPrice>$3.00</fullPrice><saleends>${new Date(ends).toUTCString()}</saleends><link>https://dev.itch.io/${name}</link></item>`;
  };
  const answer = ({ method, path, body, query, cookies, origin }) => {
    assert.equal(cookies, true);
    if (path === '/games/on-sale') return [200, panel(signedIn)];
    const [, list] = /^\/([\w-]+)\/on-sale\.xml$/.exec(path) || [];
    if (list) {
      const from = (Number(query.get('page')) - 1) * perPage;
      const names = lists[list] || [];
      return from && from >= names.length ? [404, 'not found'] : [200, `<rss version="2.0">${names.slice(from, from + perPage).map(item).join('')}</rss>`];
    }
    if (method === 'POST') assert.equal(origin, 'https://dev.itch.io', 'the page of the game asks');
    const [, name, step = ''] = /^\/(\w+)(?:\/(.+))?$/.exec(path);
    const game = (state[name] ||= { keep: true });
    if (`${method} ${step}` === 'GET ') return [200, gamePage(game)];
    if (expires) signedIn = false;
    if (`${method} ${step}` === 'GET download/key') return [200, downloadPage(name, game)];
    if (`${method} ${step}` === 'POST download_url') return [200, body.csrf_token === 'csrf' ? { url: `${downloadAt}/${name}/download/key` } : { errors: ['invalid token'] }];
    assert.deepEqual([method, step, query.get('sig'), body], ['POST', 'claim-key', 'abc', { csrf_token: 'csrf of the form' }]);
    if (confirms) game.owned = true;
    return [302, ''];
  };
  visit({ answer });
  return state;
}

test('itch.io: what a 100% discount makes free is added, if the developer allows it', async () => {
  for (const background of [false, true]) {
    fresh();
    const state = itch({ games: { one: { keep: true }, two: { keep: false }, three: { owned: true }, four: { off: 50, keep: true } } });
    const summary = await run('itch', { background });
    assert.deepEqual([summary.claimed, summary.owned, summary.failed, summary.remaining], [['Game one'], 1, 0, undefined]);
    assert.deepEqual(results('itch'), { 'dev.itch.io/one': 'claimed', 'dev.itch.io/two': 'unavailable', 'dev.itch.io/three': 'owned' });
    assert.deepEqual([state.one.owned, state.four.owned], [true, undefined]);
    assert.equal(session.data['account:itch'], 'Player');
    assert.doesNotMatch(JSON.stringify(local.data), /Player|csrf|download\/key/, 'nothing about the account is saved');
    assert.equal(browser.created.length, background ? 0 : 1);

    requests.length = 0;
    await run('itch', { background });
    assert.deepEqual(requests.map((r) => r.what), ['GET itch.io/games/on-sale'], 'nothing is asked for twice, and the list is read once a day');
    assert.deepEqual(browser.created, []);
  }
});

test('itch.io: a run reads on where the last one stopped', async () => {
  fresh();
  const games = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`g${i + 1}`, { off: 30 }]));
  games.g45 = { keep: true };
  itch({ games, others: { 'game-assets': ['asset'] }, perPage: 1 });
  const pagesRead = () => asked(/on-sale\.xml/).length;
  assert.deepEqual((await run('itch')).claimed, []);
  assert.equal(pagesRead(), 40);
  requests.length = 0;
  assert.deepEqual((await run('itch')).claimed, ['Game g45']);
  assert.equal(pagesRead(), 11, 'the other ten and the end of the list');

  requests.length = 0;
  assert.deepEqual((await run('itch', { itch: { others: true } })).claimed, ['Game asset'], 'assets only if the user wants them');
  assert.deepEqual(asked(/\/games\/on-sale\.xml/), []);
});

test('itch.io: what ends first comes first, and the rest waits for the next run', async () => {
  fresh();
  itch({ games: { late: { keep: true, ends: '2099-03-01' }, soon: { keep: true, ends: '2099-02-01' }, last: { keep: true, ends: '2099-04-01' }, over: { keep: true, ends: '2020-01-01' } }, perPage: 2 });
  const settings = { itch: { maxClaimsPerRun: 1 } };
  const first = await run('itch', settings);
  assert.deepEqual([first.claimed, first.remaining, asked(/on-sale\.xml/).length], [['Game soon'], 1, 1], 'no more pages than needed');
  assert.deepEqual((await run('itch', settings)).claimed, ['Game late']);
  assert.deepEqual((await run('itch', settings)).claimed, ['Game last']);
  assert.deepEqual(asked(/over/), []);
});

test('itch.io: without a sign-in nothing is claimed', async () => {
  fresh();
  itch({ games: { one: { keep: true } }, signedIn: false });
  assert.equal((await run('itch')).stopped, 'login');
  assert.deepEqual(asked(/POST/), []);
  assert.equal(local.data.attention.itch.kind, 'login');
  assert.equal(local.data['itch:giveaways'].items.length, 1, 'the popup shows them anyway');

  // The session ends in the middle of a run, on the page of a game.
  for (const known of [{}, { 'itch:access': { lookInTab: Date.now() } }]) {
    fresh(known);
    itch({ games: { one: { keep: true } }, expires: true });
    assert.deepEqual([(await run('itch')).stopped, waitsFor('itch')], ['auth', 'login']);
    assert.deepEqual([asked(/claim-key/), results('itch')], [[], {}]);
  }
});

test('itch.io: counts only what the site confirms, and gives up after three errors in a row', async () => {
  fresh();
  itch({ games: { one: { keep: true } }, confirms: false });
  assert.equal((await run('itch')).failed, 1);
  assert.deepEqual(results('itch'), { 'dev.itch.io/one': 'failed' });

  fresh();
  itch({ games: Object.fromEntries(['a', 'b', 'c', 'd'].map((name) => [name, { keep: true }])), formAt: 'https://example.com' });
  const summary = await run('itch');
  assert.deepEqual([summary.claimed, summary.failed, summary.stopped], [[], 3, 'errors']);
  assert.deepEqual(asked(/claim-key/), [], 'a form that leads elsewhere is not sent');
  assert.equal(logged(/3 errors in a row; the itch\.io step/), 1);

  fresh();
  itch({ games: { one: { keep: true } }, downloadAt: 'https://example.com' });
  assert.equal((await run('itch')).failed, 1);
  assert.deepEqual(asked(/example/), [], 'nor is a page elsewhere opened');
});

/* ---------------------------- Humble Bundle ---------------------------- */

const product = (n, { price = 0 } = {}) => ({
  id: `id-${n}`,
  slug: `game-${n}`,
  title: `Game ${n}`,
  thumbnail: 'https://hb-prd.imgix.net/product-media/a.jpg',
  tag: '$undefined',
  displayPrice: { currentPrice: { type: 'centPrecision', centAmount: price }, basePrice: { type: 'centPrecision', centAmount: 1999 }, isSale: true, validUntil: '2099-01-01T00:00:00.000Z' },
});

// The page is built from data that its scripts hand over in pieces.
function humble(...products) {
  const data = `38:["$","$L7c",null,{"feedItems":[${products.map((value) => JSON.stringify({ relationTo: 'algolia-hit', value })).join()}]}]\n`;
  const half = Math.floor(data.length / 2);
  const scripts = [data.slice(0, half), data.slice(half)].map((piece) => ({ textContent: `self.__next_f.push(${JSON.stringify([1, piece])})` }));
  visit({ page: () => ({ scripts }) });
}

test('Humble Bundle: the user is told once what is free, and nothing is claimed', async () => {
  const note = () => (local.data.attention.humble ? [local.data.attention.humble.kind, local.data.attention.humble.params.titles, local.data.attention.humble.url] : null);
  const byHand = () => run('humble', {}, 'manual');
  fresh();
  humble(product(1, { price: 499 }), product(2));
  const summary = await run('humble');
  assert.deepEqual([summary.claimed, summary.owned, summary.failed, summary.stopped], [[], 0, 0, null]);
  assert.deepEqual(note(), ['claim', 'Game 2', 'https://www.humblebundle.com/store/game-2']);
  assert.deepEqual([browser.notified.length, browser.created.length], [1, 1]);

  await run('humble');
  assert.deepEqual(browser.created, [], 'it looks once a day');
  local.data.attention.humble = null; // the user has opened the page
  await byHand();
  assert.deepEqual([browser.created.length, browser.notified.length, note()], [1, 1, null], 'or when the user starts it, without telling the same again');

  humble(product(2), product(3), product(4));
  await byHand();
  assert.deepEqual(note(), ['claim', 'Game 3, Game 4', 'https://www.humblebundle.com/store']);
  assert.equal(browser.notified.length, 2);

  humble(product(2, { price: 1999 }));
  await byHand();
  assert.deepEqual([note(), local.data['humble:giveaways'].items], [null, []], 'the giveaways are over');
  assert.deepEqual(requests, [], 'the page is only read');
});
