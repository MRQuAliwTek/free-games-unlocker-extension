import test from 'node:test';
import assert from 'node:assert/strict';
import { gameUrl, pictureOf, parseUser, parseHome, parseGiveaway, buildCatalogUrl, parseCatalog, parseOwned, checkOrder, orderState, classifyAnswer } from '../src/lib/gog-parse.js';

const NOW = Date.parse('2026-12-24T09:00:00Z');
const PICTURE = 'a'.repeat(64);

test('the giveaway of the home page', () => {
  const properties = {
    endDate: '2026-12-27T14:00:00Z',
    product: { slug: 'some_game', title: 'Some Game', coverHorizontal: `https://images.gog-statics.com/${PICTURE}.png` },
  };
  assert.deepEqual(parseGiveaway(properties, NOW), {
    key: 'giveaway:some_game',
    title: 'Some Game',
    url: 'https://www.gog.com/en/game/some_game',
    image: `https://images.gog-statics.com/${PICTURE}_product_tile_extended_432x243.jpg`,
    endDate: Date.parse('2026-12-27T14:00:00Z'),
  });
  assert.equal(parseGiveaway(properties, Date.parse('2026-12-28T00:00:00Z')), null, 'over');
  assert.equal(parseGiveaway({ product: { slug: 'old_world_blues' } }, NOW).title, 'Old World Blues', 'the title can be missing');
  for (const nothing of [null, undefined, {}, { product: null }, { product: {} }]) assert.equal(parseGiveaway(nothing, NOW), null);
});

test('where the home page keeps its giveaway', () => {
  const page = (state) => `<html><script>var a = {};</script><script id="gogcom-store-state" type="application/json">${JSON.stringify(state)}</script></html>`;
  const sections = (...list) => ({ 'https://sections.gog.com/v1/pages/2f?locale=en-US': { body: { sections: list } } });
  const giveaway = { sectionType: 'GIVEAWAY_SECTION', sectionId: 'abc' };
  const properties = { product: { slug: 'some_game' } };
  assert.deepEqual(parseHome(page({ ...sections({ sectionType: 'BANNER', sectionId: 'x' }, giveaway), 'https://sections.gog.com/v1/pages/2f/sections/abc?locale=en-US': { body: { properties } } })), { properties });
  assert.equal(parseHome(page(sections({ sectionType: 'BANNER', sectionId: 'x' }))), null, 'there is none at the moment');
  for (const other of [page(sections(giveaway)), page({}), '<html></html>', '', null]) assert.equal(parseHome(other), undefined, 'the page looks different');
});

test('who is signed in', () => {
  assert.deepEqual(parseUser({ isLoggedIn: true, username: ' Player ', country: 'TR', selectedCurrency: { code: 'TRY' }, email: 'someone' }), { loaded: true, loggedIn: true, accountName: 'Player', country: 'TR', currency: 'TRY' });
  assert.equal(parseUser({ isLoggedIn: false }).loggedIn, false);
  assert.deepEqual(parseUser(null), { loaded: false });
});

test('addresses and pictures', () => {
  assert.equal(gameUrl(''), 'https://www.gog.com/en/');
  assert.equal(pictureOf('https://example.com/picture.png'), null);
  assert.equal(pictureOf(null), null);
  const url = new URL(buildCatalogUrl({ page: 2, country: 'TR', currency: 'TRY' }));
  assert.equal(url.origin + url.pathname, 'https://catalog.gog.com/v1/catalog');
  assert.deepEqual([url.searchParams.get('price'), url.searchParams.get('page'), url.searchParams.get('countryCode'), url.searchParams.get('currencyCode')], ['between:0,0', '2', 'TR', 'TRY']);
});

// Shapes of catalog.gog.com on 2026-12-24.
const product = (over) => ({
  id: '2052407773',
  slug: 'painkiller_rtx',
  title: 'Painkiller RTX',
  productType: 'game',
  productState: 'default',
  price: { final: 'TL 0,00', finalMoney: { amount: '0.00', currency: 'TRY', discount: '0.00' } },
  tags: [{ name: 'Classic', slug: 'classic' }],
  ...over,
});

test('only what costs exactly nothing is taken from the catalog', () => {
  const { pages, games } = parseCatalog({
    pages: 5,
    products: [
      product(),
      product({ id: '1718407023', slug: 'mystic_land_demo', title: 'Mystic Land Demo' }),
      product({ id: '3', title: 'Tagged', tags: [{ slug: 'demo' }] }),
      product({ id: '1518334805', title: 'Kao the Kangaroo', productType: 'pack' }),
      product({ id: '5', title: 'Costs something', price: { finalMoney: { amount: '0.99' } } }),
      product({ id: '6', title: 'No price', price: null }),
      product({ id: '7', title: 'Empty price', price: { finalMoney: { amount: '' } } }),
      product({ id: '8', title: 'Not out yet', productState: 'coming-soon' }),
      product({ id: 'x9', title: 'No number' }),
      null,
    ],
  });
  assert.equal(pages, 5);
  assert.deepEqual(games.map((g) => [g.key, g.pack, g.demo]), [
    ['2052407773', false, false],
    ['1718407023', false, true],
    ['3', false, true],
    ['1518334805', true, false],
  ]);
  assert.equal(parseCatalog({ products: 'none' }), null);
  assert.equal(parseCatalog(null), null);
});

