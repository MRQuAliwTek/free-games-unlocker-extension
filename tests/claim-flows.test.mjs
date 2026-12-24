// GOG, IndieGala, Prime Gaming, itch.io and Humble Bundle from the first page
// to the item history: the real store modules and page scripts run here against
// small stand-ins for the sites. They answer in the shapes that the sites had
// on 2026-12-24.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../src/lib/constants.js';
import { deepMerge } from '../src/lib/util.js';
import { runGog } from '../src/lib/gog.js';
import { runIndiegala } from '../src/lib/indiegala.js';
import { runPrime, openCodes } from '../src/lib/prime.js';
import { runItch } from '../src/lib/itch.js';
import { runHumble } from '../src/lib/humble.js';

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
let openPage = () => {}; // sets up the page that a tab goes to, for a site with several
const tabEvents = new Set();
globalThis.chrome = {
  storage: { local, session },
  tabs: {
    update: async (id, { url }) => {
      openPage(url);
      for (const status of ['loading', 'complete']) for (const fn of tabEvents) fn(id, { status });
    },
    get: async (id) => ({ id, status: 'complete' }),
    onUpdated: { addListener: (fn) => tabEvents.add(fn), removeListener: (fn) => tabEvents.delete(fn) },
    onRemoved: { addListener() {}, removeListener() {} },
  },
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
function visit({ fields = {}, elements = {}, lists = {}, scripts = [], globals = {}, site, host = 'example.com', path: pathname = '/', page = {} }) {
  delete globalThis.gogAccessToken;
  Object.assign(globalThis, { window: globalThis, ...globals });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(pathname, `https://${host}`) });
  globalThis.document = {
    title: 'Store',
    cookie: '',
    readyState: 'complete',
    scripts: scripts.map((textContent) => ({ textContent })),
    querySelector: (selector) => (selector in fields ? { value: fields[selector] } : page[selector] || null),
    querySelectorAll: (selector) => lists[selector] || [],
    getElementById: (id) => (id in elements ? { textContent: elements[id] } : null),
  };
  globalThis.fetch = async (address, { method = 'GET', headers = {}, body, credentials } = {}) => {
    const url = new URL(address, `https://${host}`);
    const path = (url.host === host ? '' : url.host) + url.pathname;
    requests.push(`${method} ${path}`);
    const [status, answer, extra] = site(method, path, { body: body && (body instanceof URLSearchParams ? Object.fromEntries(body) : JSON.parse(body)), header: (name) => headers[name], query: url.searchParams, cookies: credentials === 'include' }) || [404, 'not found'];
    return new Response(typeof answer === 'string' ? answer : JSON.stringify(answer), { status, headers: extra });
  };
}

