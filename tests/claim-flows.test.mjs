// GOG, IndieGala and Prime Gaming from the first page to the item history: the
// real store modules and page scripts run here against small stand-ins for the
// three sites. They answer in the shapes that the sites had on 2026-12-24.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../src/lib/constants.js';
import { deepMerge } from '../src/lib/util.js';
import { runGog } from '../src/lib/gog.js';
import { runIndiegala } from '../src/lib/indiegala.js';
import { runPrime, openCodes } from '../src/lib/prime.js';

/* ------------------------ stand-in for the browser --------------------- */

const area = () => {
  const self = {
    data: {},
    get: async (keys) => structuredClone(Object.fromEntries([keys].flat().filter((k) => k in self.data).map((k) => [k, self.data[k]]))),
    set: async (values) => void Object.assign(self.data, structuredClone(values)),
  };
  return self;
};
const local = area();
const session = area();
let notified = [];
globalThis.chrome = {
  storage: { local, session },
  // The page scripts run here, with the page that `visit` has set up. As in the
  // browser, only their text gets there, and only plain data comes back.
  scripting: { executeScript: async ({ func, args = [] }) => [{ result: JSON.parse(JSON.stringify((await (0, eval)(`(${func})`)(...structuredClone(args))) ?? null)) }] },
  notifications: { create: async (id, { message }) => notified.push(`${id}: ${message}`) },
  runtime: { getURL: (path) => path },
};
// The pauses between requests are over at once.
const wait = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => wait(fn, 0, ...args);

// A page: what its scripts find in it, and the site that answers them.
//   site(method, path, { body, header, query, cookies }) -> [status, answer]
let requests = [];
function visit({ fields = {}, elements = {}, lists = {}, scripts = [], globals = {}, site, host = 'example.com' }) {
  requests = [];
  delete globalThis.gogAccessToken;
  Object.assign(globalThis, { window: globalThis, ...globals });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { hostname: host, href: `https://${host}/` } });
  globalThis.document = {
    title: 'Store',
    cookie: '',
    scripts: scripts.map((textContent) => ({ textContent })),
    querySelector: (selector) => (selector in fields ? { value: fields[selector] } : null),
    querySelectorAll: (selector) => lists[selector] || [],
    getElementById: (id) => (id in elements ? { textContent: elements[id] } : null),
  };
  globalThis.fetch = async (address, { method = 'GET', headers = {}, body, credentials } = {}) => {
    const url = new URL(address, `https://${host}`);
    const path = (url.host === host ? '' : url.host) + url.pathname;
    requests.push(`${method} ${path}`);
    const [status, answer, extra] = site(method, path, { body: body && JSON.parse(body), header: (name) => headers[name], query: url.searchParams, cookies: credentials === 'include' }) || [404, 'not found'];
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status, headers: extra });
  };
}

// What the runner hands to a store module.
async function run(runner, platform, settings = {}) {
  const tabs = new Set();
  const ctx = {
    platform,
    settings: deepMerge(DEFAULT_SETTINGS, settings),
    cancelled: false,
    setPhase() {},
    openTab: async (url) => tabs.add(url) && url,
    closeTab: async (id) => tabs.delete(id),
  };
  const summary = await runner(ctx);
  assert.equal(tabs.size, 0, 'the tab is closed');
  return summary;
}
const fresh = (data = {}) => {
  local.data = structuredClone(data);
  session.data = {};
  notified = [];
};
const results = (store) => Object.fromEntries(Object.entries(local.data[`${store}:items`] || {}).map(([key, r]) => [key, r.s]));
const asked = (pattern) => requests.filter((r) => pattern.test(r));

/* ---------------------------------- GOG -------------------------------- */

const TOKEN = 'token-of-the-page';
const freeGame = (id, more = {}) => ({ id: String(id), slug: `game_${id}`, title: `Game ${id}`, productType: 'game', productState: 'default', price: { finalMoney: { amount: '0.00' } }, tags: [], ...more });

