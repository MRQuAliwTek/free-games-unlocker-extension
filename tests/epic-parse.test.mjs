import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseWeeklyFeed,
  deriveSlug,
  isFreeClaimable,
  purchaseUrl,
  productUrl,
  buildMappingQuery,
  parseMappings,
  buildOffersQuery,
  buildEntitlementQuery,
  parseEntitlements,
  ownsAny,
  parseBaseGames,
  parseFreeLinks,
  offerToCandidate,
  retryThisRun,
  FEATURED_QUICK_RETRIES,
} from '../src/lib/epic-parse.js';

// Live response of freeGamesPromotions captured on 2026-12-17 (holiday mystery games).
const feed = JSON.parse(readFileSync(new URL('./fixtures/epic-promotions-2026-12-17.json', import.meta.url), 'utf8'));

test('weekly feed: running giveaway is found and flagged as a vault placeholder', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const res = parseWeeklyFeed(feed, now);
  assert.equal(res.current.length, 1);
  const g = res.current[0];
  assert.equal(g.title, 'Skull and Bones Deluxe Edition');
  assert.equal(g.vault, true, 'code-redemption vault offers must be resolved through the product page');
  assert.equal(g.slug, 'skull-and-bones--deluxe-edition');
  assert.equal(g.endDate, '2026-12-17T16:00:00.000Z');
  assert.equal(res.nextChange, Date.parse('2026-12-17T16:00:00.000Z'));
  assert.match(g.image, /^https:\/\/cdn1\.epicgames\.com\/[^?]+\?resize=1&w=640&quality=medium$/);
});

test('weekly feed: unrevealed mystery game is listed as upcoming without a slug', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const { upcoming } = parseWeeklyFeed(feed, now);
  assert.equal(upcoming.length, 1);
  assert.equal(upcoming[0].mystery, true);
  assert.equal(upcoming[0].slug, null, 'productSlug "[]" is a placeholder');
  assert.equal(upcoming[0].startDate, '2026-12-17T16:00:00.000Z');
});

test('weekly feed: nothing is "current" once the window closed', () => {
  const res = parseWeeklyFeed(feed, Date.parse('2026-12-17T16:30:00Z'));
  assert.equal(res.current.length, 0);
});

test('weekly feed: tolerates garbage', () => {
  assert.deepEqual(parseWeeklyFeed(null).current, []);
  assert.deepEqual(parseWeeklyFeed({ data: {} }).upcoming, []);
});

test('deriveSlug prefers the offer page, ignores placeholders and strips /home', () => {
  assert.equal(deriveSlug({ offerMappings: [{ pageSlug: 'game--dlc', pageType: 'offer' }], catalogNs: { mappings: [{ pageSlug: 'game', pageType: 'productHome' }] } }), 'game--dlc');
  assert.equal(deriveSlug({ offerMappings: [], catalogNs: { mappings: [{ pageSlug: 'game', pageType: 'productHome' }] } }), 'game');
  assert.equal(deriveSlug({ productSlug: 'some-game/home' }), 'some-game');
  assert.equal(deriveSlug({ productSlug: '[]', customAttributes: [{ key: 'com.epicgames.app.productSlug', value: '[]' }] }), null);
  assert.equal(deriveSlug({ offerMappings: [{ pageSlug: 'game\u2013dlc', pageType: 'addon--cms-hybrid' }], catalogNs: { mappings: [{ pageSlug: 'game', pageType: 'productHome' }] } }), 'game\u2013dlc', 'a dash of another kind');
});

test('isFreeClaimable', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  const base = { id: 'a', namespace: 'b', status: 'ACTIVE', isCodeRedemptionOnly: false, effectiveDate: '2020-01-01T00:00:00Z', price: { totalPrice: { discountPrice: 0, originalPrice: 1999 } } };
  assert.equal(isFreeClaimable(base, now), true);
  assert.equal(isFreeClaimable({ ...base, price: { totalPrice: { discountPrice: 499, originalPrice: 1999 } } }, now), false);
  assert.equal(isFreeClaimable({ ...base, isCodeRedemptionOnly: true }, now), false);
  // "coming soon" DLC with a 0 price and a 2099 effective date (seen live: Satisfactory - Core Values Expansion)
  assert.equal(isFreeClaimable({ ...base, effectiveDate: '2099-02-01T14:00:00.000Z' }, now), false);
  assert.equal(isFreeClaimable({ ...base, expiryDate: '2026-12-01T00:00:00Z' }, now), false);
  assert.equal(isFreeClaimable({ ...base, status: 'INACTIVE' }, now), false);
  assert.equal(isFreeClaimable({ ...base, price: null }, now), false);
});