// What the runner hands to a store module.
let opened = [];
async function run(runner, platform, settings = {}, more = {}) {
  const tabs = new Set();
  const ctx = {
    platform,
    settings: deepMerge(DEFAULT_SETTINGS, settings),
    cancelled: false,
    setPhase() {},
    openTab: async (url) => {
      openPage(url);
      opened.push(url);
      tabs.add(url);
      return url;
    },
    closeTab: async (id) => tabs.delete(id),
    ...more,
  };
  const summary = await runner(ctx);
  assert.equal(tabs.size, 0, 'the tab is closed');
  return summary;
}
const fresh = (data = {}) => {
  local.data = structuredClone(data);
  session.data = {};
  notified = [];
  requests = [];
  opened = [];
  openPage = () => {};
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

/* -------------------------------- itch.io ------------------------------ */

// A page as far as the extension looks at it: selector -> element. The site
// answers with the number of a page; the stand-in for DOMParser looks it up.
const node = (attributes = {}, inputs = []) => ({ textContent: attributes.text, getAttribute: (name) => attributes[name] ?? null, querySelectorAll: () => inputs });
const pages = [];
const html = (page) => `page ${pages.push(page) - 1}`;
globalThis.DOMParser = class {
  parseFromString(text) {
    const page = pages[Number(text.slice(5))];
    return { querySelector: (selector) => page[selector] || null };
  }
};
const LOGIN_LINK = '.user_panel_widget a[href$="/login"]';
const FORM = '.claim_to_download_box form';

// games: name -> { off: percent, keep: may be added to the library, owned, ends }
function itch({ games, others = {}, perPage = 36, signedIn = true, expired = false, confirms = true, formAt = 'https://dev.itch.io' }) {
  const state = structuredClone(games);
  const lists = { games: Object.keys(games), ...others };
  const panel = (inside) => ({ '.user_panel_widget': node(), ...(inside ? { '.user_panel_widget .user_name': node({ text: ' Player ' }) } : { [LOGIN_LINK]: node() }) });
  const gamePage = ({ owned }) => ({ 'meta[name="csrf_token"]': node({ value: 'csrf' }), ...(owned && { '.purchase_banner .ownership_reason': node() }) });
  const downloadPage = (name, { keep, owned }) => ({
    ...panel(signedIn && !expired),
    '.game_download_page': node(),
    ...(keep && !owned && { [FORM]: node({ action: `${formAt}/${name}/claim-key?sig=abc` }, [node({ name: 'csrf_token', value: 'csrf of the form' })]) }),
  });
  const item = (name) => {
    const { off = 100, ends = '2099-01-05' } = games[name] || {};
    return `<item><plainTitle>Game ${name}</plainTitle><imageurl>https://img.itch.zone/x/315x250%23c/x.png</imageurl><price>$${off === 100 ? '0.00' : '1.50'}</price><discountpercent>${off}</discountpercent><fullPrice>$3.00</fullPrice><saleends>${new Date(ends).toUTCString()}</saleends><link>https://dev.itch.io/${name}</link></item>`;
  };
  const site = (method, path, { body, query, cookies }) => {
    assert.equal(cookies, true);
    const [, list] = /^\/([\w-]+)\/on-sale\.xml$/.exec(path) || [];
    if (list) {
      const from = (Number(query.get('page')) - 1) * perPage;
      const names = lists[list] || [];
      return from && from >= names.length ? [404, 'not found'] : [200, `<rss version="2.0">${names.slice(from, from + perPage).map(item).join('')}</rss>`];
    }
    const [, name, step = ''] = /^\/(\w+)(?:\/(.+))?$/.exec(path);
    const game = (state[name] ||= { keep: true });
    if (`${method} ${step}` === 'GET ') return [200, html(gamePage(game))];
    if (`${method} ${step}` === 'GET download/key') return [200, html(downloadPage(name, game))];
    if (`${method} ${step}` === 'POST download_url') return [200, body.csrf_token === 'csrf' ? { url: `https://dev.itch.io/${name}/download/key` } : { errors: ['invalid token'] }];
    assert.deepEqual([method, step, query.get('sig'), body], ['POST', 'claim-key', 'abc', { csrf_token: 'csrf of the form' }]);
    if (confirms) game.owned = true;
    return [302, ''];
  };
  openPage = (address) => {
    const { host, pathname } = new URL(address);
    visit({ host, path: pathname, page: host === 'itch.io' ? panel(signedIn) : gamePage((state[pathname.slice(1)] ||= { keep: true })), site });
  };
  return state;
}

test('itch.io: what a 100% discount makes free is added, if the developer allows it', async () => {
  fresh();
  const state = itch({ games: { one: { keep: true }, two: { keep: false }, three: { owned: true }, four: { off: 50, keep: true } } });
  const summary = await run(runItch, 'itch');
  assert.deepEqual([summary.claimed, summary.owned, summary.failed, summary.remaining], [['Game one'], 1, 0, undefined]);
  assert.deepEqual(results('itch'), { 'dev.itch.io/one': 'claimed', 'dev.itch.io/two': 'unavailable', 'dev.itch.io/three': 'owned' });
  assert.deepEqual([state.one.owned, state.four.owned], [true, undefined]);
  assert.equal(session.data['account:itch'], 'Player');
  assert.doesNotMatch(JSON.stringify(local.data), /Player|csrf|download\/key/, 'nothing about the account is saved');

  requests.length = 0;
  await run(runItch, 'itch');
  assert.deepEqual(requests, [], 'nothing is asked for twice, and the list is read once a day');
});

test('itch.io: a run reads on where the last one stopped', async () => {
  fresh();
  const games = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`g${i + 1}`, { off: 30 }]));
  games.g45 = { keep: true };
  itch({ games, others: { 'game-assets': ['asset'] }, perPage: 1 });
  const pagesRead = () => asked(/on-sale/).length;
  assert.deepEqual((await run(runItch, 'itch')).claimed, []);
  assert.equal(pagesRead(), 40);
  requests.length = 0;
  assert.deepEqual((await run(runItch, 'itch')).claimed, ['Game g45']);
  assert.equal(pagesRead(), 11, 'the other ten and the end of the list');

  requests.length = 0;
  assert.deepEqual((await run(runItch, 'itch', { itch: { others: true } })).claimed, ['Game asset'], 'assets only if the user wants them');
  assert.deepEqual(asked(/\/games\//), []);
});