function gog({ catalog = [], owned = [], giveaway = null, refuses = [], total = 0, signedIn = true, claimed = false } = {}) {
  const state = { claimed, orders: [], owned: new Set(owned), cart: ['something of the user'] };
  const sections = [{ sectionType: 'BANNER', sectionId: 'b' }, ...(giveaway ? [{ sectionType: 'GIVEAWAY_SECTION', sectionId: 'g' }] : [])];
  const store = { 'https://sections.gog.com/v1/pages/2f?locale=en-US': { body: { sections } } };
  if (giveaway) store['https://sections.gog.com/v1/pages/2f/sections/g?locale=en-US'] = { body: { properties: { endDate: '2099-01-01T00:00:00Z', product: giveaway } } };
  const site = (method, path, { body, header, query, cookies }) => {
    if (path === '/userData.json') return [200, { isLoggedIn: signedIn, username: signedIn ? 'Player' : '', country: 'TR', selectedCurrency: { code: 'TRY' }, email: 'player@example.com' }];
    if (path === '/giveaway/status') return [200, { isClaimed: state.claimed }];
    if (path === '/user/data/games') return [200, { owned: [...state.owned].map(Number) }];
    if (path === 'catalog.gog.com/v1/catalog') {
      assert.equal(cookies, false, 'the catalog is asked without cookies');
      assert.deepEqual([query.get('countryCode'), query.get('currencyCode')], ['TR', 'TRY']);
      const page = Number(query.get('page'));
      return [200, { pages: Math.ceil(catalog.length / 100) || 1, products: catalog.slice((page - 1) * 100, page * 100) }];
    }
    if (header('Authorization') !== `Bearer ${TOKEN}`) return [401, { message: 'Unauthorized' }];
    if (method === 'POST' && path === '/giveaway/claim') {
      state.claimed = true;
      return [201, {}];
    }
    const [, id, , gameId] = /^api\.gog\.com\/v1\/checkout(?:\/([^/]+)(\/add\/(\d+)|\/payment)?)?$/.exec(path) || [];
    if (method === 'POST' && path === 'api.gog.com/v1/checkout') {
      const order = { items: query.get('empty') === '1' ? [] : [...state.cart], status: 'IN_PROGRESS', paid: false };
      return [201, { publicOrderId: `o${state.orders.push(order)}` }];
    }
    const order = state.orders[Number(id.slice(1)) - 1];
    if (gameId) {
      if (refuses.includes(gameId)) return [400, { message: 'Product is not available' }];
      order.items.push(gameId);
      return [200, {}];
    }
    if (path.endsWith('/payment')) {
      assert.deepEqual([body.method, body.checksum, body.issuer], ['free', `sum${order.items.length}`, { useWalletFunds: false }]);
      Object.assign(order, { paid: true, looks: 0 });
      return [200, {}];
    }
    if (order.paid && (order.looks += 1) === 2) {
      order.status = 'COMPLETED_SUCCESSFULLY'; // takes GOG a moment
      for (const item of order.items) state.owned.add(item);
    }
    return [200, { checksum: `sum${order.items.length}`, orderStatus: order.status, itemsInCart: order.items.map((x) => ({ id: Number(x) })), orderSummary: { total: `${total}.00`, totalRaw: { value: total * 100 } }, orderFlags: { isFree: total === 0 }, checkoutMessages: [], gift: { giftStatus: 'none' } }];
  };
  visit({ host: 'www.gog.com', elements: { 'gogcom-store-state': JSON.stringify(store) }, globals: { gogAccessToken: TOKEN }, site });
  return state;
}