test('purchase and product URLs', () => {
  const u = new URL(purchaseUrl('crab', 'cda259eee9b148ccbfebfacad690c881'));
  assert.equal(u.origin + u.pathname, 'https://store.epicgames.com/purchase');
  assert.deepEqual(u.searchParams.getAll('offers'), ['1-crab-cda259eee9b148ccbfebfacad690c881'], 'the one item and nothing else');
  assert.equal(u.searchParams.get('lang'), 'en-US');
  assert.equal(productUrl('fall-guys'), 'https://store.epicgames.com/p/fall-guys?lang=en-US');
  assert.equal(productUrl('x', 'bundles'), 'https://store.epicgames.com/bundles/x?lang=en-US');
  assert.equal(productUrl(null), null);
});

test('GraphQL builders only accept safe identifiers', () => {
  const q = buildMappingQuery(['fall-guys', 'bad"slug', 'x) { evil }']);
  assert.match(q, /m0: mapping\(pageSlug: "fall-guys"\)/);
  assert.doesNotMatch(q, /evil|bad/);
  const o = buildOffersQuery([['crab', 'abc'], ['bad ns', 'x']], 'TR');
  assert.match(o, /catalogOffer\(namespace: "crab", id: "abc"/);
  assert.match(o, /price\(country: "TR"\)/);
  assert.doesNotMatch(o, /bad ns/);
  assert.match(buildOffersQuery([['a', 'b']], 'evil'), /country: "US"/);
  assert.match(buildEntitlementQuery([['fn', '123']]), /e0: entitledOfferItems\(namespace: "fn", offerId: "123"\)/);
});

test('parseMappings keeps entries with an offer id', () => {
  const json = {
    data: {
      StorePageMapping: {
        m0: { pageSlug: 'fall-guys', pageType: 'productHome', sandboxId: '50118b7f954e450f8823df1614b24e80', mappings: { offerId: '07ce78560aa34180936b199202274462' } },
        m1: { pageSlug: 'nothing', pageType: 'productHome', sandboxId: 'x', mappings: { offerId: null } },
        m2: null,
      },
    },
  };
  const m = parseMappings(json);
  assert.equal(m.size, 1);
  assert.deepEqual(m.get('fall-guys'), { ns: '50118b7f954e450f8823df1614b24e80', offerId: '07ce78560aa34180936b199202274462', pageType: 'productHome' });
});

test('parseEntitlements: owned map and the anonymous 401 error seen live', () => {
  const ok = parseEntitlements({
    data: { Launcher: { e0: { namespace: 'fn', offerId: '1', entitledToAllItemsInOffer: true }, e1: { namespace: 'crab', offerId: '2', entitledToAllItemsInOffer: false } } },
  });
  assert.equal(ok.authError, false);
  assert.equal(ok.owned.get('fn:1'), true);
  assert.equal(ok.owned.get('crab:2'), false);

  const anon = parseEntitlements({
    errors: [{ message: 'LauncherQuery/entitledOfferItems: Request failed with status code 401', status: 401, path: ['Launcher', 'e0'] }],
    data: { Launcher: { e0: null } },
  });
  assert.equal(anon.authError, true);
  assert.equal(anon.owned.size, 0);
});

test('the base game of an add-on, and whether the account has it', () => {
  assert.deepEqual(parseBaseGames({ data: { Catalog: { searchStore: { elements: [{ id: 'base' }, null, { id: 'deluxe' }] } } } }), ['base', 'deluxe']);
  assert.deepEqual(parseBaseGames({ errors: [{ message: 'no' }] }), []);
  const library = (...offers) => ({ data: { Launcher: Object.fromEntries(offers.map(([all, any], i) => [`e${i}`, { entitledToAllItemsInOffer: all, entitledToAnyItemInOffer: any }])) } });
  assert.equal(ownsAny(library([false, false], [false, true])), true, 'another edition of it will do');
  assert.equal(ownsAny(library([false, false])), false);
  assert.equal(ownsAny({ errors: [{ status: 401 }], data: { Launcher: { e0: null } } }), null);
});

test('what the free games page calls free', () => {
  const card = (href, ...texts) => `<a class="css-1" role="link" href="${href}"><div><h6>${texts[0]}</h6>${texts.slice(1).map((x) => `<span>${x}</span>`).join('')}</div></a>`;
  const page = [
    card('/en-US/p/rocket-league', 'Rocket League', 'Free'),
    card('https://store.epicgames.com/p/fall-guys?lang=en-US', 'Fall Guys', 'Free'),
    card('/en-US/bundles/some-bundle', 'Some Bundle', '-100%', 'Free'),
    card('/en-US/p/rocket-league', 'Rocket League', 'Free'),
    card('/en-US/p/paid-game', 'Freedom Fighters', '$9.99'),
    card('/en-US/free-games', 'Free Games'),
    card('https://example.com/p/other', 'Free'),
  ].join('\n');
  assert.deepEqual(parseFreeLinks(page), [
    { slug: 'rocket-league', pageType: 'p' },
    { slug: 'fall-guys', pageType: 'p' },
    { slug: 'some-bundle', pageType: 'bundles' },
  ]);
  assert.deepEqual(parseFreeLinks(null), []);
});

test('offerToCandidate', () => {
  const c = offerToCandidate(
    { id: 'o1', namespace: 'ns1', title: 'Bundle', offerType: 'BUNDLE', offerMappings: [{ pageSlug: 'my-bundle', pageType: 'offer' }] },
    'featured',
  );
  assert.deepEqual(c, { key: 'ns1:o1', ns: 'ns1', offerId: 'o1', title: 'Bundle', slug: 'my-bundle', pageType: 'bundles', offerType: 'BUNDLE', source: 'featured' });
});

// The holiday sale's revealed mystery game, as the feed listed it on
// 2026-12-22: a vault placeholder whose only link to the game is productSlug.
test('weekly feed: revealed mystery game resolves through productSlug', () => {
  const el = {
    title: 'Demonic Mahjong',
    id: '74af9838712c44f7a8c3fd70a42b8acb',
    namespace: 'd5241c76f178492ea1540fce45616757',
    offerType: 'OTHERS',
    isCodeRedemptionOnly: true,
    productSlug: 'demonic-mahjong-b2778d',
    urlSlug: 'holidaysale-mysterygame6-2026',
    offerMappings: [],
    catalogNs: { mappings: [] },
    categories: [{ path: 'freegames/vaulted' }, { path: 'freegames' }],
    customAttributes: [{ key: 'com.epicgames.app.productSlug', value: 'demonic-mahjong-b2778d' }],
    price: { totalPrice: { discountPrice: 0, originalPrice: 0 } },
    promotions: {
      promotionalOffers: [{ promotionalOffers: [{ startDate: '2026-12-21T16:00:00.000Z', endDate: '2026-12-22T16:00:00.000Z', discountSetting: { discountPercentage: 0 } }] }],
      upcomingPromotionalOffers: [],
    },
  };
  const json = { data: { Catalog: { searchStore: { elements: [el] } } } };
  const w = parseWeeklyFeed(json, Date.parse('2026-12-22T06:40:00Z'));
  assert.equal(w.current.length, 1);
  assert.equal(w.current[0].slug, 'demonic-mahjong-b2778d');
  assert.equal(w.current[0].vault, true);
  assert.equal(w.nextChange, Date.parse('2026-12-22T16:00:00.000Z'));
});

test('retryThisRun: giveaways are retried on every run while they run', () => {
  const failed = (n) => ({ s: 'failed', n, at: Date.now() });
  // A giveaway that failed many times (or looked paid at its start) is still tried.
  assert.equal(retryThisRun('weekly', failed(1)), true);
  assert.equal(retryThisRun('weekly', failed(12)), true);
  assert.equal(retryThisRun('weekly', { s: 'not_free', at: Date.now() }), true);
  // Final answers are kept.
  for (const s of ['claimed', 'owned', 'unavailable', 'requires_base']) assert.equal(retryThisRun('weekly', { s }), false);
  assert.equal(retryThisRun('weekly', null), false);
  // Free games page items: a few quick retries, then the normal back-off.
  assert.equal(retryThisRun('featured', failed(FEATURED_QUICK_RETRIES - 1)), true);
  assert.equal(retryThisRun('featured', failed(FEATURED_QUICK_RETRIES)), false);
  assert.equal(retryThisRun('featured', { s: 'not_free' }), false);
  // Catalog items always wait for the back-off.
  assert.equal(retryThisRun('games', failed(1)), false);
  assert.equal(retryThisRun('addons', failed(1)), false);
});