test('the library', () => {
  assert.deepEqual([...parseOwned({ owned: [1, 2] })], ['1', '2']);
  assert.equal(parseOwned({ message: 'Unauthorized' }), null);
});

const order = (over) => ({
  checksum: 'c1',
  orderStatus: 'IN_PROGRESS',
  itemsInCart: [{ id: 1 }, { id: '2' }],
  orderSummary: { total: '0.00', totalRaw: { value: 0 } },
  orderFlags: { isFree: true },
  checkoutMessages: [],
  gift: { giftStatus: 'none' },
  ...over,
});

const games = ['1', '2'].map((key) => ({ key, url: gameUrl(`game_${key}`) }));

test('an order is completed only when GOG calls it free, its total is 0 and nothing else is in it', () => {
  assert.deepEqual(checkOrder(order(), games), { ok: true, checksum: 'c1', ids: ['1', '2'] });
  assert.deepEqual(checkOrder(order({ itemsInCart: [{ id: 1 }] }), games).ids, ['1'], 'what GOG left out is reported');
  const code = (over, wanted = games) => checkOrder(order(over), wanted).code;
  assert.equal(code({ orderSummary: { total: '9.99', totalRaw: { value: 999 } } }), 'notFree');
  assert.equal(code({ orderSummary: { total: '0.00' } }), 'notFree', 'a total that cannot be read is not 0');
  assert.equal(code({ orderSummary: { totalRaw: { value: '0' } } }), 'notFree');
  assert.equal(code({ orderFlags: { isFree: false } }), 'notFree');
  assert.equal(code({ orderFlags: undefined }), 'notFree');
  assert.equal(code({}, games.slice(0, 1)), 'otherItems');
  assert.equal(code({ gift: { giftStatus: 'forced' } }), 'owned');
  assert.equal(code({ itemsInCart: [] }), 'unreadable');
  assert.equal(code({ checksum: '' }), 'unreadable');
  assert.equal(checkOrder(null, games).code, 'unreadable');
  assert.deepEqual(checkOrder(order({ checkoutMessages: [{ level: 'ERROR', message: 'Not here' }] }), games), { ok: false, code: 'refused', message: 'Not here', needBase: [] });
});

test('the games that keep an order back because they need another one', () => {
  const message = (slug) => `Please note that you are required to own <a href="/en/game/base">Base</a> on GOG.com to be able to purchase and play <a href="https://www.gog.com/en/game/${slug}">Rock &amp; Roll</a>`;
  const refused = (...messages) => checkOrder(order({ checkoutMessages: messages.map((m) => ({ level: 'ERROR', message: m })) }), games);
  const answer = refused(message('game_2'), message('game_2'));
  assert.deepEqual([answer.code, answer.needBase], ['refused', [games[1]]]);
  assert.equal(answer.message, 'Please note that you are required to own Base on GOG.com to be able to purchase and play Rock & Roll');
  assert.deepEqual(refused(message('something_else'), 'You are required to own something', message('game_1').replace('required', 'asked')).needBase, []);
});

test('how far an order is', () => {
  assert.equal(orderState({ orderStatus: 'COMPLETED_SUCCESSFULLY' }).kind, 'done');
  assert.equal(orderState({ orderStatus: 'IN_PROGRESS' }).kind, 'open');
  assert.equal(orderState(null).kind, 'open');
  assert.deepEqual(orderState({ orderStatus: 'CANCELED' }), { kind: 'failed', message: 'CANCELED' });
});

test('answers to requests that add something', () => {
  const kind = (r) => classifyAnswer(r).kind;
  assert.equal(kind({ ok: true, status: 200, json: {} }), 'ok');
  assert.equal(kind({ ok: false, status: 409, json: { message: 'Already claimed' } }), 'owned');
  assert.equal(kind({ ok: false, status: 401, json: { message: 'Unauthorized' } }), 'auth');
  assert.equal(kind({ ok: false, status: 423 }), 'pending');
  assert.equal(kind({ ok: false, status: 429 }), 'retry');
  assert.equal(kind({ ok: false, status: 0, error: 'Failed to fetch' }), 'retry');
  assert.equal(kind(null), 'retry');
  const why = (status, json) => classifyAnswer({ ok: false, status, json });
  assert.deepEqual(why(500, null), { kind: 'failed', message: 'HTTP 500' });
  assert.deepEqual(why(400, {}), { kind: 'failed', message: 'HTTP 400' });
  assert.deepEqual(why(400, { message: 'Not now' }), { kind: 'failed', message: 'Not now' });
  assert.deepEqual(why(400, { errors: [{ field: 'gift' }] }), { kind: 'failed', message: 'HTTP 400: {"errors":[{"field":"gift"}]}' });
  assert.equal(why(400, { errors: 'x'.repeat(999) }).message.length, 200);
});