test('GOG: the giveaway is claimed once and counts when GOG confirms it', async () => {
  const giveaway = { slug: 'some_game', title: 'Some Game' };
  fresh();
  const state = gog({ giveaway });
  const settings = { claimMode: 'discounted' };
  assert.deepEqual((await run(runGog, 'gog', settings)).claimed, ['Some Game']);
  assert.equal(state.claimed, true);
  assert.deepEqual(results('gog'), { 'giveaway:some_game': 'claimed' });
  assert.equal(session.data['account:gog'], 'Player');
  assert.doesNotMatch(JSON.stringify(local.data), /Player|player@|token-of/, 'nothing about the account is saved');
  assert.deepEqual(asked(/checkout|catalog/), [], 'giveaways only: nothing is ordered');

  requests.length = 0;
  assert.deepEqual((await run(runGog, 'gog', settings)).claimed, []);
  assert.deepEqual(asked(/giveaway/), [], 'not asked for again');

  fresh();
  gog({ giveaway });
  await run(runGog, 'gog', { ...settings, gog: { giveaways: false } });
  assert.deepEqual(asked(/giveaway/), [], 'switched off in the settings: GOG gets no agreement');
  assert.equal(local.data['gog:giveaways'].items.length, 1, 'but the popup shows it');

  fresh();
  gog({ giveaway, claimed: true });
  assert.equal((await run(runGog, 'gog', settings)).owned, 1);
  assert.deepEqual(asked(/POST/), []);
});

test('GOG: free games are ordered ten at a time, outside of the user’s cart', async () => {
  const games = Array.from({ length: 13 }, (_, i) => freeGame(i + 1));
  const catalog = [...games, freeGame(50, { productType: 'pack' }), freeGame(60, { title: 'Game Demo' }), freeGame(70, { price: { finalMoney: { amount: '4.99' } } })];
  fresh();
  const state = gog({ catalog, owned: ['1'], refuses: ['2'] });
  const summary = await run(runGog, 'gog', { gog: { maxClaimsPerRun: 100 } });
  assert.deepEqual(state.orders.map((o) => [o.items.length, o.paid]), [[9, true], [2, true], [1, true]], '12 games, one of them refused, and the pack on its own');
  assert.equal(summary.claimed.length, 12);
  assert.ok(!state.orders.some((o) => o.items.includes('60') || o.items.includes('70') || o.items.includes('something of the user')));
  assert.equal(results('gog')['2'], 'unavailable');
  assert.equal(results('gog')['50'], 'claimed');
  assert.deepEqual([local.data['gog:scan'].done, local.data['gog:scan'].total], [13, 14]);

  requests.length = 0;
  assert.deepEqual((await run(runGog, 'gog')).claimed, []);
  assert.deepEqual(asked(/checkout|catalog/), [], 'nothing is left, and the catalog is asked once a day');
});

test('GOG: what is over the limit of a run waits for the next one', async () => {
  fresh();
  const state = gog({ catalog: Array.from({ length: 30 }, (_, i) => freeGame(i + 1)) });
  const summary = await run(runGog, 'gog', { gog: { maxClaimsPerRun: 20 } });
  assert.deepEqual([state.orders.length, summary.claimed.length, summary.remaining], [2, 20, 10]);
  assert.equal((await run(runGog, 'gog', { gog: { maxClaimsPerRun: 20 } })).claimed.length, 10);
});

test('GOG: an order that is not free is never completed', async () => {
  fresh();
  const state = gog({ catalog: [freeGame(1), freeGame(2)], total: 5 });
  const summary = await run(runGog, 'gog');
  assert.deepEqual(asked(/payment/), []);
  assert.deepEqual([summary.claimed, summary.failed, state.orders.length], [[], 2, 1]);
  assert.deepEqual(results('gog'), { 1: 'failed', 2: 'failed' });

  // Afterwards each game has an order of its own.
  for (const r of Object.values(local.data['gog:items'])) r.at = 0;
  await run(runGog, 'gog');
  assert.deepEqual(state.orders.map((o) => o.items), [['1', '2'], ['1'], ['2']]);
  assert.deepEqual(asked(/payment/), []);
});

test('GOG: without a sign-in nothing is claimed, and the user is told once', async () => {
  fresh();
  gog({ giveaway: { slug: 'some_game', title: 'Some Game' }, catalog: [freeGame(1)], signedIn: false });
  assert.equal((await run(runGog, 'gog')).stopped, 'login');
  assert.deepEqual(asked(/POST|catalog/), []);
  assert.equal(local.data.attention.gog.kind, 'login');
  await run(runGog, 'gog');
  assert.equal(notified.length, 1);

  // The session ends in the middle of a run.
  fresh();
  gog({ catalog: [freeGame(1)] });
  globalThis.gogAccessToken = 'expired';
  assert.equal((await run(runGog, 'gog')).stopped, 'auth');
  assert.equal(local.data.attention.gog.kind, 'login');
});