test('itch.io: what ends first comes first, and the rest waits for the next run', async () => {
  fresh();
  itch({ games: { late: { keep: true, ends: '2099-03-01' }, soon: { keep: true, ends: '2099-02-01' }, last: { keep: true, ends: '2099-04-01' }, over: { keep: true, ends: '2020-01-01' } }, perPage: 2 });
  const settings = { itch: { maxClaimsPerRun: 1 } };
  const first = await run(runItch, 'itch', settings);
  assert.deepEqual([first.claimed, first.remaining, asked(/on-sale/).length], [['Game soon'], 1, 1], 'no more pages than needed');
  assert.deepEqual((await run(runItch, 'itch', settings)).claimed, ['Game late']);
  assert.deepEqual((await run(runItch, 'itch', settings)).claimed, ['Game last']);
  assert.deepEqual(asked(/over/), []);
});

test('itch.io: without a sign-in nothing is claimed', async () => {
  fresh();
  itch({ games: { one: { keep: true } }, signedIn: false });
  assert.equal((await run(runItch, 'itch')).stopped, 'login');
  assert.deepEqual(asked(/POST/), []);
  assert.equal(local.data.attention.itch.kind, 'login');
  assert.equal(local.data['itch:giveaways'].items.length, 1, 'the popup shows them anyway');

  // The session ends in the middle of a run.
  fresh();
  itch({ games: { one: { keep: true } }, expired: true });
  assert.equal((await run(runItch, 'itch')).stopped, 'auth');
  assert.deepEqual(asked(/claim-key/), []);
  assert.equal(local.data.attention.itch.kind, 'login');
});

test('itch.io: counts only what the site confirms, and gives up after three errors in a row', async () => {
  fresh();
  itch({ games: { one: { keep: true } }, confirms: false });
  assert.equal((await run(runItch, 'itch')).failed, 1);
  assert.deepEqual(results('itch'), { 'dev.itch.io/one': 'failed' });

  fresh();
  itch({ games: Object.fromEntries(['a', 'b', 'c', 'd'].map((name) => [name, { keep: true }])), formAt: 'https://example.com' });
  const summary = await run(runItch, 'itch');
  assert.deepEqual([summary.claimed, summary.failed, summary.stopped], [[], 3, 'errors']);
  assert.deepEqual(asked(/claim-key/), [], 'a form that leads elsewhere is not sent');
  assert.match(local.data.log[0].msg, /3 errors in a row; the itch\.io step/);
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
  visit({ host: 'www.humblebundle.com', path: '/store', scripts: [data.slice(0, half), data.slice(half)].map((piece) => `self.__next_f.push(${JSON.stringify([1, piece])})`) });
}

test('Humble Bundle: the user is told once what is free, and nothing is claimed', async () => {
  const note = () => (local.data.attention.humble ? [local.data.attention.humble.kind, local.data.attention.humble.params.titles, local.data.attention.humble.url] : null);
  const byHand = () => run(runHumble, 'humble', {}, { manual: true });
  fresh();
  humble(product(1, { price: 499 }), product(2));
  const summary = await run(runHumble, 'humble');
  assert.deepEqual([summary.claimed, summary.owned, summary.failed, summary.stopped], [[], 0, 0, null]);
  assert.deepEqual(note(), ['claim', 'Game 2', 'https://www.humblebundle.com/store/game-2']);
  assert.equal(notified.length, 1);

  await run(runHumble, 'humble');
  assert.equal(opened.length, 1, 'it looks once a day');
  local.data.attention.humble = null; // the user has opened the page
  await byHand();
  assert.deepEqual([opened.length, notified.length, note()], [2, 1, null], 'or when the user starts it, without telling the same again');

  humble(product(2), product(3), product(4));
  await byHand();
  assert.deepEqual(note(), ['claim', 'Game 3, Game 4', 'https://www.humblebundle.com/store']);
  assert.equal(notified.length, 2);

  humble(product(2, { price: 1999 }));
  await byHand();
  assert.deepEqual([note(), local.data['humble:giveaways'].items], [null, []], 'the giveaways are over');
  assert.deepEqual(requests, [], 'the page is only read');
});