/* ------------------------------- IndieGala ----------------------------- */

const uuid = (n) => `9303ce41-0000-4000-8000-00000000000${n}`;
const card = (n) => {
  const parts = {
    'a.fit-click, a[href]': { href: `https://freebies.indiegala.com/game-${n}` },
    '.product-title': { textContent: ` Game ${n} ` },
    img: { getAttribute: (name) => (name === 'data-img-src' ? `https://www.indiegalacdn.com/imgs/devs/x/products/${uuid(n)}/prodcover/a.jpg` : null) },
  };
  return { querySelector: (selector) => parts[selector] || null };
};

function indiegala({ count = 3, owned = [], signedIn = true, answer } = {}) {
  const library = new Set(owned);
  const site = (method, path, { header, cookies }) => {
    assert.equal(cookies, true);
    const page = /^\/game-(\d)$/.exec(path);
    if (method === 'GET' && page) return [200, `<script>dataToSend['gala_page_id'] = '${uuid(page[1])}';</script>`];
    const [, id, slug] = /^\/developers\/ajax\/add-to-library\/([\w-]+)\/([\w-]+)\/freebies$/.exec(path) || [];
    if (method !== 'POST' || header('X-CSRFToken') !== 'csrf') return [403, 'no'];
    if (answer) return answer;
    assert.equal(id, uuid(slug.slice(-1)));
    if (library.has(slug)) return [200, { status: 'added' }];
    library.add(slug);
    return [200, { status: 'ok' }];
  };
  visit({
    host: 'freebies.indiegala.com',
    fields: { 'input[name="csrfmiddlewaretoken"]': 'csrf' },
    lists: { '.products-col-inner': Array.from({ length: count }, (_, i) => card(i + 1)) },
    scripts: [`var userIsLogged = ${signedIn};`],
    site,
  });
  return library;
}

test('IndieGala: every game of the freebies page is added once', async () => {
  fresh();
  const library = indiegala({ owned: ['game-2'] });
  const summary = await run(runIndiegala, 'indiegala');
  assert.deepEqual([summary.claimed, summary.owned], [['Game 1', 'Game 3'], 1]);
  assert.equal(library.size, 3);
  assert.deepEqual(results('indiegala'), { 'game-1': 'claimed', 'game-2': 'owned', 'game-3': 'claimed' });

  requests.length = 0;
  await run(runIndiegala, 'indiegala');
  assert.deepEqual(requests, [], 'nothing is asked for twice');
});

test('IndieGala: stops for a sign-in and for the site’s own browser check', async () => {
  fresh();
  indiegala({ signedIn: false });
  assert.equal((await run(runIndiegala, 'indiegala')).stopped, 'login');
  assert.deepEqual(requests, []);
  assert.equal(local.data['indiegala:giveaways'].items.length, 3, 'the popup shows them anyway');

  fresh();
  indiegala({ answer: [403, '<html>Just a moment</html>', { 'cf-mitigated': 'challenge' }] });
  assert.equal((await run(runIndiegala, 'indiegala')).stopped, 'challenge');
  assert.equal(local.data.attention.indiegala.kind, 'challenge');
  assert.equal(asked(/POST/).length, 1, 'and does not go on');

  fresh();
  indiegala({ count: 1, answer: [200, { status: 'not_available' }] });
  assert.equal((await run(runIndiegala, 'indiegala')).failed, 1);
  assert.deepEqual(results('indiegala'), { 'game-1': 'failed' });
});

/* ------------------------------ Prime Gaming --------------------------- */

function prime({ games, signedIn = true, member = true, slow = 0 }) {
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
  const site = (method, path, { body, header }) => {
    assert.deepEqual([method, path, header('csrf-token')], ['POST', '/graphql', 'csrf']);
    requests.push(body.operationName);
    if (body.operationName === 'FreeGames') {
      for (const g of Object.values(state)) if (g.ordered && left-- <= 0) g.claimed = true;
      return [200, { data: { currentUser: { isSignedIn: signedIn, isAmazonPrime: signedIn && member, isTwitchPrime: false }, games: { items: list() } } }];
    }
    const g = Object.values(state).find((x) => `offer.${x.name}` === body.variables.input.offerIds[0]);
    assert.ok(g.canClaim && !g.needsLink, 'only what may be claimed is asked for');
    g.ordered = true;
    return [200, { data: { placeOrders: { error: null, orderInformation: [{ id: 'o', claimCode: null, orderState: 'IN_PROGRESS' }] } } }];
  };
  visit({ host: 'luna.amazon.com', fields: { 'input[name="csrf-key"]': 'csrf' }, site });
  return state;
}
const placed = () => asked(/^placeOrders/).length;

test('Prime Gaming: claims what the membership includes and keeps the codes', async () => {
  fresh();
  const state = prime({ games: [{ name: 'one-aga' }, { name: 'two-gog', code: 'ABCD-1234-EFGH' }, { name: 'three-epic', needsLink: true }, { name: 'four-aga', canClaim: false }, { name: 'five-epic', claimed: true, canClaim: false }], slow: 2 });
  const summary = await run(runPrime, 'prime');
  assert.deepEqual([summary.claimed, summary.owned, summary.failed], [['Game one-aga', 'Game two-gog'], 1, 0]);
  assert.equal(placed(), 2);
  assert.deepEqual(results('prime'), { 'item.one-aga': 'claimed', 'item.two-gog': 'claimed', 'item.three-epic': 'needs_user', 'item.four-aga': 'unavailable', 'item.five-epic': 'owned' });
  assert.deepEqual((await openCodes()).map((c) => [c.title, c.store, c.code]), [['Game two-gog', 'GOG', 'ABCD-1234-EFGH']]);
  assert.deepEqual([local.data.attention.prime.kind, local.data.attention.prime.params], ['link', { titles: 'Game three-epic', store: 'Epic Games' }]);
  assert.equal(notified.length, 1);
  assert.doesNotMatch(JSON.stringify(local.data.log), /ABCD-1234/, 'the log does not show codes');

  // The user closed the note: the same game does not bring it back.
  local.data.attention.prime = null;
  requests.length = 0;
  await run(runPrime, 'prime');
  assert.deepEqual([placed(), notified.length, local.data.attention.prime], [0, 1, null]);

  // Once the accounts are linked, the game is claimed by itself.
  state['three-epic'].needsLink = false;
  assert.deepEqual((await run(runPrime, 'prime')).claimed, ['Game three-epic']);
});

test('Prime Gaming: without Prime or a sign-in nothing is claimed', async () => {
  fresh();
  prime({ games: [{ name: 'one-aga' }], member: false });
  const summary = await run(runPrime, 'prime');
  assert.deepEqual([summary.claimed, placed(), local.data['prime:giveaways'].member], [[], 0, false]);
  assert.match(local.data.log[0].msg, /no Prime membership/);
  assert.equal((local.data.attention || {}).prime ?? null, null, 'that is no reason to bother the user');

  fresh();
  prime({ games: [{ name: 'one-aga' }], signedIn: false });
  assert.equal((await run(runPrime, 'prime')).stopped, 'login');
  assert.equal(placed(), 0);
  assert.equal(local.data.attention.prime.params.name, 'Amazon');
});

test('Prime Gaming: an order that is confirmed late counts in the next run', async () => {
  fresh();
  prime({ games: [{ name: 'one-gog', code: 'LATE-CODE-1' }], slow: 6 });
  assert.equal((await run(runPrime, 'prime')).failed, 1);
  assert.deepEqual((await run(runPrime, 'prime')).claimed, ['Game one-gog']);
  assert.equal(placed(), 1, 'it is not ordered twice');
  assert.equal((await openCodes())[0].code, 'LATE-CODE-1');
});
